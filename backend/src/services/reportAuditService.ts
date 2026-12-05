import {
  ReportAuditLog,
  type IReportAuditLog,
  type ReportAuditAction,
} from "../models/ReportAuditLog";

export async function recordReportAudit(params: {
  report_id: string;
  reference_number: string;
  actor_id: string;
  actor_role: "survivor" | "reviewer" | "system";
  action: ReportAuditAction;
  metadata?: IReportAuditLog["metadata"];
}): Promise<void> {
  await ReportAuditLog.create({
    report_id: params.report_id,
    reference_number: params.reference_number,
    actor_id: params.actor_id,
    actor_role: params.actor_role,
    action: params.action,
    metadata: params.metadata,
  });
}
