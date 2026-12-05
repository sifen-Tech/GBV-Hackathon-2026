import { Router } from "express";
import {
  getMyEntitlements,
  joinOrganizationWithExistingAccount,
  recordOrgContentEvent,
  registerAnonymousWithInvite,
  registerConfidentialWithInvite,
  validateInvitation,
} from "../controllers/orgInviteRedeemController";
import { authenticate, requireRole } from "../middleware/authMiddleware";
import { createAuthRateLimiter } from "../middleware/rateLimitMiddleware";

const router = Router();

const inviteRedeemLimiter = createAuthRateLimiter({
  namespace: "org-invite-redeem",
  windowMs: 15 * 60 * 1000,
  maxAttempts: 10,
  lockoutMs: 15 * 60 * 1000,
  getIdentifier: (req) =>
    req.body?.orgCode ?? req.body?.org_code ?? (req as { auth?: { id?: string } }).auth?.id ?? null,
});

const survivorOnly = [authenticate, requireRole("survivor")];

// Public employee invite validation & account creation
router.post("/validate", inviteRedeemLimiter, validateInvitation);
router.post(
  "/register/anonymous",
  inviteRedeemLimiter,
  registerAnonymousWithInvite,
);
router.post(
  "/register/confidential",
  inviteRedeemLimiter,
  registerConfidentialWithInvite,
);

// Logged-in survivor: add org access, check entitlements, record anonymous awareness/training event
router.post(
  "/join",
  ...survivorOnly,
  inviteRedeemLimiter,
  joinOrganizationWithExistingAccount,
);
router.get("/my-entitlements", ...survivorOnly, getMyEntitlements);
router.post("/events", ...survivorOnly, recordOrgContentEvent);

export default router;
