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
  adminGetEmergencyAssistanceRequests,
  adminGetEmergencyContacts,
  adminUpdateEmergencyAssistanceRequest,
  adminUpdateEmergencyContact,
} from "../controllers/reportController";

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
router.get("/emergency-requests", adminAuthMiddleware, adminGetEmergencyAssistanceRequests);
router.patch("/emergency-requests/:request_id", adminAuthMiddleware, adminUpdateEmergencyAssistanceRequest);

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
