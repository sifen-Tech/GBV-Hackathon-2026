import assert from "node:assert/strict";
import http from "node:http";
import jwt from "jsonwebtoken";
import test from "node:test";
import app from "../src/app";
import { parseUrgentGpsLocation } from "../src/controllers/reportController";
import { Report } from "../src/models/Report";
import { ReportAuditLog } from "../src/models/ReportAuditLog";
import { ReportConversation } from "../src/models/ReportConversation";
import { Reviewer } from "../src/models/Reviewer";
import { Session } from "../src/models/Session";
import {
  sanitizeReportForReviewer,
  sanitizeReportForSurvivor,
} from "../src/services/reportSanitizer";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-urgent-location-secret";

const survivorId = "SL999001";
const reviewerId = "REV999001";
const otherReviewerId = "REV999002";

const survivorToken = jwt.sign(
  { safelink_id: survivorId, role: "survivor", token_version: 1 },
  process.env.JWT_SECRET!,
);
const reviewerToken = jwt.sign(
  { reviewer_id: reviewerId, role: "reviewer", token_version: 1 },
  process.env.JWT_SECRET!,
);
const otherReviewerToken = jwt.sign(
  { reviewer_id: otherReviewerId, role: "reviewer", token_version: 1 },
  process.env.JWT_SECRET!,
);

const reports = new Map<string, Record<string, any>>();
const auditLogs: Array<Record<string, any>> = [];

const chainQuery = <T>(value: T) => ({
  select: (_fields: string) => chainQuery(value),
  sort: (_sort: Record<string, number>) => chainQuery(value),
  limit: (_n: number) => chainQuery(value),
  lean: async () => value,
  then: (resolve: (v: T) => unknown, reject?: (e: unknown) => unknown) =>
    Promise.resolve(value).then(resolve, reject),
});

const originalSessionFindOne = Session.findOne;
const originalReviewerFindOne = Reviewer.findOne;
const originalReportCreate = Report.create;
const originalReportFindOne = Report.findOne;
const originalReportFind = Report.find;
const originalConvoCreate = ReportConversation.create;
const originalConvoFindOne = ReportConversation.findOne;
const originalAuditCreate = ReportAuditLog.create;
const originalAuditFind = ReportAuditLog.find;

let server: http.Server;
let baseUrl = "";

test.before(async () => {
  (Session as any).findOne = () =>
    chainQuery({ safelink_id: survivorId, token_version: 1 });
  (Reviewer as any).findOne = ({ reviewer_id }: { reviewer_id: string }) =>
    chainQuery({ reviewer_id, active: true, token_version: 1 });

  (Report as any).create = async (data: Record<string, unknown>) => {
    const doc = {
      ...data,
      toObject() {
        return { ...this };
      },
    };
    reports.set(String(data.report_id), doc);
    return doc;
  };
  (Report as any).findOne = (filter: Record<string, unknown>) => {
    const found = [...reports.values()].find(
      (r) =>
        (!filter.report_id || r.report_id === filter.report_id) &&
        (!filter.safelink_id || r.safelink_id === filter.safelink_id) &&
        (!filter.reference_number || r.reference_number === filter.reference_number),
    );
    return chainQuery(found ?? null);
  };
  (Report as any).find = (filter: Record<string, unknown>) => {
    const matches = [...reports.values()].filter(
      (r) =>
        (filter.assigned_reviewer_id === undefined ||
          r.assigned_reviewer_id === filter.assigned_reviewer_id) &&
        (filter.safelink_id === undefined || r.safelink_id === filter.safelink_id),
    );
    return chainQuery(matches);
  };
  (ReportConversation as any).create = async (data: Record<string, unknown>) => ({
    ...data,
    toObject() {
      return { ...this };
    },
  });
  (ReportConversation as any).findOne = () => chainQuery(null);
  (ReportAuditLog as any).create = async (data: Record<string, unknown>) => {
    auditLogs.push(data);
    return data;
  };
  (ReportAuditLog as any).find = () => chainQuery([]);

  server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Failed to bind urgent location test server");
  }
  baseUrl = `http://127.0.0.1:${address.port}`;
});

test.after(async () => {
  (Session as any).findOne = originalSessionFindOne;
  (Reviewer as any).findOne = originalReviewerFindOne;
  (Report as any).create = originalReportCreate;
  (Report as any).findOne = originalReportFindOne;
  (Report as any).find = originalReportFind;
  (ReportConversation as any).create = originalConvoCreate;
  (ReportConversation as any).findOne = originalConvoFindOne;
  (ReportAuditLog as any).create = originalAuditCreate;
  (ReportAuditLog as any).find = originalAuditFind;
  await new Promise<void>((resolve, reject) =>
    server.close((err) => (err ? reject(err) : resolve())),
  );
});

test.beforeEach(() => {
  reports.clear();
  auditLogs.length = 0;
});

