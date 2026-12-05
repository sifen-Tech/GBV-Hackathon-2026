import { Router } from "express";
import {
  changeAuthenticatedPassword,
  getConfidentialProfile,
  getCurrentAccount,
  registerAnonymous,
  registerConfidential,
  requestConfidentialReset,
  requestProfessionalReset,
  resetAnonymousWithRecoveryCode,
  resetConfidentialPassword,
  resetProfessionalPassword,
  sendConfidentialVerification,
  unifiedLogin,
  unifiedLogout,
  updateConfidentialProfile,
  verifyConfidentialContact,
  verifyConfidentialResetOtp,
  verifyProfessionalResetOtp,
} from "../controllers/authController";
import { authenticate, requireRole } from "../middleware/authMiddleware";
import { createAuthRateLimiter } from "../middleware/rateLimitMiddleware";

const router = Router();

const loginRateLimiter = createAuthRateLimiter({
  namespace: "login",
  windowMs: 15 * 60 * 1000,
  maxAttempts: 5,
  lockoutMs: 15 * 60 * 1000,
  getIdentifier: (req) =>
    req.body?.id ??
    req.body?.safelink_id ??
    req.body?.advisor_id ??
    req.body?.admin_id ??
    req.body?.reviewer_id ??
    req.body?.org_id ??
    null,
});

const anonymousRecoveryRateLimiter = createAuthRateLimiter({
  namespace: "recovery-anonymous",
  windowMs: 15 * 60 * 1000,
  maxAttempts: 5,
  lockoutMs: 15 * 60 * 1000,
  getIdentifier: (req) => req.body?.id ?? null,
});

const confidentialRecoveryRateLimiter = createAuthRateLimiter({
  namespace: "recovery-confidential",
  windowMs: 15 * 60 * 1000,
  maxAttempts: 5,
  lockoutMs: 15 * 60 * 1000,
  getIdentifier: (req) => req.body?.identifier ?? null,
});

const professionalRecoveryRateLimiter = createAuthRateLimiter({
  namespace: "recovery-professional",
  windowMs: 15 * 60 * 1000,
  maxAttempts: 5,
  lockoutMs: 15 * 60 * 1000,
  getIdentifier: (req) => req.body?.email ?? null,
});

const verificationRateLimiter = createAuthRateLimiter({
  namespace: "confidential-verify",
  windowMs: 15 * 60 * 1000,
  maxAttempts: 5,
  lockoutMs: 15 * 60 * 1000,
  getIdentifier: (req) => (req as { auth?: { id?: string } }).auth?.id ?? null,
});

const survivorOnly = [authenticate, requireRole("survivor")];

// Public registration
router.post("/register/anonymous", registerAnonymous);
router.post("/register/confidential", registerConfidential);

// Unified login / logout / session
router.post("/login", loginRateLimiter, unifiedLogin);
router.post("/logout", unifiedLogout);
router.get("/me", authenticate, getCurrentAccount);
router.post("/change-password", authenticate, changeAuthenticatedPassword);

// Confidential survivor profile & verification (never reachable by advisors/admin/reviewer)
router.get("/confidential/profile", ...survivorOnly, getConfidentialProfile);
router.patch("/confidential/profile", ...survivorOnly, updateConfidentialProfile);
router.post(
  "/confidential/send-verification",
  ...survivorOnly,
  verificationRateLimiter,
  sendConfidentialVerification,
);
router.post(
  "/confidential/verify-contact",
  ...survivorOnly,
  verificationRateLimiter,
  verifyConfidentialContact,
);

// Forgot password — Anonymous (recovery code)
router.post(
  "/forgot-password/anonymous",
  anonymousRecoveryRateLimiter,
  resetAnonymousWithRecoveryCode,
);

// Forgot password — Confidential (verified email or phone)
router.post(
  "/forgot-password/confidential/request",
  confidentialRecoveryRateLimiter,
  requestConfidentialReset,
);
router.post(
  "/forgot-password/confidential/verify",
  confidentialRecoveryRateLimiter,
  verifyConfidentialResetOtp,
);
router.post(
  "/forgot-password/confidential/reset",
  confidentialRecoveryRateLimiter,
  resetConfidentialPassword,
);

// Forgot password — Professional (Advisor, Admin, Reviewer)
router.post(
  "/forgot-password/professional/request",
  professionalRecoveryRateLimiter,
  requestProfessionalReset,
);
router.post(
  "/forgot-password/professional/verify",
  professionalRecoveryRateLimiter,
  verifyProfessionalResetOtp,
);
router.post(
  "/forgot-password/professional/reset",
  professionalRecoveryRateLimiter,
  resetProfessionalPassword,
);

export default router;
