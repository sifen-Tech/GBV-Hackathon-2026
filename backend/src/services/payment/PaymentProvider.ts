import { createHmac, timingSafeEqual } from "crypto";
import { Invoice } from "../../models/Invoice";
import { Plan, type IPlan } from "../../models/Plan";
import { Payment, type IPayment, type PaymentProviderName } from "../../models/Payment";
import { Subscription } from "../../models/Subscription";
import { encryptNullableString } from "../crypto/encryptionService";
import { writeAudit } from "../../modules/civic/audit";
import { createWithUniqueId } from "../../utils/idGenerator";
import {
  computePlanSubscriptionAmount,
  computeSubscriptionPeriodEnd,
} from "../org/planService";
import {
  deletePaymentProof,
  uploadEncryptedPaymentProof,
} from "./paymentProofStorageService";

export interface InitiatePaymentInput {
  orgId: string;
  subscriptionId: string;
  plan: IPlan;
  employeeCount?: number;
  idempotencyKey: string;
  transactionReference: string;
  notes?: string;
  proofFile?: {
    buffer: Buffer;
    mimeType: string;
    displayName: string;
    sizeBytes: number;
  };
}

export interface InitiatePaymentResult {
  payment: IPayment;
  duplicate: boolean;
  instructions?: {
    bank_name: string;
    account_name: string;
    account_number: string;
    gateway_notice?: string;
  };
}

export interface WebhookProcessResult {
  handled: boolean;
  duplicate: boolean;
  paymentId?: string;
  status?: string;
  message: string;
}

export interface PaymentProvider {
  readonly name: PaymentProviderName;
  initiatePayment(input: InitiatePaymentInput): Promise<InitiatePaymentResult>;
  verifyWebhookSignature(rawBody: Buffer | string, signature: string): boolean;
  handleWebhook(params: {
    rawBody: Buffer | string;
    signature: string;
    payload: {
      event_id?: string;
      payment_id?: string;
      status?: string;
    };
  }): Promise<WebhookProcessResult>;
}

function getBankTransferInstructions() {
  return {
    bank_name: process.env.BANK_TRANSFER_BANK_NAME || "CONFIGURE_BANK_NAME",
    account_name:
      process.env.BANK_TRANSFER_ACCOUNT_NAME || "SafeLink Ethiopia",
    account_number:
      process.env.BANK_TRANSFER_ACCOUNT_NUMBER || "CONFIGURE_ACCOUNT_NUMBER",
  };
}

function getWebhookSecret(): string {
  return (
    process.env.PAYMENT_WEBHOOK_SECRET?.trim() ||
    process.env.JWT_SECRET?.trim() ||
    ""
  );
}

