import { randomUUID } from "crypto";
import mongoose from "mongoose";
import Advisor, { AdvisorType, IAdvisor } from "../models/Advisor";
import Conversation, { IConversation } from "../models/Conversation";
import RagConversation from "../models/RagConversation";
import {
  deleteAudioFilesForMessages,
  sanitizeConversationForClient,
} from "./audioStorageService";
import { encryptString } from "./crypto/encryptionService";
import {
  encryptConversationMessageText,
  encryptRagHandoff,
} from "./crypto/recordCryptoService";

// SafePath has ONLY three human advisor roles; RAG replaces General Advisor.
const SUPPORTED_TYPES: AdvisorType[] = ["medical", "legal", "psychological"];
const ALL_TYPES: AdvisorType[] = ["medical", "legal", "psychological"];

// Working hours are "HH:MM" in the service area's local time, not the server's.
const TIME_ZONE = "Africa/Addis_Ababa";
const MAX_TEXT = 2000;

export type SupportedLanguage = "en" | "am" | "om" | "ti";

const LOCALIZED_GREETINGS: Record<SupportedLanguage, Record<AdvisorType, string>> = {
  en: {
    medical:
      "Hello. I'm a medical support advisor. You only need to share what you're comfortable sharing. Can you tell me a little about what's going on, or what kind of medical help you're looking for?",
    legal:
      "Hello. I'm a legal support advisor. You only need to share what you're comfortable sharing. What legal questions or protection needs would you like help with?",
    psychological:
      "Hello. I'm a psychological support advisor here to listen. You only need to share what you're comfortable sharing. How are you feeling, and what would help right now?",
  },
  am: {
    medical:
      "ሰላም። እኔ የሕክምና ድጋፍ አማካሪ ነኝ። ማጋራት የሚመችዎትን ብቻ ማጋራት ይችላሉ። ስለ ሁኔታዎ ወይም ስለሚፈልጉት የሕክምና እርዳታ በአጭሩ ሊነግሩኝ ይችላሉ?",
    legal:
      "ሰላም። እኔ የሕግ ድጋፍ አማካሪ ነኝ። ማጋራት የሚመችዎትን ብቻ ማጋራት ይችላሉ። በየትኛው የሕግ ጥያቄ ወይም የጥበቃ ጉዳይ እርዳታ ይፈልጋሉ?",
    psychological:
      "ሰላም። እኔ እርስዎን ለማዳመጥ የምገኝ የሥነ-ልቦና ድጋፍ አማካሪ ነኝ። ማጋራት የሚመችዎትን ብቻ ማጋራት ይችላሉ። አሁን ምን ይሰማዎታል? ምን ቢደረግ ይረዳዎታል?",
  },
  om: {
    medical:
      "Akkam jirtu. Ani gorsaa deeggarsa yaalaati. Waan qooduun isinitti mijatu qofa qooduu dandeessu. Waa'ee haala keessanii ykn gargaarsa yaalaa barbaaddanii naaf ibsuu dandeessuu?",
    legal:
      "Akkam jirtu. Ani gorsaa deeggarsa seeraati. Waan qooduun isinitti mijatu qofa qooduu dandeessu. Gaaffii seeraa ykn dhimma eegumsaa kamiin isin gargaaruu danda'a?",
    psychological:
      "Akkam jirtu. Ani gorsaa deeggarsa xiinsammuu isin dhaggeeffachuuf as jiruudha. Waan qooduun isinitti mijatu qofa qooduu dandeessu. Amma maaltu isinitti dhagahama? Maaltu isin gargaara?",
  },
  ti: {
    medical:
      "ሰላም። ኣነ ናይ ሕክምና ደገፍ ኣማኻሪ እየ። ክትገልጹዎ እትኽእሉ ጥራይ ምግላጽ ይከኣል እዩ። ብዛዕባ ኩነታትኩም ወይ እትደልዩዎ ናይ ሕክምና ሓገዝ ብሓጺሩ ክትነግሩኒ ትኽእሉ ዶ?",
    legal:
      "ሰላም። ኣነ ናይ ሕጊ ደገፍ ኣማኻሪ እየ። ክትገልጹዎ እትኽእሉ ጥራይ ምግላጽ ይከኣል እዩ። ብኸመይ ዝበለ ናይ ሕጊ ሕቶ ወይ ሓለዋ ሓገዝ ትደልዩ?",
    psychological:
      "ሰላም። ኣነ ንምስማዕኩም ዝተዳለኹ ናይ ስነ-ልቦና ደገፍ ኣማኻሪ እየ። ክትገልጹዎ እትኽእሉ ጥራይ ምግላጽ ይከኣል እዩ። ሕጂ ከመይ ይስምዓኩም ኣሎ? እንታይ እንተኾነ ይሕግዘኩም?",
  },
};

