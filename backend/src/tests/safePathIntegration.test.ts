import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test_safepath_jwt_secret";
process.env.CONVERSATION_ENCRYPTION_KEY =
  process.env.CONVERSATION_ENCRYPTION_KEY || "0123456789abcdef".repeat(4);

import app from "../app";
import { Admin } from "../models/Admin";
import { Advertisement } from "../models/Advertisement";
import { AdvertisementAnalytics } from "../models/AdvertisementAnalytics";
import { AnonymousReportAccess } from "../models/AnonymousReportAccess";
import { AuditLog } from "../models/AuditLog";
import { ConfidentialProfile } from "../models/ConfidentialProfile";
import Conversation from "../models/Conversation";
import { Invoice } from "../models/Invoice";
import { Organization } from "../models/Organization";
import { OrganizationInvite } from "../models/OrganizationInvite";
import { Payment } from "../models/Payment";
import { Plan } from "../models/Plan";
import RagConversation from "../models/RagConversation";
import { Report } from "../models/Report";
import { ReportAuditLog } from "../models/ReportAuditLog";
import { ReportConversation } from "../models/ReportConversation";
import { ReportDraft } from "../models/ReportDraft";
import { Reviewer } from "../models/Reviewer";
import { Session } from "../models/Session";
import { Subscription } from "../models/Subscription";
import { UserNotification } from "../models/UserNotification";
import { DEFAULT_PLANS } from "../services/org/planService";

