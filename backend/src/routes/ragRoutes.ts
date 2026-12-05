import { Router } from "express";
import { adminAuthMiddleware } from "../middleware/adminAuthMiddleware";
import { ragDocumentUploadMiddleware } from "../middleware/ragUploadMiddleware";
import {
  audioUploadMulter,
  audioUploadRateLimiter,
} from "../middleware/voiceUploadMiddleware";
import {
  deleteRagDocument,
  getRagDocument,
  listRagDocuments,
  reprocessRagDocument,
  toggleRagDocumentActive,
  toggleRagDocumentApproved,
  updateRagDocument,
  uploadRagDocument,
  viewRagDocumentFile,
} from "../controllers/ragAdminController";
import {
  chatWithRagSupport,
  connectToAdvisorFromRag,
  createNewRagConversation,
  deleteRagConversation,
  deleteRagMessage,
  getCurrentRagConversation,
  getRagCapabilities,
  getRagConversationById,
  listRagConversations,
  transcribeRagVoice,
} from "../controllers/ragUserController";

const router = Router();

// ============================================================================
// ADMIN DOCUMENTATION MANAGEMENT ROUTES (Shared RAG Knowledge Base)
// ============================================================================
router.post(
  "/admin/rag/documents",
  adminAuthMiddleware,
  ragDocumentUploadMiddleware("file", true),
  uploadRagDocument,
);
router.get("/admin/rag/documents", adminAuthMiddleware, listRagDocuments);
router.get("/admin/rag/documents/:id", adminAuthMiddleware, getRagDocument);
router.put(
  "/admin/rag/documents/:id",
  adminAuthMiddleware,
  ragDocumentUploadMiddleware("file", false),
  updateRagDocument,
);
router.patch(
  "/admin/rag/documents/:id",
  adminAuthMiddleware,
  ragDocumentUploadMiddleware("file", false),
  updateRagDocument,
);
router.patch(
  "/admin/rag/documents/:id/active",
  adminAuthMiddleware,
  toggleRagDocumentActive,
);
router.patch(
  "/admin/rag/documents/:id/approve",
  adminAuthMiddleware,
  toggleRagDocumentApproved,
);
router.post(
  "/admin/rag/documents/:id/reprocess",
  adminAuthMiddleware,
  reprocessRagDocument,
);
router.delete(
  "/admin/rag/documents/:id",
  adminAuthMiddleware,
  deleteRagDocument,
);
router.get(
  "/admin/rag/documents/:id/file",
  adminAuthMiddleware,
  viewRagDocumentFile,
);

// ============================================================================
// USER MULTILINGUAL RAG SUPPORT & ADVISOR RECOMMENDATION ROUTES
// ============================================================================
router.get("/rag/capabilities", getRagCapabilities);
router.post(
  "/rag/voice/transcribe",
  audioUploadRateLimiter,
  audioUploadMulter,
  transcribeRagVoice,
);
router.get("/rag/conversations", listRagConversations);
router.get("/rag/conversations/current", getCurrentRagConversation);
router.get("/rag/conversations/:ragConversationId", getRagConversationById);
router.post("/rag/conversations", createNewRagConversation);
router.delete(
  "/rag/conversations/:ragConversationId/messages/:messageId",
  deleteRagMessage,
);
router.delete(
  "/rag/conversations/:ragConversationId",
  deleteRagConversation,
);
router.post("/rag/chat", chatWithRagSupport);
router.post(
  "/rag/conversations/:ragConversationId/connect",
  connectToAdvisorFromRag,
);

export default router;