// `{ $ne: true }` instead of `false`, so older documents that don't have the
// field at all are still matched.
const notTrue = { $ne: true };

export function isSupportedType(type: string): type is AdvisorType {
  return SUPPORTED_TYPES.includes(type as AdvisorType);
}

// ---------------------------------------------------------------------------
// Advisor routing
// ---------------------------------------------------------------------------

function currentHHMM(): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date()); // "14:05"
}

// Zero-padded "HH:MM" strings compare correctly as strings.
// Handles overnight windows (e.g. 22:00 -> 06:00).
export function isWithinWorkingHours(
  start: string,
  end: string,
  now = currentHHMM(),
): boolean {
  if (start <= end) return now >= start && now <= end;
  return now >= start || now <= end;
}

// A conversation is "open" for load-balancing until EITHER side hides it.
async function openLoads(advisorIds: string[]): Promise<Map<string, number>> {
  const rows = await Conversation.aggregate([
    {
      $match: {
        advisor_id: { $in: advisorIds },
        hidden_for_user: notTrue,
        hidden_for_advisor: notTrue,
      },
    },
    { $group: { _id: "$advisor_id", open: { $sum: 1 } } },
  ]);
  return new Map<string, number>(
    rows.map((r: any) => [r._id as string, r.open as number]),
  );
}

export interface AdvisorAvailabilityInfo {
  advisor_type: AdvisorType;
  available_now: boolean;
  active_count: number;
  in_hours_count: number;
  status: "available" | "active_outside_hours" | "unavailable";
  sample_advisor_name: string | null;
  working_hours: { start: string; end: string } | null;
}

export async function getAdvisorAvailabilitySummary(): Promise<
  Record<AdvisorType, AdvisorAvailabilityInfo>
> {
  const rawAdvisors = await Advisor.find({
    type: { $in: SUPPORTED_TYPES },
    active: true,
  })
    .select("advisor_id name type working_hours active createdAt")
    .lean();

  const advisors = [...rawAdvisors].sort(
    (a, b) =>
      new Date((b as { createdAt?: string | Date }).createdAt || 0).getTime() -
      new Date((a as { createdAt?: string | Date }).createdAt || 0).getTime(),
  );

  const now = currentHHMM();
  const result = {} as Record<AdvisorType, AdvisorAvailabilityInfo>;

  for (const type of SUPPORTED_TYPES) {
    const matching = advisors.filter((a) => a.type === type);
    const inHours = matching.filter((a) =>
      isWithinWorkingHours(
        a.working_hours?.start ?? "00:00",
        a.working_hours?.end ?? "23:59",
        now,
      ),
    );
    const preferred = inHours[0] ?? matching[0] ?? null;
    const status: AdvisorAvailabilityInfo["status"] =
      inHours.length > 0
        ? "available"
        : matching.length > 0
          ? "active_outside_hours"
          : "unavailable";

    result[type] = {
      advisor_type: type,
      available_now: inHours.length > 0,
      active_count: matching.length,
      in_hours_count: inHours.length,
      status,
      sample_advisor_name: preferred?.name ?? null,
      working_hours: preferred?.working_hours ?? null,
    };
  }

  return result;
}

