import { Router } from "express";
import {
  claimReport,
  getAssignedReportDetail,
  getAssignedReports,
  getReviewerDashboard,
  getReviewerQueue,
  recordReviewerInternalAction,
  sendReviewerReportMessage,
  updateReportStatus,
  uploadReviewerReportVoiceNote,
} from "../controllers/reviewerController";
import { reviewerAuthMiddleware } from "../middleware/reviewerAuthMiddleware";
import {
  audioUploadMulter,
  audioUploadRateLimiter,
} from "../middleware/voiceUploadMiddleware";

const router = Router();

router.use(reviewerAuthMiddleware);

router.get("/dashboard", getReviewerDashboard);
router.get("/reports/queue", getReviewerQueue);
router.get("/reports/assigned", getAssignedReports);
router.post("/reports/:reportId/claim", claimReport);
router.get("/reports/:reportId", getAssignedReportDetail);
router.patch("/reports/:reportId/status", updateReportStatus);
router.post("/reports/:reportId/messages", sendReviewerReportMessage);
router.post(
  "/reports/:reportId/audio",
  audioUploadRateLimiter,
  audioUploadMulter,
  uploadReviewerReportVoiceNote,
);
router.post("/reports/:reportId/actions", recordReviewerInternalAction);

export default router;
