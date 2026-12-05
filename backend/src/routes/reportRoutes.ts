import { Router } from "express";
import {
  addAnonymousReportAttachment,
  addDraftChatMessage,
  addSurvivorReportAttachment,
  deleteDraft,
  deleteDraftAttachment,
  deleteDraftChatMessage,
  evaluateScreening,
  getAnonymousReportAttachmentSignedUrl,
  getAnonymousReportAudioSignedUrl,
  getDraftAttachmentSignedUrl,
  getDraftAudioUrl,
  getEmergencyContacts,
  getMyDrafts,
  getMyReportDetail,
  getMyReports,
  getReportAttachmentSignedUrl,
  getReportAudioSignedUrl,
  getSurvivorNotifications,
  markAllNotificationsRead,
  markSurvivorReportSeen,
  retrieveAnonymousReport,
  saveDraft,
  sendAnonymousReportMessage,
  sendSurvivorReportMessage,
  streamDraftAudio,
  streamReportAudio,
  streamReportEvidence,
  submitReport,
  uploadDraftAttachment,
  uploadDraftVoiceNote,
  uploadSurvivorReportVoiceNote,
} from "../controllers/reportController";
import { authenticate, requireRole } from "../middleware/authMiddleware";
import { createAuthRateLimiter } from "../middleware/rateLimitMiddleware";
import {
  evidenceArrayMulter,
  evidenceSingleMulter,
  evidenceUploadRateLimiter,
  reportSubmissionRateLimiter,
} from "../middleware/evidenceUploadMiddleware";
import {
  audioUploadMulter,
  audioUploadRateLimiter,
} from "../middleware/voiceUploadMiddleware";

const router = Router();

const survivorOnly = [authenticate, requireRole("survivor")];
const reportParticipantOnly = [authenticate, requireRole("survivor", "reviewer")];

const anonymousRetrieveRateLimiter = createAuthRateLimiter({
  namespace: "anonymous-report-retrieve",
  windowMs: 15 * 60 * 1000,
  maxAttempts: 10,
  lockoutMs: 15 * 60 * 1000,
  getIdentifier: (req) => req.body?.reference_number ?? req.ip ?? null,
});

// Public emergency contacts (accessible without logging in)
router.get("/emergency-contacts", getEmergencyContacts);

// Anonymous report retrieval (reference number + secret recovery code)
router.post(
  "/anonymous/retrieve",
  anonymousRetrieveRateLimiter,
  retrieveAnonymousReport,
);
router.post("/anonymous/:reportId/messages", sendAnonymousReportMessage);
router.post(
  "/anonymous/:reportId/attachments",
  evidenceUploadRateLimiter,
  evidenceArrayMulter,
  addAnonymousReportAttachment,
);
router.get(
  "/anonymous/:reportId/attachments/:attachmentId/url",
  getAnonymousReportAttachmentSignedUrl,
);
router.get(
  "/anonymous/:reportId/messages/:messageId/audio",
  getAnonymousReportAudioSignedUrl,
);

// Signed-URL streaming endpoints (short-lived token verified inside handler)
router.get("/evidence/stream", streamReportEvidence);
router.get("/drafts/:draftId/audio/:messageId/stream", streamDraftAudio);
router.get("/:reportId/messages/:messageId/audio/stream", streamReportAudio);

// Survivor screening & drafts (never accessible by advisors, admins, or reviewers)
router.post("/screening/evaluate", ...survivorOnly, evaluateScreening);

router.get("/drafts", ...survivorOnly, getMyDrafts);
router.put("/drafts/:method", ...survivorOnly, saveDraft);
router.delete("/drafts/:draftId", ...survivorOnly, deleteDraft);
router.post("/drafts/:draftId/messages", ...survivorOnly, addDraftChatMessage);
router.delete(
  "/drafts/:draftId/messages/:messageId",
  ...survivorOnly,
  deleteDraftChatMessage,
);
router.post(
  "/drafts/:draftId/attachments",
  ...survivorOnly,
  evidenceUploadRateLimiter,
  evidenceSingleMulter,
  uploadDraftAttachment,
);
router.get(
  "/drafts/:draftId/attachments/:attachmentId/url",
  ...survivorOnly,
  getDraftAttachmentSignedUrl,
);
router.delete(
  "/drafts/:draftId/attachments/:attachmentId",
  ...survivorOnly,
  deleteDraftAttachment,
);
router.post(
  "/drafts/:draftId/audio",
  ...survivorOnly,
  audioUploadRateLimiter,
  audioUploadMulter,
  uploadDraftVoiceNote,
);
router.get(
  "/drafts/:draftId/audio/:messageId/url",
  ...survivorOnly,
  getDraftAudioUrl,
);

// Survivor report submission & My Reports
router.post(
  "/submit",
  ...survivorOnly,
  reportSubmissionRateLimiter,
  evidenceArrayMulter,
  submitReport,
);
router.get("/my", ...survivorOnly, getMyReports);
router.get("/my/:reportId", ...survivorOnly, getMyReportDetail);
router.post("/my/:reportId/messages", ...survivorOnly, sendSurvivorReportMessage);
router.post(
  "/my/:reportId/attachments",
  ...survivorOnly,
  evidenceUploadRateLimiter,
  evidenceArrayMulter,
  addSurvivorReportAttachment,
);
router.post(
  "/my/:reportId/audio",
  ...survivorOnly,
  audioUploadRateLimiter,
  audioUploadMulter,
  uploadSurvivorReportVoiceNote,
);
router.patch("/my/:reportId/seen", ...survivorOnly, markSurvivorReportSeen);

// Generic survivor notifications
router.get("/notifications", ...survivorOnly, getSurvivorNotifications);
router.patch(
  "/notifications/read-all",
  ...survivorOnly,
  markAllNotificationsRead,
);

// Shared signed-URL generators (strictly owner survivor or assigned reviewer only)
router.get(
  "/:reportId/attachments/:attachmentId/url",
  ...reportParticipantOnly,
  getReportAttachmentSignedUrl,
);
router.get(
  "/:reportId/messages/:messageId/audio",
  ...reportParticipantOnly,
  getReportAudioSignedUrl,
);

export default router;
