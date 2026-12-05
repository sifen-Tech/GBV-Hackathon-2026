import { Router } from "express";
import {
  issueCsrfToken,
  createSession,
  loginSession,
  logoutSession,
  revokeSession,
  getSession,
} from "../controllers/sessionController";
import {
  sessionAuthMiddleware,
  sessionCsrfMiddleware,
  sessionOriginMiddleware,
} from "../middleware/sessionAuthMiddleware";
import { createAuthRateLimiter } from "../middleware/rateLimitMiddleware";

const router = Router();

const sessionLoginRateLimiter = createAuthRateLimiter({
  namespace: "login",
  windowMs: 15 * 60 * 1000,
  maxAttempts: 5,
  lockoutMs: 15 * 60 * 1000,
  getIdentifier: (req) => req.body?.safelink_id ?? null,
});

router.post("/create", sessionOriginMiddleware, createSession);
router.post("/login", sessionOriginMiddleware, sessionLoginRateLimiter, loginSession);
router.get("/csrf", sessionOriginMiddleware, sessionAuthMiddleware, issueCsrfToken);
router.post(
  "/logout",
  sessionOriginMiddleware,
  sessionAuthMiddleware,
  sessionCsrfMiddleware,
  logoutSession,
);
router.post(
  "/revoke",
  sessionOriginMiddleware,
  sessionAuthMiddleware,
  sessionCsrfMiddleware,
  revokeSession,
);
router.delete(
  "/me",
  sessionOriginMiddleware,
  sessionAuthMiddleware,
  sessionCsrfMiddleware,
  revokeSession,
);
router.get(
  "/:id",
  sessionOriginMiddleware,
  sessionAuthMiddleware,
  getSession,
);

export default router;