/**
 * 1. active advisors of this type
 * 2. prefer those currently within working hours
 * 3. fewest open conversations wins
 * 4. fallback: nobody within hours -> least-busy active advisor
 */
export async function pickAdvisor(type: AdvisorType): Promise<IAdvisor | null> {
  const activeAdvisors = await Advisor.find({ type, active: true });
  if (activeAdvisors.length === 0) return null;

  const now = currentHHMM();
  const inHours = activeAdvisors.filter((a) =>
    isWithinWorkingHours(
      a.working_hours?.start ?? "00:00",
      a.working_hours?.end ?? "23:59",
      now,
    ),
  );

  const candidates = inHours.length > 0 ? inHours : activeAdvisors;
  const load = await openLoads(candidates.map((a) => a.advisor_id));

  candidates.sort(
    (a, b) => (load.get(a.advisor_id) ?? 0) - (load.get(b.advisor_id) ?? 0),
  );
  return candidates[0];
}

// ---------------------------------------------------------------------------
// Conversations
// ---------------------------------------------------------------------------

export async function createConversationRequest(
  sessionId: string,
  advisorType: AdvisorType,
  preferredLanguage: SupportedLanguage = "en",
  ragHandoff?: {
    rag_conversation_id: string;
    consent_given: boolean;
    consent_scope: "none" | "summary" | "selected_messages";
    shared_summary?: string;
    shared_messages?: Array<{ sender: string; text: string }>;
  },
): Promise<IConversation> {
  const advisor = await pickAdvisor(advisorType);

  if (!advisor) {
    throw new Error("No advisor is currently available for this type.");
  }

  const lang: SupportedLanguage =
    preferredLanguage === "am" ||
    preferredLanguage === "om" ||
    preferredLanguage === "ti"
      ? preferredLanguage
      : "en";

  const conversationId = randomUUID();
  const messages: Array<{
    message_id: string;
    sender: "user" | "advisor";
    text: string;
    timestamp: Date;
    edited: boolean;
  }> = [
    {
      message_id: randomUUID(),
      sender: "advisor",
      text: encryptConversationMessageText(
        LOCALIZED_GREETINGS[lang][advisorType],
        conversationId,
      ),
      timestamp: new Date(),
      edited: false,
    },
  ];

  if (ragHandoff && ragHandoff.consent_given && ragHandoff.consent_scope !== "none") {
    const parts: string[] = [];
    if (ragHandoff.shared_summary?.trim()) {
      parts.push(ragHandoff.shared_summary.trim());
    }
    if (
      ragHandoff.consent_scope === "selected_messages" &&
      Array.isArray(ragHandoff.shared_messages) &&
      ragHandoff.shared_messages.length > 0
    ) {
      const formatted = ragHandoff.shared_messages
        .filter((m) => typeof m.text === "string" && m.text.trim())
        .map((m) => `${m.sender === "user" ? "User" : "AI Support"}: ${m.text.trim()}`)
        .join("\n");
      if (formatted) {
        parts.push(formatted);
      }
    }

    const sharedContextText = parts.join("\n\n").trim().slice(0, MAX_TEXT);
    if (sharedContextText) {
      messages.push({
        message_id: randomUUID(),
        sender: "user",
        text: encryptConversationMessageText(
          `[Shared with consent from SafeLink AI Support (${lang.toUpperCase()})]\n${sharedContextText}`,
          conversationId,
        ),
        timestamp: new Date(),
        edited: false,
      });
    }
  }

  // The advisor's greeting (and any user-consented summary) is in the thread when the user lands in it.
  return Conversation.create({
    conversation_id: conversationId,
    session_id: sessionId,
    advisor_id: advisor.advisor_id,
    advisor_type: advisorType,
    preferred_language: lang,
    encryption_version: "v1",
    messages,
    rag_handoff: ragHandoff
      ? encryptRagHandoff(
          {
            rag_conversation_id: ragHandoff.rag_conversation_id,
            consent_given: ragHandoff.consent_given,
            consented_at: new Date(),
            consent_scope: ragHandoff.consent_scope,
            shared_summary: ragHandoff.shared_summary ?? "",
          },
          conversationId,
        )
      : null,
  });
}

