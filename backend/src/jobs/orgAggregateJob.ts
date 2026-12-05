import { Organization } from "../models/Organization";
import { Subscription } from "../models/Subscription";
import { OrganizationInvite } from "../models/OrganizationInvite";
import { OrgContentEvent } from "../models/OrgContentEvent";
import {
  OrgAggregate,
  type ISuppressedMetric,
  type ITopicViewAggregate,
} from "../models/OrgAggregate";
import { Session } from "../models/Session";
import { decryptString } from "../services/crypto/encryptionService";
import { writeAudit } from "../modules/civic/audit";
import {
  getCoarsePeriodLabel,
  getOrgMinGroupSize,
  getOrgStatsRefreshCadence,
  type StatsRefreshCadence,
} from "../config/orgMetricsConfig";
import { expireStaleInvites } from "../services/org/inviteService";

/**
 * Rounds a count >= minGroupSize to the nearest multiple of 5 so exact
 * single-account changes are blurred while preserving group trends.
 */
export function roundAggregateCount(value: number): number {
  if (value <= 0) return 0;
  return Math.round(value / 5) * 5;
}

export function formatSuppressedMetric(
  rawCount: number,
  minGroupSize: number,
  forceSuppress = false,
): ISuppressedMetric {
  if (forceSuppress || rawCount < minGroupSize) {
    return {
      value: null,
      suppressed: true,
      display: `fewer than ${minGroupSize}`,
    };
  }
  const rounded = roundAggregateCount(rawCount);
  return {
    value: rounded,
    suppressed: false,
    display: String(rounded),
  };
}

/**
 * Applies small-number suppression and complementary suppression across topic
 * breakdowns so subtracting visible rows from a total cannot reveal a small bucket.
 */
export function applyTopicSuppression(
  topicCounts: Array<{ topic: string; rawCount: number }>,
  minGroupSize: number,
  suppressAll: boolean,
): ITopicViewAggregate[] {
  if (suppressAll) {
    return topicCounts.map((item) => ({
      topic: item.topic,
      views: {
        value: null,
        suppressed: true,
        display: `fewer than ${minGroupSize}`,
      },
    }));
  }

  const flagged = topicCounts.map((item) => ({
    topic: item.topic,
    rawCount: item.rawCount,
    suppressed: item.rawCount > 0 && item.rawCount < minGroupSize,
  }));

  const suppressedNonZero = flagged.filter((f) => f.suppressed);
  const visibleNonZero = flagged
    .filter((f) => !f.suppressed && f.rawCount > 0)
    .sort((a, b) => a.rawCount - b.rawCount);

  // Complementary suppression: if exactly 1 non-zero bucket was suppressed,
  // also suppress the next smallest non-zero bucket.
  if (suppressedNonZero.length === 1 && visibleNonZero.length >= 1) {
    visibleNonZero[0].suppressed = true;
  }

  return flagged.map((item) => ({
    topic: item.topic,
    views:
      item.rawCount === 0
        ? { value: 0, suppressed: false, display: "0" }
        : formatSuppressedMetric(item.rawCount, minGroupSize, item.suppressed),
  }));
}

export interface BatchJobResult {
  cadence: StatsRefreshCadence;
  period_label: string;
  organizations_processed: number;
  expired_invites_cleaned: number;
}

/**
 * Builds OrgAggregate snapshots in batches.
 * This is the ONLY component allowed to read Session.org_membership in bulk
 * (strictly counting per-org active totals in memory, never retaining safelink_id).
 */