function matchesFilter(doc: any, filter: Record<string, any> = {}): boolean {
  for (const [key, cond] of Object.entries(filter)) {
    if (key === "$expr") continue;
    const val = doc[key];
    if (cond && typeof cond === "object" && !(cond instanceof Date) && !Array.isArray(cond)) {
      if ("$gt" in cond) {
        const rhs = cond.$gt instanceof Date ? cond.$gt.getTime() : cond.$gt;
        const lhs = val instanceof Date ? val.getTime() : val ? new Date(val).getTime() : -1;
        if (!(lhs > rhs)) return false;
      }
      if ("$gte" in cond) {
        const rhs = cond.$gte instanceof Date ? cond.$gte.getTime() : cond.$gte;
        const lhs = val instanceof Date ? val.getTime() : val ? new Date(val).getTime() : -1;
        if (!(lhs >= rhs)) return false;
      }
      if ("$lte" in cond) {
        const rhs = cond.$lte instanceof Date ? cond.$lte.getTime() : cond.$lte;
        const lhs = val instanceof Date ? val.getTime() : val ? new Date(val).getTime() : Infinity;
        if (!(lhs <= rhs)) return false;
      }
      if ("$lt" in cond) {
        const rhs = cond.$lt instanceof Date ? cond.$lt.getTime() : cond.$lt;
        const lhs = val instanceof Date ? val.getTime() : val ? new Date(val).getTime() : Infinity;
        if (!(lhs < rhs)) return false;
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

test("SafePath Acceptance Tests: Anonymous Users, Confidential Users, Organizations, and Advertisements", async (t) => {
  const stores = {
    sessions: [] as any[],
    profiles: [] as any[],
    convos: [] as any[],
    ragConvos: [] as any[],
    drafts: [] as any[],
    reports: [] as any[],
    reportConvos: [] as any[],
    anonReportAccess: [] as any[],
    notifications: [] as any[],
    reviewers: [] as any[],
    admins: [] as any[],
    orgs: [] as any[],
    subs: [] as any[],
    plans: DEFAULT_PLANS.map((p) => {
      const doc: any = { ...p, active: true };
      doc.save = async () => doc;
      return doc;
    }),
    payments: [] as any[],
    invoices: [] as any[],
    invites: [] as any[],
    ads: [] as any[],
    adAnalytics: [] as any[],
    audits: [] as any[],
  };

  const attachSave = (arr: any[], doc: any) => {
    doc.save = async () => doc;
    arr.push(doc);
    return doc;
  };

  const originals: Array<[any, string, any]> = [];
  const stub = (obj: any, prop: string, fn: any) => {
    originals.push([obj, prop, obj[prop]]);
    obj[prop] = fn;
  };
  t.after(() => {
    for (const [obj, prop, orig] of originals) obj[prop] = orig;
  });

  const wireModel = (ModelObj: any, arrKey: keyof typeof stores, idField?: string) => {
    const getArr = () => stores[arrKey];
    stub(ModelObj, "find", (q: any = {}) =>
      makeChain(getArr().filter((d) => matchesFilter(d, q))),
    );
    stub(ModelObj, "findOne", (q: any = {}) =>
      makeChain(getArr().filter((d) => matchesFilter(d, q)), true),
    );
    stub(ModelObj, "exists", async (q: any = {}) =>
      getArr().some((d) => matchesFilter(d, q)) ? { _id: "1" } : null,
    );
    stub(ModelObj, "countDocuments", async (q: any = {}) =>
      getArr().filter((d) => matchesFilter(d, q)).length,
    );
    stub(ModelObj, "create", async (d: any) => {
      if (idField && getArr().some((x) => x[idField] === d[idField])) {
        const err: any = new Error("Dup");
        err.code = 11000;
        err.keyPattern = { [idField]: 1 };
        throw err;
      }
      return attachSave(getArr(), {
        ...d,
        created_at: d.created_at ?? new Date(),
        updated_at: new Date(),
      });
    });
    stub(ModelObj, "deleteOne", async (q: any) => {
      const before = getArr().length;
      (stores as any)[arrKey] = getArr().filter((d) => !matchesFilter(d, q));
      return { deletedCount: before - getArr().length };
    });
    stub(ModelObj, "deleteMany", async (q: any) => {
      const before = getArr().length;
      (stores as any)[arrKey] = getArr().filter((d) => !matchesFilter(d, q));
      return { deletedCount: before - getArr().length };
    });
    stub(ModelObj, "updateOne", async (q: any, u: any) => {
      const d = getArr().find((x) => matchesFilter(x, q));
      if (!d) return { modifiedCount: 0 };
      if (u?.$set) Object.assign(d, u.$set);
      if (u?.$inc) {
        for (const [k, v] of Object.entries(u.$inc)) {
          d[k] = Number(d[k] ?? 0) + Number(v);
        }
      }
      return { modifiedCount: 1 };
    });

    stub(ModelObj, "updateMany", async (q: any, u: any) => {
      let c = 0;
      for (const d of getArr()) {
        if (matchesFilter(d, q)) {
          if (u?.$set) Object.assign(d, u.$set);
          c += 1;
        }
      }
      return { modifiedCount: c };
    });
    stub(ModelObj, "findOneAndUpdate", async (q: any, u: any, opts: any = {}) => {
      let found = getArr().find((d) => matchesFilter(d, q));
      if (!found && opts?.upsert) {
        found = attachSave(getArr(), { ...(u?.$setOnInsert ?? {}), ...(u?.$set ?? {}) });
      }
      if (!found) return null;
      if (u?.$set) Object.assign(found, u.$set);
      if (u?.$inc) {
        for (const [k, v] of Object.entries(u.$inc)) {
          found[k] = Number(found[k] ?? 0) + Number(v);
        }
      }
      if (u?.$push) {
        for (const [k, v] of Object.entries(u.$push)) {
          if (!Array.isArray(found[k])) found[k] = [];
          found[k].push(v);
        }
      }
      return found;
    });
  };

  wireModel(Session, "sessions", "safelink_id");
  wireModel(ConfidentialProfile, "profiles", "safelink_id");
  wireModel(Conversation, "convos", "conversation_id");
  wireModel(RagConversation, "ragConvos", "rag_conversation_id");
  wireModel(ReportDraft, "drafts", "draft_id");
  wireModel(Report, "reports", "report_id");
  wireModel(ReportConversation, "reportConvos", "report_id");
  wireModel(AnonymousReportAccess, "anonReportAccess", "report_id");
  wireModel(UserNotification, "notifications", "notification_id");
  wireModel(Reviewer, "reviewers", "reviewer_id");
  wireModel(Admin, "admins", "admin_id");
  wireModel(Organization, "orgs", "org_id");
  wireModel(Subscription, "subs", "subscription_id");
  wireModel(Plan, "plans", "code");
  wireModel(Payment, "payments", "payment_id");
  wireModel(Invoice, "invoices", "invoice_id");
  wireModel(OrganizationInvite, "invites", "invite_id");
  wireModel(Advertisement, "ads", "ad_id");
  wireModel(AdvertisementAnalytics, "adAnalytics");
  wireModel(AuditLog, "audits");
  stub(ReportAuditLog, "create", async (d: any) => d);

  stores.admins.push({
    admin_id: "ADMIN-2026-ACCEPT",
    name: "Admin",
    email: "admin@safepath.test",
    password_hash: await bcrypt.hash("AdminPass123!", 10),
    token_version: 0,
  });
  stores.reviewers.push({
    reviewer_id: "REV-2026-ACCEPT",
    name: "Reviewer One",
    email: "rev@safepath.test",
    password_hash: await bcrypt.hash("ReviewerPass123!", 10),
    active: true,
    token_version: 0,
  });

  const adminToken = jwt.sign(
    { sub: "ADMIN-2026-ACCEPT", id: "ADMIN-2026-ACCEPT", role: "admin", token_version: 0 },
    process.env.JWT_SECRET!,
    { expiresIn: "1h" },
  );
  const reviewerToken = jwt.sign(
    { sub: "REV-2026-ACCEPT", id: "REV-2026-ACCEPT", role: "reviewer", token_version: 0 },
    process.env.JWT_SECRET!,
    { expiresIn: "1h" },
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const { port } = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${port}`;

  // =========================================================================
  // 1. ANONYMOUS USER TESTS
  // =========================================================================
  const anonRegRes = await fetch(`${baseUrl}/api/auth/register/anonymous`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: "AnonPassword123!", language: "en" }),
  });
  assert.equal(anonRegRes.status, 201);
  const anonReg = (await anonRegRes.json()) as any;
  const anonId = anonReg.session.safelink_id;
  const anonToken = anonReg.token;
  assert.ok(anonReg.recovery_code);

  // Add temporary advisor conversation + unsubmitted draft
  await Conversation.create({
    conversation_id: "CONV-TEMP-1",
    session_id: anonId,
    advisor_id: "ADV-1",
    advisor_type: "medical",
    messages: [{ message_id: "m1", sender: "user", type: "text", text: "temp" }],
  });
  await ReportDraft.create({
    draft_id: "DRAFT-TEMP-1",
    safelink_id: anonId,
    method: "letter",
    letter_body: "unsubmitted draft",
    attachments: [],
    chat_messages: [],
  });

  // Submit formal anonymous GBV report (no evidence required)
  const anonSubmitRes = await fetch(`${baseUrl}/api/reports/submit`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${anonToken}`,
    },
    body: JSON.stringify({
      type: "normal",
      method: "form",
      screening_answers: {
        q1_category: "physical_violence",
        q2_unwanted_or_harmful: "yes",
        q3_force_or_power_abuse: "yes",
        q4_gender_connected: "yes",
        q5_safety_dignity_impact: "yes",
      },
      reporter_role: "survivor",
      what_happened: "Anonymous incident report without evidence.",
    }),
  });
  assert.equal(anonSubmitRes.status, 201);
  const anonSubmitJson = (await anonSubmitRes.json()) as any;
  assert.equal(anonSubmitJson.is_anonymous_report, true);
  assert.ok(anonSubmitJson.report.reference_number.startsWith("RPT-"));
  assert.ok(anonSubmitJson.report_recovery_code);

  // Anonymous user must NOT have account-linked report history
  const anonHistoryRes = await fetch(`${baseUrl}/api/reports/my`, {
    headers: { Authorization: `Bearer ${anonToken}` },
  });
  assert.equal(anonHistoryRes.status, 200);
  const anonHistoryJson = (await anonHistoryRes.json()) as any;
  assert.equal(anonHistoryJson.reports.length, 0);

  // Logout anonymous user -> temporary advisor convo & unsubmitted draft DELETED, submitted report RETAINED
  const anonLogoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
    method: "POST",
    headers: { Authorization: `Bearer ${anonToken}` },
  });
  assert.equal(anonLogoutRes.status, 200);
  assert.equal(stores.convos.length, 0, "Temporary advisor chat must be deleted on anonymous logout");
  assert.equal(stores.drafts.length, 0, "Unsubmitted draft must be deleted on anonymous logout");
  assert.equal(stores.reports.length, 1, "Submitted anonymous report must be retained after logout");

  // Authorized reviewer claims and responds to the anonymous report
  const anonReportId = anonSubmitJson.report.report_id;
  const claimRes = await fetch(`${baseUrl}/api/reviewer/reports/${anonReportId}/claim`, {
    method: "POST",
    headers: { Authorization: `Bearer ${reviewerToken}` },
  });
  assert.equal(claimRes.status, 200);

  const revMsgRes = await fetch(`${baseUrl}/api/reviewer/reports/${anonReportId}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${reviewerToken}`,
    },
    body: JSON.stringify({
      text: "We received your anonymous report. How can we assist safely?",
      message_kind: "guidance",
    }),
  });
  assert.equal(revMsgRes.status, 201);

  // Wrong recovery code fails
  const badRetrieveRes = await fetch(`${baseUrl}/api/reports/anonymous/retrieve`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      reference_number: anonSubmitJson.report.reference_number,
      recovery_code: "WRONG-CODE-0000",
    }),
  });
  assert.equal(badRetrieveRes.status, 401);

  // Correct reference number + secret recovery code retrieves report & reviewer response without identity
  const retrieveRes = await fetch(`${baseUrl}/api/reports/anonymous/retrieve`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      reference_number: anonSubmitJson.report.reference_number,
      recovery_code: anonSubmitJson.report_recovery_code,
    }),
  });
  assert.equal(retrieveRes.status, 200);
  const retrieved = (await retrieveRes.json()) as any;
  assert.equal(retrieved.report.safelink_id, undefined, "Anonymous retrieval must not leak session ID");
  assert.equal(retrieved.conversation.messages.length, 1);
  assert.match(retrieved.conversation.messages[0].text, /received your anonymous report/i);

  // Anonymous reporter can reply using the scoped access token
  const anonReplyRes = await fetch(
    `${baseUrl}/api/reports/anonymous/${anonReportId}/messages`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${retrieved.access_token}`,
      },
      body: JSON.stringify({ text: "Additional safe contact update." }),
    },
  );
  assert.equal(anonReplyRes.status, 201);

  // =========================================================================
  // 2. CONFIDENTIAL USER TESTS
  // =========================================================================
  const confRegRes = await fetch(`${baseUrl}/api/auth/register/confidential`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      password: "ConfPassword123!",
      preferred_language: "en",
      name: "Abebe Survivor",
      email: "conf@safepath.test",
    }),
  });
  assert.equal(confRegRes.status, 201);
  const confReg = (await confRegRes.json()) as any;
  const confId = confReg.session.safelink_id;
  const confToken = confReg.token;

  await Conversation.create({
    conversation_id: "CONV-CONF-1",
    session_id: confId,
    advisor_id: "ADV-1",
    advisor_type: "legal",
    messages: [{ message_id: "c1", sender: "user", type: "text", text: "Need legal advice" }],
  });

  const confSubmitRes = await fetch(`${baseUrl}/api/reports/submit`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${confToken}`,
    },
    body: JSON.stringify({
      type: "urgent",
      method: "urgent_form",
      short_message: "Need urgent confidential help.",
    }),
  });
  assert.equal(confSubmitRes.status, 201);
  const confSubmitJson = (await confSubmitRes.json()) as any;
  assert.equal(confSubmitJson.is_anonymous_report, false);
  assert.equal(confSubmitJson.report_recovery_code, undefined);

  // Logout confidential user -> data MUST BE RETAINED
  const confLogoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
    method: "POST",
    headers: { Authorization: `Bearer ${confToken}` },
  });
  assert.equal(confLogoutRes.status, 200);
  assert.equal(stores.convos.length, 1, "Confidential advisor chat must remain after logout");

  // Log in again and verify reports history is intact
  const confLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: confId, password: "ConfPassword123!" }),
  });
  assert.equal(confLoginRes.status, 200);
  const confLogin = (await confLoginRes.json()) as any;

  const confMyReportsRes = await fetch(`${baseUrl}/api/reports/my`, {
    headers: { Authorization: `Bearer ${confLogin.token}` },
  });
  assert.equal(confMyReportsRes.status, 200);
  const confMyReports = (await confMyReportsRes.json()) as any;
  assert.equal(confMyReports.reports.length, 1);

  // =========================================================================
  // 3. ORGANIZATION APPROVAL, PER-EMPLOYEE PRICING & PRIVACY TESTS
  // =========================================================================
  // Admin sets per-employee price on standard plan (100 ETB/employee)
  const planUpdateRes = await fetch(`${baseUrl}/api/admin/organizations/plans/standard`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      pricing_model: "per_employee",
      price_amount: 100,
      seat_limit: 50,
    }),
  });
  assert.equal(planUpdateRes.status, 200);

  const orgRegRes = await fetch(`${baseUrl}/api/organizations/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Unity Hospital",
      type: "hospital",
      contact_person: "Dr. Sara",
      contact_position: "HR Director",
      contact_email: "hr@unityhospital.org",
      phone: "+251911223344",
      address: "Bole Road, Addis Ababa",
      country: "Ethiopia",
      approximate_employees: 12,
      description: "Hospital staff wellbeing program",
      password: "OrgPassword123!",
      confirm_password: "OrgPassword123!",
      privacy_agreement_accepted: true,
      plan_code: "standard",
    }),
  });
  assert.equal(orgRegRes.status, 201);
  const orgReg = (await orgRegRes.json()) as any;
  assert.equal(orgReg.organization.approval_status, "pending_approval");
  assert.equal(orgReg.organization.contact_position, "HR Director");

  // Mark email verified & check unapproved org cannot pay
  stores.orgs[0].email_verified = true;
  const blockedPay = await fetch(`${baseUrl}/api/organizations/me/payments`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${orgReg.token}`,
    },
    body: JSON.stringify({
      plan_code: "standard",
      provider: "gateway_stub",
      transaction_reference: "DEMO-1",
    }),
  });
  assert.equal(blockedPay.status, 403);

  // Admin approves organization
  const approveOrgRes = await fetch(
    `${baseUrl}/api/admin/organizations/${orgReg.id}/approve`,
    { method: "POST", headers: { Authorization: `Bearer ${adminToken}` } },
  );
  assert.equal(approveOrgRes.status, 200);

  // Approved org submits per-employee payment (12 * 100 = 1200 ETB)
  const orgPayRes = await fetch(`${baseUrl}/api/organizations/me/payments`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${orgReg.token}`,
    },
    body: JSON.stringify({
      plan_code: "standard",
      provider: "gateway_stub",
      transaction_reference: "DEMO-1200",
      idempotency_key: "org-idem-1",
    }),
  });
  assert.equal(orgPayRes.status, 201);
  const orgPayJson = (await orgPayRes.json()) as any;
  assert.equal(orgPayJson.payment.amount, 1200);

  // Admin approves payment -> subscription active & invoice paid
  const payApproveRes = await fetch(
    `${baseUrl}/api/admin/organizations/payments/${orgPayJson.payment.payment_id}/approve`,
    { method: "POST", headers: { Authorization: `Bearer ${adminToken}` } },
  );
  assert.equal(payApproveRes.status, 200);
  assert.equal(stores.invoices[0].status, "paid");

  // Org cannot access survivor reports endpoints
  const orgReportAttempt = await fetch(`${baseUrl}/api/reports/my`, {
    headers: { Authorization: `Bearer ${orgReg.token}` },
  });
  assert.equal(orgReportAttempt.status, 403);

  // =========================================================================
  // 4. ADVERTISEMENT & REVENUE TRACKING TESTS
  // =========================================================================
  const adCreateRes = await fetch(`${baseUrl}/api/admin/ads`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      title: "Community Legal Aid Hotline",
      description: "Free public legal literacy workshops every Saturday.",
      campaign_name: "Legal Literacy 2026",
      advertiser_name: "Legal Aid Partner",
      advertiser_email: "ads@legalaid.org",
      destination_url: "https://example.org/legal-aid",
      placement: "awareness_section",
      start_date: new Date(Date.now() - 86400000).toISOString(),
      end_date: new Date(Date.now() + 30 * 86400000).toISOString(),
      agreed_payment: 5000,
      payment_status: "confirmed",
      initial_status: "pending_approval",
    }),
  });
  assert.equal(adCreateRes.status, 201);
  const adCreateJson = (await adCreateRes.json()) as any;
  assert.equal(adCreateJson.ad.status, "pending_approval");

  // Pending ad is not served publicly yet
  const beforeApprovePublic = await fetch(
    `${baseUrl}/api/ads/public?placement=awareness_section`,
  );
  const beforeApproveJson = (await beforeApprovePublic.json()) as any;
  assert.equal(beforeApproveJson.ads.length, 0);

  // Admin approves ad -> active
  const adApproveRes = await fetch(
    `${baseUrl}/api/admin/ads/${adCreateJson.ad.ad_id}/approve`,
    { method: "POST", headers: { Authorization: `Bearer ${adminToken}` } },
  );
  assert.equal(adApproveRes.status, 200);

  // Public placement returns active ad; sensitive/unknown placement rejected
  const publicAdsRes = await fetch(
    `${baseUrl}/api/ads/public?placement=awareness_section`,
  );
  assert.equal(publicAdsRes.status, 200);
  const publicAdsJson = (await publicAdsRes.json()) as any;
  assert.equal(publicAdsJson.ads.length, 1);
  assert.equal(publicAdsJson.ads[0].sponsored_label, "Sponsored Advertisement");

  const forbiddenPlacementRes = await fetch(
    `${baseUrl}/api/ads/public?placement=gbv_report_form`,
  );
  assert.equal(forbiddenPlacementRes.status, 400);

  // Track impression & click
  const impRes = await fetch(
    `${baseUrl}/api/ads/${adCreateJson.ad.ad_id}/impression`,
    { method: "POST" },
  );
  assert.equal(impRes.status, 200);
  const clkRes = await fetch(
    `${baseUrl}/api/ads/${adCreateJson.ad.ad_id}/click`,
    { method: "POST" },
  );
  assert.equal(clkRes.status, 200);

  // Revenue report separates confirmed ad revenue (5000) from demo org revenue (1200)
  const revRes = await fetch(`${baseUrl}/api/admin/ads/revenue`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(revRes.status, 200);
  const revJson = (await revRes.json()) as any;
  assert.equal(revJson.summary.confirmed_ad_revenue, 5000);
  assert.equal(revJson.summary.demo_organization_revenue, 1200);
  assert.equal(revJson.summary.total_confirmed_revenue, 5000);
});