// Sorting on "messages.timestamp" in Mongo pushes empty threads (new or
// cleared) to the bottom, so sort by last activity here instead.
export function getConversationById(id: string) {
  return Conversation.findOne({ conversation_id: id });
}

function lastActivity(c: any): number {
  const msgs = c.messages ?? [];
  const last = msgs[msgs.length - 1];
  return new Date(last?.timestamp ?? c.created_at ?? 0).getTime();
}

export async function getConversationsForSession(sessionId: string) {
  const convos = await Conversation.find({
    session_id: sessionId,
    hidden_for_user: notTrue,
  }).lean();

  return convos
    .map((c: any) => sanitizeConversationForClient(c, "user"))
    .sort((a: any, b: any) => lastActivity(b) - lastActivity(a));
}

export async function getConversationsForAdvisor(advisorId: string) {
  const convos = await Conversation.find({
    advisor_id: advisorId,
    hidden_for_advisor: notTrue,
  }).lean();

  return convos
    .map((c: any) => sanitizeConversationForClient(c, "advisor"))
    .sort(
      (a: any, b: any) =>
        Number(!!b.urgent) - Number(!!a.urgent) ||
        lastActivity(b) - lastActivity(a),
    );
}

// Advisor "closes"/hides a thread from their own list (frees their load).
export async function closeForAdvisor(
  conversationId: string,
  advisorId: string,
): Promise<boolean> {
  const r = await Conversation.updateOne(
    { conversation_id: conversationId, advisor_id: advisorId },
    { $set: { hidden_for_advisor: true } },
  );
  return r.matchedCount > 0;
}

const cleanText = (v: unknown): string =>
  typeof v === "string" ? v.trim().slice(0, MAX_TEXT) : "";

export async function addMessage(
  conversationId: string,
  sender: "user" | "advisor",
  text: string,
  advisorId: string,
  urgent?: boolean,
): Promise<IConversation | null> {
  const clean = cleanText(text);
  if (!clean || (sender !== "user" && sender !== "advisor")) return null;

  const $set: Record<string, unknown> = {};
  if (sender === "user") {
    $set.hidden_for_advisor = false; // a new user message resurfaces the thread
    if (urgent === true) $set.urgent = true; // users can raise it, not lower it
  } else if (typeof urgent === "boolean") {
    $set.urgent = urgent; // advisors triage: they can clear the flag
  }

  const encryptedText = encryptString(clean, conversationId);
  const update: Record<string, unknown> = {
    $push: {
      messages: {
        message_id: randomUUID(),
        sender,
        text: encryptedText,
        timestamp: new Date(),
        edited: false,
        deleted: false,
      },
    },
  };
  if (Object.keys($set).length > 0) update.$set = $set;

  // Atomic push: no read-modify-save, so simultaneous messages can't clobber each other.
  return Conversation.findOneAndUpdate(
    { conversation_id: conversationId, advisor_id: advisorId },
    update,
    {
      new: true,
    },
  );
}

// `role` is who is editing: you can only edit your own messages.
export async function editMessage(
  conversationId: string,
  index: number,
  text: string,
  role: "user" | "advisor",
  advisorId: string,
): Promise<IConversation | null> {
  const clean = cleanText(text);
  if (!clean || !Number.isInteger(index) || index < 0) return null;

  const convo: any = await Conversation.findOne({
    conversation_id: conversationId,
    advisor_id: advisorId,
  })
    .select("messages")
    .lean();
  const msg = convo?.messages?.[index];
  if (!msg || msg.sender !== role || msg.deleted || msg.type === "audio") {
    return null;
  }

  const encryptedText = encryptString(clean, conversationId);
  return Conversation.findOneAndUpdate(
    {
      conversation_id: conversationId,
      advisor_id: advisorId,
      [`messages.${index}.sender`]: role, // still the same message if the array changed meanwhile
    },
    {
      $set: {
        [`messages.${index}.text`]: encryptedText,
        [`messages.${index}.edited`]: true,
      },
    },
    { new: true },
  );
}