export async function runOrgAggregateBatchJob(params?: {
  cadence?: StatsRefreshCadence;
  periodLabel?: string;
  actorId?: string;
}): Promise<BatchJobResult> {
  const cadence = params?.cadence ?? getOrgStatsRefreshCadence();
  const periodLabel =
    params?.periodLabel ?? getCoarsePeriodLabel(new Date(), cadence);
  const minGroupSize = getOrgMinGroupSize();
  const now = new Date();

  const expiredCleaned = await expireStaleInvites();

  // Also transition expired active subscriptions to "expired"
  await Subscription.updateMany(
    {
      status: "active",
      current_period_end: { $lte: now },
    },
    { $set: { status: "expired" } },
  );

  const [orgs, subs, sessionsWithOrg] = await Promise.all([
    Organization.find().select("org_id active").lean(),
    Subscription.find().lean(),
    Session.find({ org_membership: { $ne: null } })
      .select("safelink_id org_membership")
      .lean(),
  ]);

  const subMap = new Map<string, (typeof subs)[number]>();
  for (const sub of subs) {
    subMap.set(sub.org_id, sub);
  }

  // Count active memberships per org_id in memory; never persist or emit any safelink_id
  const activeMembershipCountByOrg = new Map<string, number>();
  for (const session of sessionsWithOrg) {
    const m = session.org_membership;
    if (!m?.org_ref_enc) continue;
    try {
      const orgId = decryptString(m.org_ref_enc, {
        aad: session.safelink_id,
        allowLegacyPlaintext: false,
      });
      const sub = subMap.get(orgId);
      if (
        sub &&
        m.access_epoch === sub.access_epoch &&
        new Date(m.period_end).getTime() > now.getTime()
      ) {
        activeMembershipCountByOrg.set(
          orgId,
          (activeMembershipCountByOrg.get(orgId) ?? 0) + 1,
        );
      }
    } catch {
      // Ignore undecryptable legacy records
    }
  }

  let processed = 0;
  for (const org of orgs) {
    const sub = subMap.get(org.org_id);
    const activeMembers = activeMembershipCountByOrg.get(org.org_id) ?? 0;
    const suppressAll = activeMembers < minGroupSize;

    const [invitationsSentRaw, contentEvents] = await Promise.all([
      OrganizationInvite.countDocuments({ org_id: org.org_id }),
      OrgContentEvent.find({
        org_id: org.org_id,
        coarse_period: periodLabel,
      }).lean(),
    ]);

    const topicTotals = new Map<string, number>();
    let awarenessViewsTotal = 0;
    let trainingViews = 0;
    let trainingCompletes = 0;

    for (const evt of contentEvents) {
      if (evt.event_type === "awareness_view") {
        awarenessViewsTotal += 1;
        const topic = evt.topic || "general";
        topicTotals.set(topic, (topicTotals.get(topic) ?? 0) + 1);
      } else if (evt.event_type === "training_view") {
        trainingViews += 1;
      } else if (evt.event_type === "training_complete") {
        trainingCompletes += 1;
      }
    }

    const topicInput = Array.from(topicTotals.entries()).map(
      ([topic, rawCount]) => ({ topic, rawCount }),
    );
    const awarenessByTopic = applyTopicSuppression(
      topicInput,
      minGroupSize,
      suppressAll,
    );

    const accountsActivatedMetric = formatSuppressedMetric(
      activeMembers,
      minGroupSize,
      suppressAll,
    );

    const invitationsSentMetric = formatSuppressedMetric(
      invitationsSentRaw,
      minGroupSize,
      suppressAll,
    );

    // Training content does not exist yet -> coming_soon placeholder unless training events exist
    const hasTrainingEvents = trainingViews >= minGroupSize && !suppressAll;
    const rawCompletionRate = hasTrainingEvents
      ? Math.min(100, Math.round(((trainingCompletes / trainingViews) * 100) / 5) * 5)
      : null;

    const trainingCompletionRate = {
      value: rawCompletionRate,
      suppressed: !hasTrainingEvents,
      display: hasTrainingEvents
        ? `${rawCompletionRate}%`
        : suppressAll
          ? `fewer than ${minGroupSize}`
          : "Coming soon",
      status: hasTrainingEvents
        ? ("available" as const)
        : ("coming_soon" as const),
    };

    let overallEngagement: {
      tier: "low" | "moderate" | "high" | "suppressed";
      score_rounded: number | null;
      suppressed: boolean;
      display: string;
    };

    if (suppressAll) {
      overallEngagement = {
        tier: "suppressed",
        score_rounded: null,
        suppressed: true,
        display: `fewer than ${minGroupSize}`,
      };
    } else {
      const ratio =
        (awarenessViewsTotal + trainingViews) / Math.max(activeMembers, 1);
      const roundedScore = Math.min(100, Math.round((ratio * 25) / 5) * 5);
      const tier =
        roundedScore >= 60 ? "high" : roundedScore >= 25 ? "moderate" : "low";
      overallEngagement = {
        tier,
        score_rounded: roundedScore,
        suppressed: false,
        display: `${tier} (${roundedScore}%)`,
      };
    }

    await OrgAggregate.findOneAndUpdate(
      {
        org_id: org.org_id,
        cadence,
        period_label: periodLabel,
      },
      {
        $set: {
          org_id: org.org_id,
          cadence,
          period_label: periodLabel,
          min_group_size: minGroupSize,
          suppressed_all: suppressAll,
          seats_purchased: sub?.seat_limit ?? 0,
          invitations_sent: invitationsSentMetric,
          accounts_activated: accountsActivatedMetric,
          awareness_views_by_topic: awarenessByTopic,
          training_completion_rate: trainingCompletionRate,
          overall_engagement: overallEngagement,
          batch_computed_period: getCoarsePeriodLabel(now, cadence),
        },
      },
      { upsert: true, new: true },
    );
    processed += 1;
  }

  await writeAudit({
    actorId: params?.actorId || "system",
    action: "org.aggregate_job_run",
    targetType: "org_aggregate",
    targetId: `${cadence}:${periodLabel}`,
  }).catch(() => {});

  return {
    cadence,
    period_label: periodLabel,
    organizations_processed: processed,
    expired_invites_cleaned: expiredCleaned,
  };
}

let schedulerTimer: ReturnType<typeof setInterval> | null = null;
let lastRunPeriodKey = "";

export function startOrgAggregateScheduler(): void {
  if (schedulerTimer) return;
  const checkIntervalMs = 12 * 60 * 60 * 1000; // Check twice daily; only computes when cadence period changes
  schedulerTimer = setInterval(() => {
    const cadence = getOrgStatsRefreshCadence();
    const periodKey = `${cadence}:${getCoarsePeriodLabel(new Date(), cadence)}`;
    if (periodKey !== lastRunPeriodKey) {
      lastRunPeriodKey = periodKey;
      void runOrgAggregateBatchJob({ cadence }).catch((err) => {
        console.error("Scheduled OrgAggregate batch job error:", err);
      });
    }
  }, checkIntervalMs);
  schedulerTimer.unref?.();
}

export function stopOrgAggregateScheduler(): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}
