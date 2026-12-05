import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test_org_jwt_secret_12345";
process.env.CONVERSATION_ENCRYPTION_KEY =
  process.env.CONVERSATION_ENCRYPTION_KEY || "0123456789abcdef".repeat(4);
process.env.ORG_MIN_GROUP_SIZE = "10";
process.env.ORG_STATS_REFRESH_CADENCE = "weekly";

import app from "../app";
import { Admin } from "../models/Admin";
import { AuditLog } from "../models/AuditLog";
import { ConfidentialProfile } from "../models/ConfidentialProfile";
import { Invoice } from "../models/Invoice";
import { OrgAggregate } from "../models/OrgAggregate";
import { OrgContentEvent } from "../models/OrgContentEvent";
import { Organization } from "../models/Organization";
import { OrganizationInvite } from "../models/OrganizationInvite";
import { Payment } from "../models/Payment";
import { Plan } from "../models/Plan";
import { Session } from "../models/Session";
import { Subscription } from "../models/Subscription";
import {
  FORBIDDEN_ORG_RESPONSE_FIELDS,
  getCoarsePeriodLabel,
} from "../config/orgMetricsConfig";
import {
  applyTopicSuppression,
  runOrgAggregateBatchJob,
} from "../jobs/orgAggregateJob";
import { buildNeutralOrganizationInvitationEmail } from "../services/emailService";
import { getEntitlementsForSurvivor } from "../services/entitlementService";
import { isEncryptedString } from "../services/crypto/encryptionService";
import { DEFAULT_PLANS } from "../services/org/planService";
import {
  StubGatewayPaymentProvider,
  verifyHmacSha256Signature,
} from "../services/payment/PaymentProvider";
import { inferRoleHintFromId, parsePrefix } from "../utils/idGenerator";

function matchesFilter(doc: any, filter: Record<string, any> = {}): boolean {
  for (const [key, cond] of Object.entries(filter)) {
    if (key === "$expr") {
      // Handle { $lt: ["$seats_used", "$seat_limit"] } and { $lt: ["$uses_count", "$max_uses"] }
      if (Array.isArray(cond?.$lt) && cond.$lt.length === 2) {
        const leftKey = String(cond.$lt[0]).replace(/^\$/, "");
        const rightKey = String(cond.$lt[1]).replace(/^\$/, "");
        if (!(Number(doc[leftKey] ?? 0) < Number(doc[rightKey] ?? 0))) {
          return false;
        }
      }
      continue;
    }
    const val = doc[key];
    if (cond && typeof cond === "object" && !(cond instanceof Date) && !Array.isArray(cond)) {
      if ("$gt" in cond) {
        const rhs = cond.$gt instanceof Date ? cond.$gt.getTime() : cond.$gt;
        const lhs = val instanceof Date ? val.getTime() : val ? new Date(val).getTime() : -1;
        if (!(lhs > rhs)) return false;
      }
      if ("$lte" in cond) {
        const rhs = cond.$lte instanceof Date ? cond.$lte.getTime() : cond.$lte;
        const lhs = val instanceof Date ? val.getTime() : val ? new Date(val).getTime() : Infinity;
        if (!(lhs <= rhs)) return false;
      }
      if ("$ne" in cond) {
        if (cond.$ne === null) {
          if (val === null || val === undefined) return false;
        } else if (val === cond.$ne) {
          return false;
        }
      }
      if ("$in" in cond && Array.isArray(cond.$in)) {
        if (!cond.$in.includes(val)) return false;
      }
      if ("$regex" in cond && cond.$regex instanceof RegExp) {
        if (typeof val !== "string" || !cond.$regex.test(val)) return false;
      }
      continue;
    }
    if (val !== cond) return false;
  }
  return true;
}

function makeChain<T>(items: T[], single = false) {
  let result: any = single ? items[0] ?? null : [...items];
  const chain: any = {
    select: () => chain,
    sort: (spec: Record<string, number>) => {
      if (!single && Array.isArray(result)) {
        const [[field, dir]] = Object.entries(spec);
        result.sort((a: any, b: any) => {
          const av = a[field] instanceof Date ? a[field].getTime() : a[field];
          const bv = b[field] instanceof Date ? b[field].getTime() : b[field];
          return av < bv ? (dir < 0 ? 1 : -1) : av > bv ? (dir < 0 ? -1 : 1) : 0;
        });
      }
      return chain;
    },
    limit: (n: number) => {
      if (!single && Array.isArray(result)) result = result.slice(0, n);
      return chain;
    },
    lean: async () => result,
    then: (res: any, rej: any) => Promise.resolve(result).then(res, rej),
  };
  return chain;
}