// Only General Advisor conversations carry suggestions, and "general" itself
// is never suggested. Unknown values are dropped.
// Empties the thread but keeps it. NOTE: `recommendation` is left in place.
// Deletes any stored voice note audio files before clearing messages.
export async function clearConversation(
  conversationId: string,
): Promise<IConversation | null> {
  const existing = await Conversation.findOne({
    conversation_id: conversationId,
  });
  if (!existing) return null;

  await deleteAudioFilesForMessages(existing.messages);

  return Conversation.findOneAndUpdate(
    { conversation_id: conversationId },
    { $set: { messages: [], suggested_advisor_types: [] } },
    { new: true },
  );
}

export async function softDeleteConversation(
  conversationId: string,
): Promise<boolean> {
  const existing = await Conversation.findOne({
    conversation_id: conversationId,
  });
  if (!existing) return false;

  if (existing.hidden_for_advisor) {
    await deleteAudioFilesForMessages(existing.messages);
    existing.messages.forEach((msg: any) => {
      if (msg.type === "audio") {
        msg.audio = undefined;
      }
    });
  }

  existing.hidden_for_user = true;
  await existing.save();
  return true;
}

/**
 * Permanently deletes a Conversation, its messages, GridFS audio files,
 * and scrubs derived handoff summaries from any linked RagConversation.
 * Uses a MongoDB transaction when supported (replica set), with a safe ordered fallback.
 */
export async function permanentlyDeleteConversation(
  conversationId: string,
  ownerSessionId: string,
): Promise<{ deleted: boolean; advisorId?: string }> {
  const existing = await Conversation.findOne({
    conversation_id: conversationId,
    session_id: ownerSessionId,
  });
  if (!existing) {
    return { deleted: false };
  }

  const advisorId = existing.advisor_id;
  const ragConversationId = existing.rag_handoff?.rag_conversation_id;

  // Delete GridFS voice note blobs first so audio never leaks if DB delete is retried
  await deleteAudioFilesForMessages(existing.messages);

  const runDbDeletion = async (mongoSession?: mongoose.ClientSession) => {
    const opts = mongoSession ? { session: mongoSession } : undefined;
    await Conversation.deleteOne(
      { conversation_id: conversationId, session_id: ownerSessionId },
      opts,
    );
    if (ragConversationId) {
      await RagConversation.updateMany(
        {
          rag_conversation_id: ragConversationId,
          session_id: ownerSessionId,
        },
        {
          $pull: { handoffs: { conversation_id: conversationId } },
        },
        opts,
      );
    }
  };

  let dbSession: mongoose.ClientSession | null = null;
  try {
    if (typeof mongoose.startSession === "function" && mongoose.connection?.readyState === 1) {
      dbSession = await mongoose.startSession();
      await dbSession.withTransaction(async () => {
        await runDbDeletion(dbSession!);
      });
    } else {
      await runDbDeletion();
    }
  } catch (err: any) {
    const msg = String(err?.message || "");
    if (
      msg.includes("Transaction numbers are only allowed") ||
      msg.includes("replica set") ||
      msg.includes("not supported")
    ) {
      await runDbDeletion();
    } else {
      throw err;
    }
  } finally {
    if (dbSession) {
      await dbSession.endSession().catch(() => {});
    }
  }

  return { deleted: true, advisorId };
}

export async function suggestAdvisorTypes(
  conversationId: string,
  types: AdvisorType[],
  advisorId: string,
): Promise<IConversation | null> {
  const valid = Array.from(new Set(types.filter((t) => ALL_TYPES.includes(t))));

  return Conversation.findOneAndUpdate(
    {
      conversation_id: conversationId,
      advisor_id: advisorId,
      advisor_type: "general",
    },
    { $set: { suggested_advisor_types: valid } },
    { new: true },
  );
}
