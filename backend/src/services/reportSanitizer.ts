import { sanitizeMessageForClient } from "./audioStorageService";
import { sanitizeAttachmentForClient } from "./evidenceStorageService";
import type { ReporterRole, ReportStatus } from "../models/Report";

export const VALID_REPORTER_ROLES: readonly ReporterRole[] = [
  "survivor",
  "witness",
  "on_behalf",
  "other",
] as const;

export const VALID_REPORT_STATUSES: readonly ReportStatus[] = [
  "Submitted",
  "Received",
  "Under Review",
  "Additional Information Requested",
  "Referred",
  "Closed",
] as const;

export function sanitizeText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/\0/g, "").trim().slice(0, maxLength);
}

export function sanitizeReportForSurvivor(rawReport: any) {
  if (!rawReport) return null;
  const obj =
    typeof rawReport.toObject === "function"
      ? rawReport.toObject()
      : { ...rawReport };

  // Internal reviewer actions and raw responder GPS coordinates are strictly
  // hidden from non-responder responses.
  const hasGpsLocation = Boolean(obj.gps_location);
  delete obj.gps_location;
  obj.gps_location_shared = hasGpsLocation;
  delete obj.internal_actions;
  delete obj.__v;

  if (Array.isArray(obj.attachments)) {
    obj.attachments = obj.attachments.map(sanitizeAttachmentForClient);
  }

  return obj;
}

export function sanitizeReportForReviewer(rawReport: any) {
  if (!rawReport) return null;
  const obj =
    typeof rawReport.toObject === "function"
      ? rawReport.toObject()
      : { ...rawReport };

  delete obj.__v;
  if (Array.isArray(obj.attachments)) {
    obj.attachments = obj.attachments.map(sanitizeAttachmentForClient);
  }

  return obj;
}

export function sanitizeDraftForSurvivor(rawDraft: any) {
  if (!rawDraft) return null;
  const obj =
    typeof rawDraft.toObject === "function"
      ? rawDraft.toObject()
      : { ...rawDraft };

  delete obj.__v;

  if (Array.isArray(obj.attachments)) {
    obj.attachments = obj.attachments.map(sanitizeAttachmentForClient);
  }
  if (Array.isArray(obj.chat_messages)) {
    obj.chat_messages = obj.chat_messages.map(sanitizeMessageForClient);
  }

  return obj;
}

export function sanitizeReportConversationForClient(rawConvo: any) {
  if (!rawConvo) return null;
  const obj =
    typeof rawConvo.toObject === "function"
      ? rawConvo.toObject()
      : { ...rawConvo };

  delete obj.__v;
  if (Array.isArray(obj.messages)) {
    obj.messages = obj.messages.map(sanitizeMessageForClient);
  }

  return obj;
}
