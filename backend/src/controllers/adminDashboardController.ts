import { Request, Response } from "express";

import { Advertisement } from "../models/Advertisement";
import Advisor from "../models/Advisor";
import Conversation from "../models/Conversation";
import { Organization } from "../models/Organization";
import { Payment } from "../models/Payment";
import RagChunk from "../models/RagChunk";
import RagDocument from "../models/RagDocument";
import { Report } from "../models/Report";
import { Reviewer } from "../models/Reviewer";
import { Session } from "../models/Session";
import { Subscription } from "../models/Subscription";

export const getAdminDashboard = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const [
      totalAdvisors,
      activeAdvisors,
      inactiveAdvisors,
      totalSessions,
      sessionsWithPasswords,
      totalConversations,
      conversationsWithMessages,
      conversationsWithRecommendations,
      advisorTypeDistribution,
      sessionLanguageDistribution,
      totalRagDocuments,
      activeApprovedRagDocuments,
      failedRagDocuments,
      totalRagChunks,
    ] = await Promise.all([
      Advisor.countDocuments(),

      Advisor.countDocuments({
        active: true,
      }),

      Advisor.countDocuments({
        active: false,
      }),

      Session.countDocuments(),

      Session.countDocuments({
        password_hash: {
          $ne: null,
        },
      }),

      Conversation.countDocuments(),

      Conversation.countDocuments({
        "messages.0": {
          $exists: true,
        },
      }),

      Conversation.countDocuments({
        recommendation: {
          $ne: null,
        },
      }),

      Advisor.aggregate([
        {
          $group: {
            _id: "$type",
            count: {
              $sum: 1,
            },
          },
        },
        {
          $project: {
            _id: 0,
            type: "$_id",
            count: 1,
          },
        },
        {
          $sort: {
            count: -1,
          },
        },
      ]),

      Session.aggregate([
        {
          $group: {
            _id: "$language",
            count: {
              $sum: 1,
            },
          },
        },
        {
          $project: {
            _id: 0,
            language: "$_id",
            count: 1,
          },
        },
        {
          $sort: {
            count: -1,
          },
        },
      ]),

      RagDocument.countDocuments(),
      RagDocument.countDocuments({
        status: "ready",
        active: true,
        approved: true,
      }),
      RagDocument.countDocuments({ status: "failed" }),
      RagChunk.countDocuments(),
    ]);

    const messageStats = await Conversation.aggregate([
      {
        $project: {
          messageCount: {
            $size: "$messages",
          },
        },
      },
      {
        $group: {
          _id: null,
          totalMessages: {
            $sum: "$messageCount",
          },
        },
      },
    ]);

    const [
      totalReports,
      urgentReports,
      openReports,
      closedReports,
      totalReviewers,
      activeReviewers,
      totalOrgs,
      pendingOrgs,
      approvedOrgs,
      activeOrgSubscriptions,
      totalAds,
      activeAds,
      pendingAds,
      adStatsAgg,
      approvedPayments,
      confirmedAdRevenueDocs,
    ] = await Promise.all([
      Report.countDocuments(),
      Report.countDocuments({ urgent: true }),
      Report.countDocuments({ status: { $ne: "Closed" } }),
      Report.countDocuments({ status: "Closed" }),
      Reviewer.countDocuments(),
      Reviewer.countDocuments({ active: true }),
      Organization.countDocuments(),
      Organization.countDocuments({ approval_status: "pending_approval" }),
      Organization.countDocuments({ approval_status: "approved" }),
      Subscription.countDocuments({ status: "active" }),
      Advertisement.countDocuments(),
      Advertisement.countDocuments({ status: "active" }),
      Advertisement.countDocuments({ status: "pending_approval" }),
      Advertisement.aggregate([
        {
          $group: {
            _id: null,
            impressions: { $sum: "$impressions" },
            clicks: { $sum: "$clicks" },
          },
        },
      ]),
      Payment.find({ status: "approved" }).select("amount provider").lean(),
      Advertisement.find({ payment_status: { $in: ["confirmed", "demo_confirmed"] } })
        .select("agreed_payment payment_status is_demo_payment")
        .lean(),
    ]);

    const adImpressions = adStatsAgg[0]?.impressions ?? 0;
    const adClicks = adStatsAgg[0]?.clicks ?? 0;
    const confirmedOrgRevenue = approvedPayments
      .filter((p) => p.provider !== "gateway_stub")
      .reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const demoOrgRevenue = approvedPayments
      .filter((p) => p.provider === "gateway_stub")
      .reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const confirmedAdRevenue = confirmedAdRevenueDocs
      .filter((a) => a.payment_status === "confirmed" && !a.is_demo_payment)
      .reduce((s, a) => s + (Number(a.agreed_payment) || 0), 0);
    const demoAdRevenue = confirmedAdRevenueDocs
      .filter((a) => a.payment_status === "demo_confirmed" || a.is_demo_payment)
      .reduce((s, a) => s + (Number(a.agreed_payment) || 0), 0);

    const totalMessages =
      messageStats.length > 0 ? messageStats[0].totalMessages : 0;

    res.status(200).json({
      statistics: {
        advisors: {
          total: totalAdvisors,
          active: activeAdvisors,
          inactive: inactiveAdvisors,
        },
        sessions: {
          total: totalSessions,
          withPassword: sessionsWithPasswords,
          withoutPassword: totalSessions - sessionsWithPasswords,
        },
        conversations: {
          total: totalConversations,
          withMessages: conversationsWithMessages,
          withoutMessages: totalConversations - conversationsWithMessages,
          withRecommendations: conversationsWithRecommendations,
          withoutRecommendations:
            totalConversations - conversationsWithRecommendations,
          totalMessages,
        },
        reports: {
          total: totalReports,
          urgent: urgentReports,
          open: openReports,
          closed: closedReports,
        },
        reviewers: {
          total: totalReviewers,
          active: activeReviewers,
        },
        rag: {
          totalDocuments: totalRagDocuments,
          retrievableDocuments: activeApprovedRagDocuments,
          failedDocuments: failedRagDocuments,
          totalChunks: totalRagChunks,
        },
        organizations: {
          total: totalOrgs,
          pendingApproval: pendingOrgs,
          approved: approvedOrgs,
          activeSubscriptions: activeOrgSubscriptions,
        },
        advertisements: {
          total: totalAds,
          active: activeAds,
          pendingApproval: pendingAds,
          impressions: adImpressions,
          clicks: adClicks,
        },
        revenue: {
          confirmedTotal: confirmedOrgRevenue + confirmedAdRevenue,
          demoTotal: demoOrgRevenue + demoAdRevenue,
        },
      },
      advisorTypeDistribution,
      sessionLanguageDistribution,
    });
  } catch (error) {
    console.error("Get admin dashboard error:", error);

    res.status(500).json({
      message: "Failed to retrieve dashboard statistics.",
    });
  }
};
