import dotenv from "dotenv";
import bcrypt from "bcrypt";
import connectDB from "../../config/db";
import { Admin } from "../../models/Admin";
import { MemberRole } from "../../models/MemberRole";
import { JusticeEntry } from "../../models/JusticeEntry";

dotenv.config();

/**
 * Seeds one demo admin, one demo creator, and one demo user for Member 4 testing.
 * All accounts are synthetic demo data.
 */
export async function seedMember4Users(): Promise<void> {
  const adminId = process.env.SEED_ADMIN_ID || "demo-admin-001";
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || "DemoAdmin#2026";

  const existingAdmin = await Admin.findOne({ admin_id: adminId });
  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash(adminPassword, 10);
    await Admin.create({
      admin_id: adminId,
      password_hash: passwordHash,
      token_version: 0,
    });
  }

  const demoRoles = [
    { userId: adminId, role: "admin" as const },
    { userId: "demo-creator-001", role: "creator" as const },
    { userId: "demo-user-001", role: "user" as const },
  ];

  for (const entry of demoRoles) {
    await MemberRole.findOneAndUpdate(
      { userId: entry.userId },
      { $setOnInsert: { userId: entry.userId, role: entry.role, updatedBy: "seed" } },
      { upsert: true, new: true },
    );
  }
}

/**
 * Seeds fictional justice & accountability entries labelled as Demo data.
 */
export async function seedJusticeEntries(): Promise<void> {
  const existingCount = await JusticeEntry.countDocuments();
  if (existingCount > 0) return;

  await JusticeEntry.insertMany([
    {
      title: "Demo data: Verdant Municipal Supply Tender Review",
      summary:
        "Fictional procurement audit concerning irregular bid scoring in a regional water-pipe contract.",
      decision:
        "The Administrative Oversight Panel annulled the irregular award and ordered open re-tendering.",
      sanction: "2-year procurement debarment for Apex Demo Supplies Ltd.",
      category: "procurement",
      decisionDate: new Date("2026-08-14"),
      officialSourceUrl: "https://example.org/demo-official-gazette/case-001",
      verified: true,
      published: true,
      isDemo: true,
      verifiedBy: "demo-admin-001",
      verifiedAt: new Date("2026-08-15"),
      publishedBy: "demo-admin-001",
      publishedAt: new Date("2026-08-16"),
    },
    {
      title: "Demo data: North Valley Clinic Fee Overcharge Ruling",
      summary:
        "Fictional administrative inquiry into unauthorized surcharges collected at a district permit desk.",
      decision:
        "The Civic Ethics Board ordered full restitution to affected applicants and updated fee signage.",
      sanction: "Administrative suspension and mandatory ethics retraining.",
      category: "administrative",
      decisionDate: new Date("2026-09-02"),
      officialSourceUrl: "https://example.org/demo-official-gazette/case-002",
      verified: true,
      published: true,
      isDemo: true,
      verifiedBy: "demo-admin-001",
      verifiedAt: new Date("2026-09-03"),
      publishedBy: "demo-admin-001",
      publishedAt: new Date("2026-09-04"),
    },
    {
      title: "Demo data: Harbor Authority Road Maintenance Audit",
      summary:
        "Fictional draft entry awaiting verification regarding uncompleted paving milestones.",
      decision: "Draft audit recommendation pending final sign-off.",
      sanction: "Proposed contract penalty of 15%.",
      category: "public_funds",
      decisionDate: new Date("2026-10-10"),
      officialSourceUrl: "https://example.org/demo-official-gazette/case-003",
      verified: false,
      published: false,
      isDemo: true,
    },
  ]);
}

if (require.main === module) {
  connectDB()
    .then(async () => {
      await seedMember4Users();
      await seedJusticeEntries();
      console.log("Seeded demo admin, creator, user, and justice entries.");
      process.exit(0);
    })
    .catch((err) => {
      console.error("Seed failed:", err instanceof Error ? err.message : "error");
      process.exit(1);
    });
}
