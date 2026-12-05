import { Router } from "express";

import {
  createAdmin,
  createAdminAccount,
  loginAdmin,
  logoutAdmin,
} from "../controllers/adminController";
import {
  createReviewer,
  deleteReviewer,
  getAllReviewers,
  toggleReviewerActive,
  updateReviewer,
} from "../controllers/reviewerController";
import {
  adminGetEmergencyContacts,
  adminUpdateEmergencyContact,
} from "../controllers/reportController";
import {
  adminApproveOrganization,
  adminApprovePayment,
  adminCreatePlan,
  adminGetPaymentProofSignedUrl,
  adminListOrgInvoices,
  adminListOrgPayments,
  adminListOrganizations,
  adminListPlans,
  adminReactivateOrganization,
  adminRejectOrganization,
  adminRejectPayment,
  adminRequestOrganizationInfo,
  adminRunOrgAggregateJob,
  adminStreamPaymentProof,
  adminSuspendOrganization,
  adminUpdatePlan,
} from "../controllers/adminOrgController";

import {
  adminAuthMiddleware,
  AdminRequest,
} from "../middleware/adminAuthMiddleware";
import { createAuthRateLimiter } from "../middleware/rateLimitMiddleware";

const router = Router();

const adminLoginRateLimiter = createAuthRateLimiter({
  namespace: "login",
  windowMs: 15 * 60 * 1000,
  maxAttempts: 5,
  lockoutMs: 15 * 60 * 1000,
  getIdentifier: (req) => req.body?.admin_id ?? null,
});

router.post("/setup", createAdmin);

router.post("/login", adminLoginRateLimiter, loginAdmin);
router.post("/logout", adminAuthMiddleware, logoutAdmin);

// Admin-managed professional accounts
router.post("/accounts", adminAuthMiddleware, createAdminAccount);
router.post("/reviewers", adminAuthMiddleware, createReviewer);
router.get("/reviewers", adminAuthMiddleware, getAllReviewers);
router.patch("/reviewers/:reviewer_id/active", adminAuthMiddleware, toggleReviewerActive);
router.patch("/reviewers/:reviewer_id", adminAuthMiddleware, updateReviewer);
router.delete("/reviewers/:reviewer_id", adminAuthMiddleware, deleteReviewer);
router.get("/emergency-contacts", adminAuthMiddleware, adminGetEmergencyContacts);
router.put("/emergency-contacts/:contact_id", adminAuthMiddleware, adminUpdateEmergencyContact);

// Admin organization, plan & payment management (never exposes employee data)
router.get("/organizations", adminAuthMiddleware, adminListOrganizations);
router.post("/organizations/:orgId/approve", adminAuthMiddleware, adminApproveOrganization);
router.post("/organizations/:orgId/reject", adminAuthMiddleware, adminRejectOrganization);
router.post("/organizations/:orgId/request-info", adminAuthMiddleware, adminRequestOrganizationInfo);
router.post("/organizations/:orgId/suspend", adminAuthMiddleware, adminSuspendOrganization);
router.post("/organizations/:orgId/reactivate", adminAuthMiddleware, adminReactivateOrganization);
router.post("/organizations/run-aggregate-job", adminAuthMiddleware, adminRunOrgAggregateJob);
router.get("/organizations/plans", adminAuthMiddleware, adminListPlans);
router.post("/organizations/plans", adminAuthMiddleware, adminCreatePlan);
router.put("/organizations/plans/:code", adminAuthMiddleware, adminUpdatePlan);
router.get("/organizations/payments", adminAuthMiddleware, adminListOrgPayments);
router.get("/organizations/invoices", adminAuthMiddleware, adminListOrgInvoices);
router.get("/organizations/payments/proof/stream", adminStreamPaymentProof);
router.get("/organizations/payments/:paymentId/proof-url", adminAuthMiddleware, adminGetPaymentProofSignedUrl);
router.post("/organizations/payments/:paymentId/approve", adminAuthMiddleware, adminApprovePayment);
router.post("/organizations/payments/:paymentId/reject", adminAuthMiddleware, adminRejectPayment);

router.get("/test", adminAuthMiddleware, (req: AdminRequest, res) => {
  res.status(200).json({
    message: "Admin authentication successful.",
    admin: {
      admin_id: req.admin?.admin_id,
      role: req.admin?.role,
    },
  });
});

export default router;
