import Conversation from "../models/Conversation";
import RagConversation from "../models/RagConversation";
import { ReportDraft } from "../models/ReportDraft";
import { Session } from "../models/Session";
import { UserNotification } from "../models/UserNotification";
import { deleteAudioFilesForMessages } from "./audioStorageService";
import { deleteEvidenceFile } from "./evidenceStorageService";

export interface AnonymousCleanupResult {
  cleaned: boolean;
  deleted_conversations: number;
  deleted_rag_conversations: number;
  deleted_drafts: number;
  deleted_notifications: number;
}

/**
 * Enforces the anonymous-session deletion policy on logout:
 * - Deletes temporary advisor conversations (and their audio files) not stored in submitted reports.
 * - Deletes temporary AI/RAG conversations.
 * - Deletes unsubmitted report drafts and their temporary uploaded files/audio.
 * - Deletes temporary session notifications.
 * - NEVER deletes formally submitted reports, their evidence, or reviewer responses.
 * - NEVER deletes anything for Confidential Users.
 */
export async function cleanupAnonymousSessionOnLogout(
  safelinkId: string,
): Promise<AnonymousCleanupResult> {
  if (!safelinkId) {
    return {
      cleaned: false,
      deleted_conversations: 0,
      deleted_rag_conversations: 0,
      deleted_drafts: 0,
      deleted_notifications: 0,
    };
  }

  const session = await Session.findOne({ safelink_id: safelinkId })
    .select("account_type")
    .lean();

  if (session?.account_type === "confidential") {
    return {
      cleaned: false,
      deleted_conversations: 0,
      deleted_rag_conversations: 0,
      deleted_drafts: 0,
      deleted_notifications: 0,
    };
  }

  let deletedDrafts = 0;
  let deletedConversations = 0;
  let deletedRagConversations = 0;
  let deletedNotifications = 0;

  // 1. Delete unsubmitted report drafts + temporary evidence & draft voice files
  try {
    const drafts = await ReportDraft.find({ safelink_id: safelinkId });
    for (const draft of drafts) {
      if (Array.isArray(draft.attachments)) {
        for (const att of draft.attachments) {
          if (att?.storage_key) {
            await deleteEvidenceFile(att.storage_key).catch(() => {});
          }
        }
      }
      if (Array.isArray(draft.chat_messages)) {
        await deleteAudioFilesForMessages(draft.chat_messages).catch(() => {});
      }
    }
    const res = await ReportDraft.deleteMany({ safelink_id: safelinkId });
    deletedDrafts = res?.deletedCount ?? drafts.length;
  } catch (err) {
    console.error("Anonymous draft cleanup warning:", err);
  }

  // 2. Delete temporary advisor conversations + their voice notes
  try {
    const convos = await Conversation.find({ session_id: safelinkId });
    for (const convo of convos) {
      if (Array.isArray(convo.messages)) {
        await deleteAudioFilesForMessages(convo.messages).catch(() => {});
      }
    }
    const res = await Conversation.deleteMany({ session_id: safelinkId });
    deletedConversations = res?.deletedCount ?? convos.length;
  } catch (err) {
    console.error("Anonymous advisor conversation cleanup warning:", err);
  }

  // 3. Delete temporary AI/RAG conversations
  try {
    const res = await RagConversation.deleteMany({ session_id: safelinkId });
    deletedRagConversations = res?.deletedCount ?? 0;
  } catch (err) {
    console.error("Anonymous RAG conversation cleanup warning:", err);
  }

  // 4. Delete temporary session notifications
  try {
    const res = await UserNotification.deleteMany({ safelink_id: safelinkId });
    deletedNotifications = res?.deletedCount ?? 0;
  } catch (err) {
    console.error("Anonymous notification cleanup warning:", err);
  }

  return {
    cleaned: true,
    deleted_conversations: deletedConversations,
    deleted_rag_conversations: deletedRagConversations,
    deleted_drafts: deletedDrafts,
    deleted_notifications: deletedNotifications,
  };
}
