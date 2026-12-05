import { Router } from "express";
import {
  adminGetChatReportDetail,
  adminGetChatReports,
  adminUpdateChatReport,
  getMyChatReports,
  submitChatReport,
} from "../controllers/chatReportController";
import { adminAuthMiddleware } from "../middleware/adminAuthMiddleware";
import { participantConversationAuth } from "../middleware/conversationAuthMiddleware";

const router = Router();

// Authenticated users (survivors) & advisors
router.post("/", participantConversationAuth, submitChatReport);
router.get("/my", participantConversationAuth, getMyChatReports);

// Administrators only
router.get("/admin", adminAuthMiddleware, adminGetChatReports);
router.get("/admin/:reportId", adminAuthMiddleware, adminGetChatReportDetail);
router.patch("/admin/:reportId", adminAuthMiddleware, adminUpdateChatReport);

export default router;
