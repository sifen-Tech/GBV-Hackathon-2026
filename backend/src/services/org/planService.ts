import {
  Plan,
  type BillingPeriod,
  type IPlan,
  type PlanEntitlement,
  type PricingModel,
} from "../../models/Plan";

export interface SeedPlanDefinition {
  code: string;
  name: string;
  description: string;
  pricing_model: PricingModel;
  price_amount: number | null;
  price_display: string;
  currency: string;
  billing_period: BillingPeriod;
  duration_days: number | null;
  seat_limit: number;
  entitlements: PlanEntitlement[];
  sort_order: number;
}

export const DEFAULT_PLANS: SeedPlanDefinition[] = [
  {
    code: "basic",
    name: "Basic",
    description:
      "Employee private SafeLink access and curated awareness resources.",
    pricing_model: "fixed",
    price_amount: null,
    price_display: "SET_PRICE",
    currency: "ETB",
    billing_period: "monthly",
    duration_days: 30,
    seat_limit: 50,
    entitlements: ["employee_access", "awareness_resources"],
    sort_order: 1,
  },
  {
    code: "standard",
    name: "Standard",
    description:
      "Employee access, awareness resources, workplace training modules, and aggregated organizational reports.",
    pricing_model: "per_employee",
    price_amount: null,
    price_display: "SET_PRICE",
    currency: "ETB",
    billing_period: "monthly",
    duration_days: 30,
    seat_limit: 200,
    entitlements: [
      "employee_access",
      "awareness_resources",
      "training",
      "organizational_reports",
    ],
    sort_order: 2,
  },
  {
    code: "premium",
    name: "Premium",
    description:
      "All Standard features plus additional training modules, multi-period aggregated analytics, and dedicated organizational support.",
    pricing_model: "fixed",
    price_amount: null,
    price_display: "SET_PRICE",
    currency: "ETB",
    billing_period: "annual",
    duration_days: 365,
    seat_limit: 1000,
    entitlements: [
      "employee_access",
      "awareness_resources",
      "training",
      "organizational_reports",
      "additional_training",
      "analytics",
      "dedicated_org_support",
    ],
    sort_order: 3,
  },
];

let seedPromise: Promise<void> | null = null;

export async function ensureDefaultPlansSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = (async () => {
      try {
        const count = await Plan.countDocuments();
        if (count === 0) {
          for (const plan of DEFAULT_PLANS) {
            await Plan.updateOne(
              { code: plan.code },
              { $setOnInsert: { ...plan, active: true } },
              { upsert: true },
            );
          }
        }
      } finally {
        seedPromise = null;
      }
    })();
  }
  await seedPromise;
}

export function computeSubscriptionPeriodEnd(
  start: Date,
  billingPeriod: BillingPeriod,
  durationDays?: number | null,
): Date {
  const end = new Date(start.getTime());
  if (typeof durationDays === "number" && Number.isFinite(durationDays) && durationDays >= 1) {
    end.setUTCDate(end.getUTCDate() + Math.round(durationDays));
    return end;
  }
  if (billingPeriod === "annual") {
    end.setUTCFullYear(end.getUTCFullYear() + 1);
  } else if (billingPeriod === "quarterly") {
    end.setUTCMonth(end.getUTCMonth() + 3);
  } else {
    end.setUTCMonth(end.getUTCMonth() + 1);
  }
  return end;
}

export function computePlanSubscriptionAmount(
  plan: Pick<
    IPlan,
    "pricing_model" | "price_amount" | "price_display" | "currency" | "seat_limit"
  >,
  employeeCount: number,
): {
  pricing_model: PricingModel;
  unit_price: number | null;
  computed_amount: number | null;
  amount_display: string;
  currency: string;
  seat_count_billed: number;
} {
  const pricingModel: PricingModel =
    plan.pricing_model === "per_employee" ? "per_employee" : "fixed";
  const currency = plan.currency || "ETB";
  const billedSeats = Math.max(
    1,
    Math.min(
      Number.isFinite(employeeCount) && employeeCount > 0
        ? Math.floor(employeeCount)
        : 1,
      plan.seat_limit || 1,
    ),
  );

  if (typeof plan.price_amount !== "number" || plan.price_amount <= 0) {
    return {
      pricing_model: pricingModel,
      unit_price: null,
      computed_amount: null,
      amount_display: plan.price_display || "SET_PRICE",
      currency,
      seat_count_billed: billedSeats,
    };
  }

  if (pricingModel === "per_employee") {
    const total = Math.round(plan.price_amount * billedSeats * 100) / 100;
    return {
      pricing_model: pricingModel,
      unit_price: plan.price_amount,
      computed_amount: total,
      amount_display: `${total} ${currency} (${billedSeats} x ${plan.price_amount})`,
      currency,
      seat_count_billed: billedSeats,
    };
  }

  return {
    pricing_model: pricingModel,
    unit_price: plan.price_amount,
    computed_amount: plan.price_amount,
    amount_display: `${plan.price_amount} ${currency}`,
    currency,
    seat_count_billed: billedSeats,
  };
}

export function sanitizePlanForClient(plan: IPlan | Record<string, any>) {
  const pricingModel: PricingModel =
    plan.pricing_model === "per_employee" ? "per_employee" : "fixed";
  const currency = plan.currency || "ETB";
  return {
    code: plan.code,
    name: plan.name,
    description: plan.description ?? "",
    pricing_model: pricingModel,
    price_amount: plan.price_amount ?? null,
    price_display:
      typeof plan.price_amount === "number" && plan.price_amount > 0
        ? pricingModel === "per_employee"
          ? `${plan.price_amount} ${currency} / employee`
          : `${plan.price_amount} ${currency}`
        : plan.price_display || "SET_PRICE",
    currency,
    billing_period: plan.billing_period || "monthly",
    duration_days: plan.duration_days ?? null,
    seat_limit: plan.seat_limit,
    entitlements: Array.isArray(plan.entitlements) ? plan.entitlements : [],
    active: Boolean(plan.active),
    sort_order: plan.sort_order ?? 0,
  };
}
