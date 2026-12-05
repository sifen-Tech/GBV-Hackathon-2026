import { Router } from "express";

import {
  getOrCreateAdminAdvisorConversation,
  getAdminConversations,
  getAdminAdvisorConversation,
} from "../controllers/adminAdvisorConversationController";

import { adminAuthMiddleware } from "../middleware/adminAuthMiddleware";
import {
  audioUploadMulter,
  audioUploadRateLimiter,
} from "../middleware/voiceUploadMiddleware";
import {
  getAdminAdvisorAudioUrl,
  streamAdminAdvisorAudio,
  uploadAdminAdvisorVoiceNote,
} from "../controllers/voiceNoteController";

const router = Router();

router.get("/", adminAuthMiddleware, getAdminConversations);

router.get(
  "/advisor/:advisor_id",
  adminAuthMiddleware,
  getOrCreateAdminAdvisorConversation,
);

router.post(
  "/:conversation_id/audio",
  audioUploadRateLimiter,
  audioUploadMulter,
  uploadAdminAdvisorVoiceNote,
);

router.get(
  "/:conversation_id/messages/:message_id/audio",
  getAdminAdvisorAudioUrl,
);

router.get(
  "/:conversation_id/messages/:message_id/audio/stream",
  streamAdminAdvisorAudio,
);

router.get(
  "/:conversation_id",
  adminAuthMiddleware,
  getAdminAdvisorConversation,
);

export default router;
