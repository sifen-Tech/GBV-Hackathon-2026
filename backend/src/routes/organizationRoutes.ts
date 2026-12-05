import { Router } from "express";
import {
  createEmailInvitations,
  createEmployeeIdInvitations,
  createInviteLink,
  exportMyOrganizationStatisticsCsv,
  getMyInvitationSummary,
  getMyOrganizationOverview,
  getMyOrganizationStatistics,
  handlePaymentWebhook,
  listMyOrganizationPayments,
  listPublicPlans,
  registerOrganization,
  resendOrganizationVerification,
  resendPendingEmailInvitations,
  resendSingleInvitation,
  resetAllOrganizationAccess,
  revokeAllUnredeemedInvitations,
  revokeSingleInvitation,
  selectMyOrganizationPlan,
  submitOrganizationPayment,
  updateMyOrganizationSettings,
  verifyOrganizationEmail,
} from "../controllers/organizationController";
import { orgAuthMiddleware } from "../middleware/orgAuthMiddleware";
import { uploadPaymentProofSingle } from "../middleware/paymentProofUploadMiddleware";
import { createAuthRateLimiter } from "../middleware/rateLimitMiddleware";

const router = Router();

const orgRegisterLimiter = createAuthRateLimiter({
  namespace: "org-register",
  windowMs: 15 * 60 * 1000,
  maxAttempts: 5,
  lockoutMs: 15 * 60 * 1000,
  getIdentifier: (req) => req.body?.contact_email ?? null,
});

const orgEmailVerifyLimiter = createAuthRateLimiter({
  namespace: "org-verify-email",
  windowMs: 15 * 60 * 1000,
  maxAttempts: 5,
  lockoutMs: 15 * 60 * 1000,
  getIdentifier: (req) => (req as { auth?: { id?: string } }).auth?.id ?? null,
});

// Public
router.get("/plans", listPublicPlans);
router.post("/register", orgRegisterLimiter, registerOrganization);
router.post("/payment-webhook/:provider", handlePaymentWebhook);

// Authenticated Organization routes (strictly scoped to req.auth.id)
router.post(
  "/verify-email",
  orgAuthMiddleware,
  orgEmailVerifyLimiter,
  verifyOrganizationEmail,
);
router.post(
  "/resend-verification",
  orgAuthMiddleware,
  orgEmailVerifyLimiter,
  resendOrganizationVerification,
);

router.get("/me/overview", orgAuthMiddleware, getMyOrganizationOverview);
router.patch("/me/settings", orgAuthMiddleware, updateMyOrganizationSettings);
router.post("/me/plan", orgAuthMiddleware, selectMyOrganizationPlan);

router.get("/me/payments", orgAuthMiddleware, listMyOrganizationPayments);
router.post(
  "/me/payments",
  orgAuthMiddleware,
  uploadPaymentProofSingle,
  submitOrganizationPayment,
);

router.get("/me/invitations/summary", orgAuthMiddleware, getMyInvitationSummary);
router.post("/me/invitations/email", orgAuthMiddleware, createEmailInvitations);
router.post(
  "/me/invitations/employee-ids",
  orgAuthMiddleware,
  createEmployeeIdInvitations,
);
router.post("/me/invitations/link", orgAuthMiddleware, createInviteLink);
router.post(
  "/me/invitations/resend",
  orgAuthMiddleware,
  resendPendingEmailInvitations,
);
router.post(
  "/me/invitations/revoke-all",
  orgAuthMiddleware,
  revokeAllUnredeemedInvitations,
);
router.post(
  "/me/invitations/:inviteRef/resend",
  orgAuthMiddleware,
  resendSingleInvitation,
);
router.post(
  "/me/invitations/:inviteRef/revoke",
  orgAuthMiddleware,
  revokeSingleInvitation,
);
router.post("/me/reset-access", orgAuthMiddleware, resetAllOrganizationAccess);

router.get("/me/statistics", orgAuthMiddleware, getMyOrganizationStatistics);
router.get(
  "/me/statistics/export.csv",
  orgAuthMiddleware,
  exportMyOrganizationStatisticsCsv,
);

export default router;
