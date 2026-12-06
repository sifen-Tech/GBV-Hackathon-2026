import { Router } from "express";
import * as advisorController from "../controllers/advisorController";
import {
  createAdvisor,
  loginAdvisor,
  changeAdvisorPassword,
  logoutAdvisor,
  forgotAdvisorPassword,
  verifyAdvisorResetOtp,
  resetAdvisorPassword,
  getAllAdvisors,
  toggleAdvisorActive,
  deleteAdvisor,
  getAdvisorById,
  updateAdvisor,
  getAvailableAdvisors,
} from "../controllers/advisorController";
import { adminAuthMiddleware } from "../middleware/adminAuthMiddleware";
import { advisorAuthMiddleware } from "../middleware/advisorAuthMiddleware";
import {
  getAdvisorAdminConversation,
  getAdvisorAdminConversations,
} from "../controllers/adminAdvisorConversationController";
import {
  authorizeAdvisorConversation,
  userConversationAuth,
} from "../middleware/conversationAuthMiddleware";
import { createAuthRateLimiter } from "../middleware/rateLimitMiddleware";

const router = Router();

const advisorLoginRateLimiter = createAuthRateLimiter({
  namespace: "login",
  windowMs: 15 * 60 * 1000,
  maxAttempts: 5,
  lockoutMs: 15 * 60 * 1000,
  getIdentifier: (req) => req.body?.advisor_id ?? null,
});

const advisorOtpRateLimiter = createAuthRateLimiter({
  namespace: "recovery-professional",
  windowMs: 15 * 60 * 1000,
  maxAttempts: 5,
  lockoutMs: 15 * 60 * 1000,
  getIdentifier: (req) => req.body?.email ?? null,
});

router.get(
  "/admin-conversations",
  advisorAuthMiddleware,
  getAdvisorAdminConversations,
);
router.get(
  "/admin-conversations/:conversation_id",
  advisorAuthMiddleware,
  getAdvisorAdminConversation,
);
router.post("/request", userConversationAuth, advisorController.requestAdvisor);
router.get("/conversations", userConversationAuth, advisorController.getConversations);
router.get(
  "/conversation/:id",
  advisorAuthMiddleware,
  authorizeAdvisorConversation,
  advisorController.getConversation,
);
router.post(
  "/conversation/:id/message",
  advisorAuthMiddleware,
  authorizeAdvisorConversation,
  advisorController.postMessage,
);
router.patch(
  "/conversation/:id/message/:index",
  advisorAuthMiddleware,
  authorizeAdvisorConversation,
  advisorController.patchMessage,
);
router.post(
  "/conversation/:id/clear",
  advisorAuthMiddleware,
  authorizeAdvisorConversation,
  advisorController.postClear,
);
router.delete(
  "/conversation/:id",
  advisorAuthMiddleware,
  authorizeAdvisorConversation,
  advisorController.deleteConversation,
);
router.post(
  "/conversation/:id/suggest",
  advisorAuthMiddleware,
  authorizeAdvisorConversation,
  advisorController.postSuggest,
);
router.post("/", adminAuthMiddleware, createAdvisor);
router.post("/login", advisorLoginRateLimiter, loginAdvisor);
router.post("/change-password", advisorAuthMiddleware, changeAdvisorPassword);
router.post("/logout", advisorAuthMiddleware, logoutAdvisor);
router.post("/forgot-password", advisorOtpRateLimiter, forgotAdvisorPassword);
router.post("/verify-reset-otp", advisorOtpRateLimiter, verifyAdvisorResetOtp);
router.post("/reset-password", advisorOtpRateLimiter, resetAdvisorPassword);

router.get("/available", getAvailableAdvisors);

router.get("/", adminAuthMiddleware, getAllAdvisors);
router.patch("/:advisor_id/active", adminAuthMiddleware, toggleAdvisorActive);
router.delete("/:advisor_id", adminAuthMiddleware, deleteAdvisor);
router.get("/:advisor_id", adminAuthMiddleware, getAdvisorById);
router.patch("/:advisor_id", adminAuthMiddleware, updateAdvisor);

export default router;
