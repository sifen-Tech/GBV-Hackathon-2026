import { AuditLog } from "../../models/AuditLog";
import { AuditAction } from "./constants";

export interface WriteAuditInput {
  actorId: string;
  action: AuditAction;
  targetType: string;
  targetId: string;
}

/**
 * Records an administrative or moderation action without storing sensitive report text.
 */
export async function writeAudit({
  actorId,
  action,
  targetType,
  targetId,
}: WriteAuditInput): Promise<void> {
  await AuditLog.create({
    actorId: String(actorId).slice(0, 120),
    action,
    targetType: String(targetType).slice(0, 60),
    targetId: String(targetId).slice(0, 120),
  });
}
