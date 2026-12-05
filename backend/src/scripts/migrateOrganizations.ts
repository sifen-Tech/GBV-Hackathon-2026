import "dotenv/config";
import connectDB from "../config/db";
import { ensureDefaultPlansSeeded } from "../services/org/planService";
import { Organization } from "../models/Organization";
import { Plan } from "../models/Plan";
import { Subscription } from "../models/Subscription";
import { Payment } from "../models/Payment";
import { OrganizationInvite } from "../models/OrganizationInvite";
import { OrgContentEvent } from "../models/OrgContentEvent";
import { OrgAggregate } from "../models/OrgAggregate";
import { Session } from "../models/Session";
import { runOrgAggregateBatchJob } from "../jobs/orgAggregateJob";

/**
 * Migration / Setup script for Organization Registration & Subscription:
 * - Syncs Mongoose indexes for new organization, plan, subscription, payment, invite, event, and aggregate collections.
 * - Seeds Basic, Standard, and Premium plans (only if Plan collection is empty).
 * - Optionally triggers an initial OrgAggregate batch run.
 *
 * Usage:
 *   npx ts-node -r dotenv/config src/scripts/migrateOrganizations.ts
 * Rollback:
 *   npx ts-node -r dotenv/config src/scripts/migrateOrganizations.ts --rollback
 */
async function main() {
  const isRollback = process.argv.includes("--rollback");
  await connectDB();

  if (isRollback) {
    await Promise.all([
      Session.updateMany(
        { org_membership: { $exists: true } },
        { $unset: { org_membership: "" } },
      ),
      Organization.collection.drop().catch(() => {}),
      Plan.collection.drop().catch(() => {}),
      Subscription.collection.drop().catch(() => {}),
      Payment.collection.drop().catch(() => {}),
      OrganizationInvite.collection.drop().catch(() => {}),
      OrgContentEvent.collection.drop().catch(() => {}),
      OrgAggregate.collection.drop().catch(() => {}),
    ]);
    console.log("Rolled back organization registration & subscription collections and Session.org_membership.");
    process.exit(0);
  }

  await Promise.all([
    Organization.syncIndexes(),
    Plan.syncIndexes(),
    Subscription.syncIndexes(),
    Payment.syncIndexes(),
    OrganizationInvite.syncIndexes(),
    OrgContentEvent.syncIndexes(),
    OrgAggregate.syncIndexes(),
  ]);

  await ensureDefaultPlansSeeded();
  const jobResult = await runOrgAggregateBatchJob({ actorId: "migration" });
  console.log("Organization migration complete:", jobResult);
  process.exit(0);
}

main().catch((err) => {
  console.error("Organization migration failed:", err);
  process.exit(1);
});