test("parseUrgentGpsLocation validates coordinates, accuracy, and timestamp safely", () => {
  const valid = parseUrgentGpsLocation({
    latitude: 9.019194,
    longitude: 38.752464,
    accuracy: 18.5,
    timestamp: 1733390000000,
  });
  assert.ok(valid);
  assert.equal(valid.latitude, 9.019194);
  assert.equal(valid.longitude, 38.752464);
  assert.equal(valid.accuracy, 18.5);
  assert.ok(valid.timestamp instanceof Date);

  assert.equal(parseUrgentGpsLocation(undefined), null);
  assert.equal(parseUrgentGpsLocation(null), null);
  assert.equal(
    parseUrgentGpsLocation({ latitude: 95, longitude: 38.75, accuracy: 10, timestamp: 1733390000000 }),
    null,
  );
  assert.equal(
    parseUrgentGpsLocation({ latitude: 9.0, longitude: 181, accuracy: 10, timestamp: 1733390000000 }),
    null,
  );
  assert.equal(
    parseUrgentGpsLocation({ latitude: 9.0, longitude: 38.75, accuracy: -1, timestamp: 1733390000000 }),
    null,
  );
  assert.equal(
    parseUrgentGpsLocation({ latitude: 9.0, longitude: 38.75, accuracy: 10, timestamp: 0 }),
    null,
  );
});

test("sanitizers hide raw GPS coordinates from survivors and preserve them for authorized responders", () => {
  const sampleReport = {
    report_id: "rep-1",
    gps_location: {
      latitude: 9.019194,
      longitude: 38.752464,
      accuracy: 15,
      timestamp: new Date("2026-12-05T10:00:00.000Z"),
    },
    internal_actions: [{ note: "internal" }],
    attachments: [],
  };

  const survivorView = sanitizeReportForSurvivor(sampleReport);
  assert.equal("gps_location" in survivorView, false);
  assert.equal(survivorView.gps_location_shared, true);

  const responderView = sanitizeReportForReviewer(sampleReport);
  assert.deepEqual(responderView.gps_location, sampleReport.gps_location);
});

test("urgent report attaches one-time GPS only for assigned responders and never blocks manual submission", async () => {
  // Unauthenticated submit is rejected
  const unauthRes = await fetch(`${baseUrl}/api/reports/submit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      type: "urgent",
      method: "urgent_form",
      short_message: "Need help now",
    }),
  });
  assert.equal(unauthRes.status, 401);

  // Urgent report WITH one-time GPS
  const withGpsRes = await fetch(`${baseUrl}/api/reports/submit`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${survivorToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      type: "urgent",
      method: "urgent_form",
      short_message: "Need urgent assistance",
      location_text: "Bole, near Atlas",
      gps_location: {
        latitude: 9.019194,
        longitude: 38.752464,
        accuracy: 22,
        timestamp: 1733390000000,
      },
    }),
  });
  assert.equal(withGpsRes.status, 201);
  const withGpsBody = await withGpsRes.json();
  assert.equal("gps_location" in withGpsBody.report, false);
  assert.equal(withGpsBody.report.gps_location_shared, true);

  const reportId = withGpsBody.report.report_id;
  const stored = reports.get(reportId);
  assert.ok(stored?.gps_location);
  assert.equal(stored?.gps_location.latitude, 9.019194);
  assert.equal(stored?.gps_location.longitude, 38.752464);

  // Audit logs must not expose raw coordinates
  assert.equal(auditLogs.length, 1);
  assert.equal(JSON.stringify(auditLogs[0]).includes("9.019194"), false);

  // Survivor GET detail still omits raw GPS coordinates
  const survivorDetailRes = await fetch(`${baseUrl}/api/reports/my/${reportId}`, {
    headers: { Authorization: `Bearer ${survivorToken}` },
  });
  assert.equal(survivorDetailRes.status, 200);
  const survivorDetailBody = await survivorDetailRes.json();
  assert.equal("gps_location" in survivorDetailBody.report, false);
  assert.equal(survivorDetailBody.report.gps_location_shared, true);

  // Assign report to reviewerId and verify authorization
  stored!.assigned_reviewer_id = reviewerId;

  const unassignedReviewerRes = await fetch(
    `${baseUrl}/api/reviewer/reports/${reportId}`,
    {
      headers: { Authorization: `Bearer ${otherReviewerToken}` },
    },
  );
  assert.equal(unassignedReviewerRes.status, 403);

  const survivorToReviewerEndpoint = await fetch(
    `${baseUrl}/api/reviewer/reports/${reportId}`,
    {
      headers: { Authorization: `Bearer ${survivorToken}` },
    },
  );
  assert.equal(survivorToReviewerEndpoint.status, 403);

  const assignedReviewerRes = await fetch(
    `${baseUrl}/api/reviewer/reports/${reportId}`,
    {
      headers: { Authorization: `Bearer ${reviewerToken}` },
    },
  );
  assert.equal(assignedReviewerRes.status, 200);
  const assignedBody = await assignedReviewerRes.json();
  assert.equal(assignedBody.report.gps_location.latitude, 9.019194);
  assert.equal(assignedBody.report.gps_location.longitude, 38.752464);
  assert.equal(assignedBody.report.gps_location.accuracy, 22);

  // Urgent report WITHOUT GPS (manual location only) succeeds cleanly
  const manualOnlyRes = await fetch(`${baseUrl}/api/reports/submit`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${survivorToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      type: "urgent",
      method: "urgent_form",
      short_message: "Need help without GPS",
      location_text: "Piassa bus station",
    }),
  });
  assert.equal(manualOnlyRes.status, 201);
  const manualBody = await manualOnlyRes.json();
  assert.equal(manualBody.report.gps_location_shared, false);
  assert.equal(manualBody.report.content.location_text, "Piassa bus station");
});