export function verifyHmacSha256Signature(
  rawBody: Buffer | string,
  signature: string,
  secret: string,
): boolean {
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex");
  const normalizedSig = signature.replace(/^sha256=/i, "").trim().toLowerCase();
  const bufA = Buffer.from(expected, "utf8");
  const bufB = Buffer.from(normalizedSig, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export async function activateSubscriptionForApprovedPayment(
  payment: IPayment,
  actorId: string,
): Promise<void> {
  const plan = await Plan.findOne({ code: payment.plan_code }).lean();
  const sub = await Subscription.findOne({
    subscription_id: payment.subscription_id,
    org_id: payment.org_id,
  });
  if (!sub) return;

  const now = new Date();
  const billingPeriod = plan?.billing_period || sub.billing_period || "monthly";
  const periodEnd = computeSubscriptionPeriodEnd(
    now,
    billingPeriod,
    plan?.duration_days ?? null,
  );
  const previousStatus = sub.status;

  sub.plan_code = plan?.code || sub.plan_code;
  sub.plan_name = plan?.name || sub.plan_name;
  sub.pricing_model = plan?.pricing_model || sub.pricing_model || "fixed";
  sub.unit_price = plan?.price_amount ?? sub.unit_price ?? null;
  sub.computed_amount = payment.amount ?? sub.computed_amount ?? null;
  sub.currency = payment.currency || plan?.currency || sub.currency || "ETB";
  sub.billing_period = billingPeriod;
  sub.seat_limit = plan?.seat_limit ?? sub.seat_limit;
  sub.entitlements = plan?.entitlements ?? sub.entitlements;
  sub.status = "active";
  sub.previous_status = previousStatus;
  sub.current_period_start = now;
  sub.current_period_end = periodEnd;
  await sub.save();

  await Invoice.updateMany(
    { payment_id: payment.payment_id },
    {
      $set: {
        status: "paid",
        paid_at: now,
        period_start: now,
        period_end: periodEnd,
      },
    },
  ).catch(() => {});

  await writeAudit({
    actorId,
    action: "org.subscription_state_changed",
    targetType: "subscription",
    targetId: sub.subscription_id,
  });
}

export class ManualBankTransferProvider implements PaymentProvider {
  readonly name = "manual_bank_transfer" as const;

  async initiatePayment(
    input: InitiatePaymentInput,
  ): Promise<InitiatePaymentResult> {
    const existing = await Payment.findOne({
      idempotency_key: input.idempotencyKey,
    });
    if (existing) {
      return {
        payment: existing,
        duplicate: true,
        instructions: getBankTransferInstructions(),
      };
    }

    const billing = computePlanSubscriptionAmount(
      input.plan,
      input.employeeCount ?? 1,
    );
    const amountFromServer = billing.computed_amount;
    const amountDisplay = billing.amount_display;

    let uploadedKey: string | null = null;

    try {
      const payment = await createWithUniqueId(
        "PAY",
        async (paymentId) => {
          if (input.proofFile && !uploadedKey) {
            uploadedKey = await uploadEncryptedPaymentProof(
              input.proofFile.buffer,
              {
                payment_id: paymentId,
                mime_type: input.proofFile.mimeType,
                size_bytes: input.proofFile.sizeBytes,
              },
            );
          }

          return Payment.create({
            payment_id: paymentId,
            org_id: input.orgId,
            subscription_id: input.subscriptionId,
            plan_code: input.plan.code,
            provider: this.name,
            idempotency_key: input.idempotencyKey,
            amount: amountFromServer,
            amount_display: amountDisplay,
            currency: billing.currency,
            status: "pending_review",
            transaction_reference: input.transactionReference.trim(),
            proof_storage_key: uploadedKey,
            proof_mime_type: input.proofFile?.mimeType ?? null,
            proof_display_name: input.proofFile?.displayName ?? null,
            proof_size_bytes: input.proofFile?.sizeBytes ?? null,
            notes_enc: encryptNullableString(
              input.notes?.trim() || null,
              paymentId,
            ),
          });
        },
        "payment_id",
      );

      await createWithUniqueId(
        "INV",
        async (invoiceId) =>
          Invoice.create({
            invoice_id: invoiceId,
            org_id: input.orgId,
            subscription_id: input.subscriptionId,
            payment_id: payment.payment_id,
            plan_code: input.plan.code,
            plan_name: input.plan.name,
            pricing_model: billing.pricing_model,
            employee_count: billing.seat_count_billed,
            amount: amountFromServer,
            amount_display: amountDisplay,
            currency: billing.currency,
            status: "pending",
            is_demo: false,
          }),
        "invoice_id",
      ).catch(() => {});

      await writeAudit({
        actorId: input.orgId,
        action: "org.payment_submitted",
        targetType: "payment",
        targetId: payment.payment_id,
      });

      return {
        payment,
        duplicate: false,
        instructions: getBankTransferInstructions(),
      };
    } catch (error) {
      if (uploadedKey) {
        await deletePaymentProof(uploadedKey).catch(() => {});
      }
      throw error;
    }
  }

  verifyWebhookSignature(rawBody: Buffer | string, signature: string): boolean {
    return verifyHmacSha256Signature(rawBody, signature, getWebhookSecret());
  }

  async handleWebhook(): Promise<WebhookProcessResult> {
    return {
      handled: false,
      duplicate: false,
      message:
        "Manual bank transfer payments are approved or rejected by an administrator.",
    };
  }
}

/**
 * Stub adapter showing where an Ethiopian payment gateway (Telebirr, CBE Birr, or Chapa)
 * plugs into SafeLink. It intentionally does NOT execute live gateway charges.
 */
export class StubGatewayPaymentProvider implements PaymentProvider {
  readonly name = "gateway_stub" as const;

  async initiatePayment(
    input: InitiatePaymentInput,
  ): Promise<InitiatePaymentResult> {
    const existing = await Payment.findOne({
      idempotency_key: input.idempotencyKey,
    });
    if (existing) {
      return {
        payment: existing,
        duplicate: true,
        instructions: {
          ...getBankTransferInstructions(),
          gateway_notice:
            "Gateway adapter stub (Telebirr / CBE Birr / Chapa not configured). Use manual bank transfer for active processing.",
        },
      };
    }

    const billing = computePlanSubscriptionAmount(
      input.plan,
      input.employeeCount ?? 1,
    );
    const amountFromServer = billing.computed_amount;
    const amountDisplay = billing.amount_display;

    const payment = await createWithUniqueId(
      "PAY",
      async (paymentId) =>
        Payment.create({
          payment_id: paymentId,
          org_id: input.orgId,
          subscription_id: input.subscriptionId,
          plan_code: input.plan.code,
          provider: this.name,
          idempotency_key: input.idempotencyKey,
          amount: amountFromServer,
          amount_display: amountDisplay,
          currency: billing.currency,
          status: "webhook_pending",
          transaction_reference:
            input.transactionReference.trim() || `DEMO-${paymentId}`,
        }),
      "payment_id",
    );

    await createWithUniqueId(
      "INV",
      async (invoiceId) =>
        Invoice.create({
          invoice_id: invoiceId,
          org_id: input.orgId,
          subscription_id: input.subscriptionId,
          payment_id: payment.payment_id,
          plan_code: input.plan.code,
          plan_name: input.plan.name,
          pricing_model: billing.pricing_model,
          employee_count: billing.seat_count_billed,
          amount: amountFromServer,
          amount_display: amountDisplay,
          currency: billing.currency,
          status: "demo_pending",
          is_demo: true,
        }),
      "invoice_id",
    ).catch(() => {});

    await writeAudit({
      actorId: input.orgId,
      action: "org.payment_submitted",
      targetType: "payment",
      targetId: payment.payment_id,
    });

    return {
      payment,
      duplicate: false,
      instructions: {
        ...getBankTransferInstructions(),
        gateway_notice:
          "Gateway adapter stub recorded pending reference (Telebirr / CBE Birr / Chapa integration is a stub placeholder).",
      },
    };
  }

  verifyWebhookSignature(rawBody: Buffer | string, signature: string): boolean {
    return verifyHmacSha256Signature(rawBody, signature, getWebhookSecret());
  }

  async handleWebhook(params: {
    rawBody: Buffer | string;
    signature: string;
    payload: {
      event_id?: string;
      payment_id?: string;
      status?: string;
    };
  }): Promise<WebhookProcessResult> {
    if (!this.verifyWebhookSignature(params.rawBody, params.signature)) {
      throw new Error("INVALID_WEBHOOK_SIGNATURE");
    }

    const eventId = params.payload.event_id?.trim();
    const paymentId = params.payload.payment_id?.trim();
    if (!eventId || !paymentId) {
      throw new Error("INVALID_WEBHOOK_PAYLOAD");
    }

    const duplicate = await Payment.findOne({
      provider: this.name,
      provider_event_id: eventId,
    }).lean();
    if (duplicate) {
      return {
        handled: true,
        duplicate: true,
        paymentId: duplicate.payment_id,
        status: duplicate.status,
        message: "Webhook event already processed (idempotent).",
      };
    }

    const payment = await Payment.findOne({
      payment_id: paymentId,
      provider: this.name,
    });
    if (!payment) {
      return {
        handled: false,
        duplicate: false,
        message: "Payment not found.",
      };
    }

    if (payment.status === "approved" || payment.status === "rejected") {
      return {
        handled: true,
        duplicate: true,
        paymentId: payment.payment_id,
        status: payment.status,
        message: "Payment already finalized (idempotent).",
      };
    }

    payment.provider_event_id = eventId;
    if (params.payload.status === "succeeded") {
      payment.status = "approved";
      payment.reviewed_at = new Date();
      await payment.save();
      await activateSubscriptionForApprovedPayment(payment, "payment_webhook");
      await writeAudit({
        actorId: "payment_webhook",
        action: "org.payment_approved",
        targetType: "payment",
        targetId: payment.payment_id,
      });
    } else if (params.payload.status === "failed") {
      payment.status = "rejected";
      payment.rejection_reason = "Gateway reported failed payment.";
      payment.reviewed_at = new Date();
      await payment.save();
      await writeAudit({
        actorId: "payment_webhook",
        action: "org.payment_rejected",
        targetType: "payment",
        targetId: payment.payment_id,
      });
    }

    return {
      handled: true,
      duplicate: false,
      paymentId: payment.payment_id,
      status: payment.status,
      message: "Webhook processed.",
    };
  }
}

const providers: Record<PaymentProviderName, PaymentProvider> = {
  manual_bank_transfer: new ManualBankTransferProvider(),
  gateway_stub: new StubGatewayPaymentProvider(),
};

export function getPaymentProvider(
  name: PaymentProviderName = "manual_bank_transfer",
): PaymentProvider {
  return providers[name] ?? providers.manual_bank_transfer;
}