test("ID prefix rules, neutral email check, and complementary suppression", () => {
  assert.equal(parsePrefix("ORG-2026-AB23CD"), "ORG");
  assert.equal(inferRoleHintFromId("ORG-2026-AB23CD"), "organization");
  assert.equal(inferRoleHintFromId("ADM-2026-AB23CD"), "admin");
  assert.equal(inferRoleHintFromId("ADMIN-2026-AB23CD"), "admin");
  assert.equal(inferRoleHintFromId("SF-2026-AB23CD"), "survivor");

  // Neutral invitation email check
  const email = buildNeutralOrganizationInvitationEmail({
    inviteUrl: "http://localhost:5173/join-organization?invite=secret",
    inviteCode: "secret",
    expiresAt: new Date("2026-12-31"),
  });
  const combined = `${email.subject}\n${email.text}\n${email.html}`.toLowerCase();
  for (const forbidden of [
    "violence",
    "abuse",
    "gbv",
    "report",
    "assault",
    "domestic",
    "survivor",
    "rape",
    "harassment",
    "danger",
  ]) {
    assert.equal(
      combined.includes(forbidden),
      false,
      `Invitation email must not contain "${forbidden}"`,
    );
  }

  // Complementary suppression: 1 small bucket (<10) forces next smallest bucket to also suppress
  const suppressedTopics = applyTopicSuppression(
    [
      { topic: "legal", rawCount: 4 },
      { topic: "medical", rawCount: 15 },
      { topic: "safety", rawCount: 25 },
    ],
    10,
    false,
  );
  const byTopic = new Map(suppressedTopics.map((t) => [t.topic, t.views]));
  assert.equal(byTopic.get("legal")?.suppressed, true);
  assert.equal(byTopic.get("legal")?.display, "fewer than 10");
  assert.equal(byTopic.get("medical")?.suppressed, true);
  assert.equal(byTopic.get("safety")?.suppressed, false);
  assert.equal(byTopic.get("safety")?.value, 25);

  // Coarse period must never include day-of-month
  const weekly = getCoarsePeriodLabel(new Date("2026-12-05T00:00:00Z"), "weekly");
  assert.match(weekly, /^\d{4}-W\d{2}$/);
  const monthly = getCoarsePeriodLabel(new Date("2026-12-05T00:00:00Z"), "monthly");
  assert.match(monthly, /^\d{4}-\d{2}$/);
});

test("End-to-end Organization registration, payment, invites, zero-link joining, atomic seats, reset access, and leak checks", async (t) => {
  const stores = {
    orgs: [] as any[],
    plans: DEFAULT_PLANS.map((p) => ({ ...p, active: true })),
    subs: [] as any[],
    payments: [] as any[],
    invoices: [] as any[],
    invites: [] as any[],
    sessions: [] as any[],
    profiles: [] as any[],
    events: [] as any[],
    aggregates: [] as any[],
    audits: [] as any[],
    admins: [] as any[],
  };

  const attachSave = (arr: any[], doc: any) => {
    doc.save = async () => doc;
    arr.push(doc);
    return doc;
  };

  // Seed 1 Admin
  const adminHash = await bcrypt.hash("AdminPass123!", 10);
  stores.admins.push({
    admin_id: "ADMIN-2026-TEST01",
    name: "Test Admin",
    email: "admin@safelink.test",
    password_hash: adminHash,
    token_version: 0,
  });

  // Stub Mongoose methods cleanly
  const originals: Array<[any, string, any]> = [];
  const stub = (obj: any, prop: string, fn: any) => {
    originals.push([obj, prop, obj[prop]]);
    obj[prop] = fn;
  };

  t.after(() => {
    for (const [obj, prop, orig] of originals) {
      obj[prop] = orig;
    }
  });

  stub(Admin, "findOne", (q: any) =>
    makeChain(stores.admins.filter((a) => matchesFilter(a, q)), true),
  );
  stub(AuditLog, "create", async (d: any) => {
    const rec = { ...d, createdAt: new Date() };
    stores.audits.push(rec);
    return rec;
  });

  stub(Plan, "countDocuments", async () => stores.plans.length);
  stub(Plan, "find", (q: any = {}) =>
    makeChain(stores.plans.filter((p) => matchesFilter(p, q))),
  );
  stub(Plan, "findOne", (q: any = {}) =>
    makeChain(stores.plans.filter((p) => matchesFilter(p, q)), true),
  );
  stub(Plan, "updateOne", async (q: any, u: any) => {
    const found = stores.plans.find((p) => matchesFilter(p, q));
    if (!found && u?.$setOnInsert) stores.plans.push({ ...u.$setOnInsert });
    return { modifiedCount: 1 };
  });

  stub(Organization, "find", (q: any = {}) =>
    makeChain(stores.orgs.filter((o) => matchesFilter(o, q))),
  );
  stub(Organization, "findOne", (q: any = {}) =>
    makeChain(stores.orgs.filter((o) => matchesFilter(o, q)), true),
  );
  stub(Organization, "create", async (d: any) => {
    if (stores.orgs.some((o) => o.org_id === d.org_id || o.contact_email_hash === d.contact_email_hash)) {
      const err: any = new Error("Duplicate key");
      err.code = 11000;
      err.keyPattern = { contact_email_hash: 1 };
      throw err;
    }
    return attachSave(stores.orgs, { ...d, created_at: new Date(), updated_at: new Date() });
  });
  stub(Organization, "deleteOne", async (q: any) => {
    stores.orgs = stores.orgs.filter((o) => !matchesFilter(o, q));
    return { deletedCount: 1 };
  });

  stub(Subscription, "find", (q: any = {}) =>
    makeChain(stores.subs.filter((s) => matchesFilter(s, q))),
  );
  stub(Subscription, "findOne", (q: any = {}) =>
    makeChain(stores.subs.filter((s) => matchesFilter(s, q)), true),
  );
  stub(Subscription, "create", async (d: any) =>
    attachSave(stores.subs, { ...d, created_at: new Date(), updated_at: new Date() }),
  );
  stub(Subscription, "deleteOne", async (q: any) => {
    stores.subs = stores.subs.filter((s) => !matchesFilter(s, q));
    return { deletedCount: 1 };
  });
  stub(Subscription, "updateOne", async (q: any, u: any) => {
    const found = stores.subs.find((s) => matchesFilter(s, q));
    if (found && u?.$inc?.seats_used) {
      found.seats_used += u.$inc.seats_used;
    }
    return { modifiedCount: found ? 1 : 0 };
  });
  stub(Subscription, "updateMany", async (q: any, u: any) => {
    let c = 0;
    for (const s of stores.subs) {
      if (matchesFilter(s, q)) {
        if (u?.$set) Object.assign(s, u.$set);
        c += 1;
      }
    }
    return { modifiedCount: c };
  });
  stub(Subscription, "findOneAndUpdate", async (q: any, u: any) => {
    const found = stores.subs.find((s) => matchesFilter(s, q));
    if (!found) return null;
    if (u?.$inc) {
      for (const [k, v] of Object.entries(u.$inc)) {
        found[k] = Number(found[k] ?? 0) + Number(v);
      }
    }
    if (u?.$set) Object.assign(found, u.$set);
    return found;
  });

  stub(Payment, "find", (q: any = {}) =>
    makeChain(stores.payments.filter((p) => matchesFilter(p, q))),
  );
  stub(Payment, "findOne", (q: any = {}) =>
    makeChain(stores.payments.filter((p) => matchesFilter(p, q)), true),
  );
  stub(Payment, "create", async (d: any) =>
    attachSave(stores.payments, { ...d, created_at: new Date(), updated_at: new Date() }),
  );

  stub(Invoice, "find", (q: any = {}) =>
    makeChain(stores.invoices.filter((inv) => matchesFilter(inv, q))),
  );
  stub(Invoice, "create", async (d: any) =>
    attachSave(stores.invoices, { ...d, issued_at: new Date() }),
  );
  stub(Invoice, "updateMany", async (q: any, u: any) => {
    let c = 0;
    for (const inv of stores.invoices) {
      if (matchesFilter(inv, q)) {
        if (u?.$set) Object.assign(inv, u.$set);
        c += 1;
      }
    }
    return { modifiedCount: c };
  });

  stub(OrganizationInvite, "countDocuments", async (q: any = {}) =>
    stores.invites.filter((i) => matchesFilter(i, q)).length,
  );
  stub(OrganizationInvite, "exists", async (q: any = {}) =>
    stores.invites.some((i) => matchesFilter(i, q)) ? { _id: "1" } : null,
  );
  stub(OrganizationInvite, "find", (q: any = {}) =>
    makeChain(stores.invites.filter((i) => matchesFilter(i, q))),
  );
  stub(OrganizationInvite, "findOne", (q: any = {}) =>
    makeChain(stores.invites.filter((i) => matchesFilter(i, q)), true),
  );
  stub(OrganizationInvite, "create", async (d: any) =>
    attachSave(stores.invites, { ...d }),
  );
  stub(OrganizationInvite, "updateOne", async (q: any, u: any) => {
    const found = stores.invites.find((i) => matchesFilter(i, q));
    if (!found) return { modifiedCount: 0 };
    if (u?.$inc) {
      for (const [k, v] of Object.entries(u.$inc)) {
        found[k] = Number(found[k] ?? 0) + Number(v);
      }
    }
    if (u?.$set) Object.assign(found, u.$set);
    return { modifiedCount: 1 };
  });
  stub(OrganizationInvite, "updateMany", async (q: any, u: any) => {
    let c = 0;
    for (const inv of stores.invites) {
      if (matchesFilter(inv, q)) {
        if (u?.$set) Object.assign(inv, u.$set);
        c += 1;
      }
    }
    return { modifiedCount: c };
  });
  stub(OrganizationInvite, "findOneAndUpdate", async (q: any, u: any) => {
    const found = stores.invites.find((i) => matchesFilter(i, q));
    if (!found) return null;
    if (u?.$inc) {
      for (const [k, v] of Object.entries(u.$inc)) {
        found[k] = Number(found[k] ?? 0) + Number(v);
      }
    }
    if (u?.$set) Object.assign(found, u.$set);
    return found;
  });

  stub(Session, "find", (q: any = {}) =>
    makeChain(stores.sessions.filter((s) => matchesFilter(s, q))),
  );
  stub(Session, "findOne", (q: any = {}) =>
    makeChain(stores.sessions.filter((s) => matchesFilter(s, q)), true),
  );
  stub(Session, "create", async (d: any) =>
    attachSave(stores.sessions, { ...d, created_at: new Date() }),
  );
  stub(Session, "deleteOne", async (q: any) => {
    stores.sessions = stores.sessions.filter((s) => !matchesFilter(s, q));
    return { deletedCount: 1 };
  });

  stub(ConfidentialProfile, "create", async (d: any) =>
    attachSave(stores.profiles, { ...d, createdAt: new Date(), updatedAt: new Date() }),
  );

  stub(OrgContentEvent, "create", async (d: any) => {
    const rec = { ...d };
    stores.events.push(rec);
    return rec;
  });
  stub(OrgContentEvent, "find", (q: any = {}) =>
    makeChain(stores.events.filter((e) => matchesFilter(e, q))),
  );

  stub(OrgAggregate, "find", (q: any = {}) =>
    makeChain(stores.aggregates.filter((a) => matchesFilter(a, q))),
  );
  stub(OrgAggregate, "findOne", (q: any = {}) =>
    makeChain(stores.aggregates.filter((a) => matchesFilter(a, q)), true),
  );
  stub(OrgAggregate, "findOneAndUpdate", async (q: any, u: any) => {
    let found = stores.aggregates.find((a) => matchesFilter(a, q));
    if (!found) {
      found = { ...(u?.$set ?? {}) };
      stores.aggregates.push(found);
    } else if (u?.$set) {
      Object.assign(found, u.$set);
    }
    return found;
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const { port } = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${port}`;

  const adminToken = jwt.sign(
    { sub: "ADMIN-2026-TEST01", id: "ADMIN-2026-TEST01", role: "admin", token_version: 0 },
    process.env.JWT_SECRET!,
    { expiresIn: "1h" },
  );

  // 1. Register Organization fails without privacy agreement
  const badReg = await fetch(`${baseUrl}/api/organizations/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Hope Clinic",
      type: "hospital",
      contact_person: "Selam Tadesse",
      contact_email: "selam@hopeclinic.org",
      phone: "+251911223344",
      city: "Addis Ababa",
      country: "Ethiopia",
      approximate_employees: 50,
      password: "StrongPassword123!",
      confirm_password: "StrongPassword123!",
      privacy_agreement_accepted: false,
      plan_code: "standard",
    }),
  });
  assert.equal(badReg.status, 400);

  // 2. Register Organization succeeds and encrypts sensitive contact fields
  const regRes = await fetch(`${baseUrl}/api/organizations/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Hope Clinic",
      type: "hospital",
      contact_person: "Selam Tadesse",
      contact_email: "selam@hopeclinic.org",
      phone: "+251911223344",
      city: "Addis Ababa",
      country: "Ethiopia",
      approximate_employees: 50,
      password: "StrongPassword123!",
      confirm_password: "StrongPassword123!",
      privacy_agreement_accepted: true,
      plan_code: "standard",
    }),
  });
  assert.equal(regRes.status, 201);
  const regJson = (await regRes.json()) as any;
  const orgId = regJson.id;
  const orgToken = regJson.token;
  assert.match(orgId, /^ORG-\d{4}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/);

  const storedOrg = stores.orgs.find((o) => o.org_id === orgId);
  assert.ok(storedOrg);
  assert.equal(isEncryptedString(storedOrg.contact_email_enc), true);
  assert.ok(!storedOrg.contact_email_enc.includes("selam@hopeclinic.org"));

  // 3. Cannot create invitations before email is verified
  const unverifiedInviteAttempt = await fetch(
    `${baseUrl}/api/organizations/me/invitations/link`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${orgToken}`,
      },
      body: JSON.stringify({ max_uses: 5 }),
    },
  );
  assert.equal(unverifiedInviteAttempt.status, 403);

  // Verify email via OTP
  const otpCode = "654321";
  storedOrg.email_verification_code_hash = await bcrypt.hash(otpCode, 10);
  storedOrg.email_verification_expires = new Date(Date.now() + 60_000);

  const verifyRes = await fetch(`${baseUrl}/api/organizations/verify-email`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${orgToken}`,
    },
    body: JSON.stringify({ code: otpCode }),
  });
  assert.equal(verifyRes.status, 200);

  // Newly registered org starts in pending_approval and cannot activate payment before admin approval
  assert.equal(storedOrg.approval_status, "pending_approval");
  const unapprovedPayAttempt = await fetch(`${baseUrl}/api/organizations/me/payments`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${orgToken}`,
    },
    body: JSON.stringify({
      plan_code: "standard",
      provider: "gateway_stub",
      transaction_reference: "TX-UNAPPROVED",
      idempotency_key: "idem-unapproved",
    }),
  });
  assert.equal(unapprovedPayAttempt.status, 403);

  // Admin approves organization application
  const orgApproveRes = await fetch(
    `${baseUrl}/api/admin/organizations/${orgId}/approve`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
    },
  );
  assert.equal(orgApproveRes.status, 200);
  assert.equal(storedOrg.approval_status, "approved");

  // 4. Submit gateway stub payment (server sets amount / SET_PRICE, ignores client amount) -> webhook verifies & approves
  const payRes = await fetch(`${baseUrl}/api/organizations/me/payments`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${orgToken}`,
    },
    body: JSON.stringify({
      plan_code: "standard",
      provider: "gateway_stub",
      transaction_reference: "TX-STUB-001",
      amount: 1, // Attempted client tamper -> must be ignored!
      idempotency_key: "idem-001",
    }),
  });
  assert.equal(payRes.status, 201);
  const payJson = (await payRes.json()) as any;
  assert.equal(payJson.payment.amount_display, "SET_PRICE");
  assert.equal(payJson.payment.amount, null);

  // Admin approves payment
  const approveRes = await fetch(
    `${baseUrl}/api/admin/organizations/payments/${payJson.payment.payment_id}/approve`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
    },
  );
  assert.equal(approveRes.status, 200);
  assert.equal(stores.subs[0].status, "active");

  // Webhook signature rejection check
  const stubProvider = new StubGatewayPaymentProvider();
  assert.equal(verifyHmacSha256Signature("{}", "bad-sig", "secret"), false);
  await assert.rejects(
    () =>
      stubProvider.handleWebhook({
        rawBody: "{}",
        signature: "bad",
        payload: { event_id: "evt-1", payment_id: payJson.payment.payment_id },
      }),
    /INVALID_WEBHOOK_SIGNATURE/,
  );

  // 5. Create email invite, employee ID invite, and link invite
  const emailInvRes = await fetch(
    `${baseUrl}/api/organizations/me/invitations/email`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${orgToken}`,
      },
      body: JSON.stringify({ emails: ["worker1@hopeclinic.org"] }),
    },
  );
  assert.equal(emailInvRes.status, 201);
  const emailInvDoc = stores.invites.find((i) => i.method === "email");
  assert.ok(emailInvDoc);
  assert.equal(isEncryptedString(emailInvDoc.email_enc), true);

  const empInvRes = await fetch(
    `${baseUrl}/api/organizations/me/invitations/employee-ids`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${orgToken}`,
      },
      body: JSON.stringify({ employee_ids: ["EMP-9001"] }),
    },
  );
  assert.equal(empInvRes.status, 201);
  const empInvDoc = stores.invites.find((i) => i.method === "employee_id");
  assert.ok(empInvDoc);
  assert.ok(!JSON.stringify(empInvDoc).includes("EMP-9001"));

  const linkInvRes = await fetch(
    `${baseUrl}/api/organizations/me/invitations/link`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${orgToken}`,
      },
      body: JSON.stringify({ max_uses: 2 }),
    },
  );
  assert.equal(linkInvRes.status, 201);
  const linkJson = (await linkInvRes.json()) as any;
  assert.ok(linkJson.invite_code);

  // Generic error on invalid invite
  const badValidate = await fetch(`${baseUrl}/api/org-invites/validate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ orgCode: orgId, employeeId: "WRONG-ID" }),
  });
  assert.equal(badValidate.status, 400);
  const badValidateJson = (await badValidate.json()) as any;
  assert.equal(badValidateJson.message, "This invitation is not valid.");

  // 6. Employee 1 joins as Anonymous via link invite
  const anonJoinRes = await fetch(
    `${baseUrl}/api/org-invites/register/anonymous`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        inviteToken: linkJson.invite_code,
        password: "WorkerPassword123!",
        language: "en",
      }),
    },
  );
  assert.equal(anonJoinRes.status, 201);
  const anonJoinJson = (await anonJoinRes.json()) as any;
  const anonId = anonJoinJson.session.safelink_id;
  const anonToken = anonJoinJson.token;

  // Employee 2 joins as Confidential via Employee ID
  const confJoinRes = await fetch(
    `${baseUrl}/api/org-invites/register/confidential`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orgCode: orgId,
        employeeId: "EMP-9001",
        password: "WorkerPassword456!",
        preferred_language: "am",
      }),
    },
  );
  assert.equal(confJoinRes.status, 201);

  // Verify zero-link in DB: invite has NO account/safelink ID, Session has encrypted org_ref_enc
  assert.equal((empInvDoc as any).safelink_id, undefined);
  assert.equal((empInvDoc as any).account_id, undefined);
  assert.equal(empInvDoc.status, "redeemed");
  const anonSession = stores.sessions.find((s) => s.safelink_id === anonId);
  assert.ok(anonSession?.org_membership?.org_ref_enc);
  assert.equal(isEncryptedString(anonSession.org_membership.org_ref_enc), true);
  assert.ok(!anonSession.org_membership.org_ref_enc.includes(orgId));

  // Verify email invite deletion upon expiration
  emailInvDoc.expires_at = new Date(Date.now() - 10_000);
  await runOrgAggregateBatchJob({ actorId: "test" });
  assert.equal(emailInvDoc.status, "expired");
  assert.equal(emailInvDoc.email_enc, null);
  assert.equal(emailInvDoc.email_hash, null);

  // 7. Atomic seat limit check under 2 simultaneous redemptions when 1 seat remains
  const sub = stores.subs[0];
  sub.seat_limit = sub.seats_used + 1; // exactly 1 seat remaining
  const link2Res = await fetch(`${baseUrl}/api/organizations/me/invitations/link`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${orgToken}`,
    },
    body: JSON.stringify({ max_uses: 5 }),
  });
  const link2Json = (await link2Res.json()) as any;

  const [raceA, raceB] = await Promise.all([
    fetch(`${baseUrl}/api/org-invites/register/anonymous`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        inviteToken: link2Json.invite_code,
        password: "RacePassword1!",
        language: "en",
      }),
    }),
    fetch(`${baseUrl}/api/org-invites/register/anonymous`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        inviteToken: link2Json.invite_code,
        password: "RacePassword2!",
        language: "en",
      }),
    }),
  ]);
  const raceStatuses = [raceA.status, raceB.status].sort();
  assert.deepEqual(raceStatuses, [201, 400]);

  // 8. Automated leak-detection test across ALL organization endpoints
  const orgEndpoints = [
    "/api/organizations/me/overview",
    "/api/organizations/me/invitations/summary",
    "/api/organizations/me/payments",
    "/api/organizations/me/statistics",
  ];
  for (const ep of orgEndpoints) {
    const r = await fetch(`${baseUrl}${ep}`, {
      headers: { Authorization: `Bearer ${orgToken}` },
    });
    assert.equal(r.status, 200);
    const bodyText = await r.text();
    for (const forbidden of FORBIDDEN_ORG_RESPONSE_FIELDS) {
      assert.equal(
        bodyText.includes(`"${forbidden}"`),
        false,
        `Org endpoint ${ep} must never return field "${forbidden}"`,
      );
    }
    assert.equal(
      /SF-\d{4}-|RPT-\d{4}-/.test(bodyText),
      false,
      `Org endpoint ${ep} must never contain SAFE/Report IDs`,
    );
  }

  // Verify small-group suppression (<10 active members)
  const statsRes = await fetch(`${baseUrl}/api/organizations/me/statistics`, {
    headers: { Authorization: `Bearer ${orgToken}` },
  });
  const statsJson = (await statsRes.json()) as any;
  assert.equal(statsJson.latest.suppressed_all, true);
  assert.equal(statsJson.latest.accounts_activated.display, "fewer than 10");

  // 9. Reset access expires existing employee memberships immediately while keeping account intact
  const resetRes = await fetch(`${baseUrl}/api/organizations/me/reset-access`, {
    method: "POST",
    headers: { Authorization: `Bearer ${orgToken}` },
  });
  assert.equal(resetRes.status, 200);

  const entAfterReset = await getEntitlementsForSurvivor(anonId);
  assert.equal(entAfterReset.status, "lapsed");
  assert.equal(entAfterReset.core_services_available, true);

  // Anonymous account still exists & can hit /api/auth/me
  const meAfterReset = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${anonToken}` },
  });
  assert.equal(meAfterReset.status, 200);

  // 10. Existing logged-in account joining via /api/org-invites/join
  const link3Res = await fetch(`${baseUrl}/api/organizations/me/invitations/link`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${orgToken}`,
    },
    body: JSON.stringify({ max_uses: 5 }),
  });
  const link3Json = (await link3Res.json()) as any;
  sub.seat_limit = 50;

  const joinExistingRes = await fetch(`${baseUrl}/api/org-invites/join`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${anonToken}`,
    },
    body: JSON.stringify({ inviteToken: link3Json.invite_code }),
  });
  assert.equal(joinExistingRes.status, 200);
  const entAfterRejoin = await getEntitlementsForSurvivor(anonId);
  assert.equal(entAfterRejoin.status, "active");

  // 11. CSV export leak check & Admin organizations endpoint leak check
  const csvRes = await fetch(`${baseUrl}/api/organizations/me/statistics/export.csv`, {
    headers: { Authorization: `Bearer ${orgToken}` },
  });
  assert.equal(csvRes.status, 200);
  const csvText = await csvRes.text();
  assert.equal(/SF-\d{4}-|RPT-\d{4}-/.test(csvText), false);
  assert.ok(csvText.includes("fewer than 10"));

  const adminOrgsRes = await fetch(`${baseUrl}/api/admin/organizations`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(adminOrgsRes.status, 200);
  const adminOrgsText = await adminOrgsRes.text();
  assert.equal(/SF-\d{4}-|RPT-\d{4}-/.test(adminOrgsText), false);
  for (const forbidden of ["safelink_id", "conversation_id", "report_id"]) {
    assert.equal(adminOrgsText.includes(`"${forbidden}"`), false);
  }
});
