import type { Request, Response } from "express";
import type { MulterFile } from "multer";
import { randomUUID } from "crypto";
import mongoose from "mongoose";
import type { AdvisorType } from "../models/Advisor";
import type { RagCategory, RagLanguage } from "../models/RagDocument";
import Conversation from "../models/Conversation";
import RagConversation from "../models/RagConversation";
import { Session } from "../models/Session";
import {
  extractAuthToken,
  verifyAndLoadActor,
} from "../middleware/authMiddleware";
import {
  createConversationRequest,
  getAdvisorAvailabilitySummary,
} from "../services/advisorService";
import { sanitizeConversationForClient } from "../services/audioStorageService";
import { encryptNullableString } from "../services/crypto/encryptionService";
import {
  decryptConversationMessageText,
  decryptRagConversationFromStorage,
  encryptRagMessageForStorage,
} from "../services/crypto/recordCryptoService";
import {
  LOCALIZED_STRINGS,
  detectLanguage,
  isSupportedLanguage,
  isVagueHelpRequest,
  normalizeText,
} from "../services/rag/languageService";
import { retrieveRelevantChunks } from "../services/rag/ragRetrievalService";
import {
  generateGroundedRagResponse,
  translateQueryForCrossLingualRetrieval,
} from "../services/rag/llmSafetyService";
import { recommendAdvisors } from "../services/rag/advisorRecommendationService";
import {
  getVoiceAndLanguageCapabilities,
  transcribeVoiceAudio,
} from "../services/rag/voiceSttService";
import { isValidCategory } from "../services/rag/ragIngestionService";

/**
 * Strictly authenticates the survivor via verified JWT (Bearer or HttpOnly cookie).
 * Never trusts an unauthenticated session_id supplied in headers, body, or query.
 */
async function resolveSessionId(req: Request): Promise<string | null> {
  const token = extractAuthToken(req);
  if (!token) return null;

  const actor = await verifyAndLoadActor(token);
  if (actor?.role === "survivor") {
    return actor.id;
  }
  return null;
}

export async function getRagCapabilities(
  _req: Request,
  res: Response,
): Promise<void> {
  try {
    const [availability, voiceAndLanguage] = await Promise.all([
      getAdvisorAvailabilitySummary(),
      Promise.resolve(getVoiceAndLanguageCapabilities()),
    ]);

    res.status(200).json({
      success: true,
      human_advisors_only: ["legal", "psychological", "medical"],
      general_advisor_replaced_by_rag: true,
      advisor_availability: availability,
      ...voiceAndLanguage,
    });
  } catch (error) {
    console.error("Get RAG capabilities error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to load RAG capabilities.",
    });
  }
}

export async function transcribeRagVoice(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const sessionId = await resolveSessionId(req);
    if (!sessionId) {
      res.status(401).json({
        success: false,
        message: "Valid SafeLink session is required.",
      });
      return;
    }

    const file = (req as Request & { file?: MulterFile }).file;
    if (!file || !file.buffer || file.size === 0) {
      res.status(400).json({
        success: false,
        message: "Audio file is required for transcription.",
      });
      return;
    }

    const rawLang = req.body?.preferred_language;
    const preferredLanguage: RagLanguage | "auto" =
      rawLang === "auto"
        ? "auto"
        : isSupportedLanguage(rawLang)
          ? rawLang
          : "auto";

    const result = await transcribeVoiceAudio({
      buffer: file.buffer,
      mimeType: file.mimetype || "audio/webm",
      preferredLanguage,
    });

    res.status(200).json({
      success: result.ok,
      ...result,
    });
  } catch (error) {
    console.error("Transcribe RAG voice error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to process voice transcription.",
    });
  }
}

export async function getCurrentRagConversation(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const sessionId = await resolveSessionId(req);
    if (!sessionId) {
      res.status(401).json({
        success: false,
        message: "Valid SafeLink session is required.",
      });
      return;
    }

    const [conversation, availability] = await Promise.all([
      RagConversation.findOne({
        session_id: sessionId,
        deleted_for_user: { $ne: true },
      })
        .sort({ updatedAt: -1 })
        .lean(),
      getAdvisorAvailabilitySummary(),
    ]);

    res.status(200).json({
      success: true,
      conversation: conversation
        ? decryptRagConversationFromStorage(conversation)
        : null,
      advisor_availability: availability,
    });
  } catch (error) {
    console.error("Get current RAG conversation error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to load AI support conversation.",
    });
  }
}

export async function listRagConversations(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const sessionId = await resolveSessionId(req);
    if (!sessionId) {
      res.status(401).json({
        success: false,
        message: "Valid SafeLink session is required.",
      });
      return;
    }

    const conversations = await RagConversation.find({
      session_id: sessionId,
      deleted_for_user: { $ne: true },
    })
      .sort({ updatedAt: -1 })
      .lean();

    const items = conversations.map((c: any) => {
      const dec = decryptRagConversationFromStorage(c);
      const msgs = Array.isArray(dec?.messages) ? dec.messages : [];
      const firstUser = msgs.find((m: any) => m.sender === "user");
      const lastMsg = msgs[msgs.length - 1];
      const rawPreview = firstUser?.text || lastMsg?.text || "";
      return {
        rag_conversation_id: dec.rag_conversation_id,
        preferred_language: dec.preferred_language,
        message_count: msgs.length,
        preview:
          rawPreview.length > 80
            ? `${rawPreview.slice(0, 77).trim()}...`
            : rawPreview,
        createdAt: dec.createdAt,
        updatedAt: dec.updatedAt,
      };
    });

    res.status(200).json({
      success: true,
      conversations: items,
    });
  } catch (error) {
    console.error("List RAG conversations error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to load conversation history.",
    });
  }
}

export async function getRagConversationById(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const sessionId = await resolveSessionId(req);
    if (!sessionId) {
      res.status(401).json({
        success: false,
        message: "Valid SafeLink session is required.",
      });
      return;
    }

    const ragConversationId = String(req.params.ragConversationId || "").trim();
    const conversation = await RagConversation.findOne({
      rag_conversation_id: ragConversationId,
      session_id: sessionId,
      deleted_for_user: { $ne: true },
    }).lean();

    if (!conversation) {
      res.status(404).json({
        success: false,
        message: "AI support conversation not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      conversation: decryptRagConversationFromStorage(conversation),
    });
  } catch (error) {
    console.error("Get RAG conversation error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to load AI support conversation.",
    });
  }
}

export async function createNewRagConversation(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const sessionId = await resolveSessionId(req);
    if (!sessionId) {
      res.status(401).json({
        success: false,
        message: "Valid SafeLink session is required.",
      });
      return;
    }

    const sessionDoc = await Session.findOne({ safelink_id: sessionId })
      .select("language")
      .lean();
    const rawLang = req.body?.preferred_language;
    const preferredLanguage: RagLanguage = isSupportedLanguage(rawLang)
      ? rawLang
      : isSupportedLanguage(sessionDoc?.language)
        ? sessionDoc!.language
        : "en";

    const conversation = await RagConversation.create({
      rag_conversation_id: `RAG-${randomUUID()}`,
      session_id: sessionId,
      preferred_language: preferredLanguage,
      auto_detect_language: req.body?.auto_detect_language !== false,
      encryption_version: "v1",
      messages: [],
      handoffs: [],
    });

    res.status(201).json({
      success: true,
      conversation: decryptRagConversationFromStorage(conversation),
    });
  } catch (error) {
    console.error("Create RAG conversation error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to create AI support conversation.",
    });
  }
}

export async function deleteRagMessage(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const sessionId = await resolveSessionId(req);
    if (!sessionId) {
      res.status(401).json({
        success: false,
        message: "Valid SafeLink session is required.",
      });
      return;
    }

    const ragConversationId = String(req.params.ragConversationId || "").trim();
    const messageId = String(req.params.messageId || "").trim();

    const conversation = await RagConversation.findOne({
      rag_conversation_id: ragConversationId,
      session_id: sessionId,
      deleted_for_user: { $ne: true },
    });

    if (!conversation) {
      res.status(404).json({
        success: false,
        message: "AI support conversation not found.",
      });
      return;
    }

    const target = conversation.messages.find(
      (m: any) => m.message_id === messageId,
    );
    if (!target) {
      res.status(404).json({
        success: false,
        message: "Message not found.",
      });
      return;
    }

    if (target.sender !== "user") {
      res.status(403).json({
        success: false,
        message: "You can only delete your own messages.",
      });
      return;
    }

    conversation.messages = conversation.messages.filter(
      (m: any) => m.message_id !== messageId,
    );
    await conversation.save();

    res.status(200).json({
      success: true,
      message: "Message deleted permanently.",
      deleted_message_id: messageId,
      conversation: decryptRagConversationFromStorage(conversation),
    });
  } catch (error) {
    console.error("Delete RAG message error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to delete message.",
    });
  }
}

export async function deleteRagConversation(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const sessionId = await resolveSessionId(req);
    if (!sessionId) {
      res.status(401).json({
        success: false,
        message: "Valid SafeLink session is required.",
      });
      return;
    }

    const ragConversationId = String(req.params.ragConversationId || "").trim();
    const existing = await RagConversation.findOne({
      rag_conversation_id: ragConversationId,
      session_id: sessionId,
    }).select("rag_conversation_id session_id");

    if (!existing) {
      res.status(404).json({
        success: false,
        message: "AI support conversation not found.",
      });
      return;
    }

    const runDeletion = async (mongoSession?: mongoose.ClientSession) => {
      const opts = mongoSession ? { session: mongoSession } : undefined;
      await RagConversation.deleteOne(
        {
          rag_conversation_id: ragConversationId,
          session_id: sessionId,
        },
        opts,
      );
      await Conversation.updateMany(
        {
          session_id: sessionId,
          "rag_handoff.rag_conversation_id": ragConversationId,
        },
        {
          $set: { "rag_handoff.shared_summary": "" },
        },
        opts,
      );
    };

    let dbSession: mongoose.ClientSession | null = null;
    try {
      if (
        typeof mongoose.startSession === "function" &&
        mongoose.connection?.readyState === 1
      ) {
        dbSession = await mongoose.startSession();
        await dbSession.withTransaction(async () => {
          await runDeletion(dbSession!);
        });
      } else {
        await runDeletion();
      }
    } catch (err: any) {
      const msg = String(err?.message || "");
      if (
        msg.includes("Transaction numbers are only allowed") ||
        msg.includes("replica set") ||
        msg.includes("not supported")
      ) {
        await runDeletion();
      } else {
        throw err;
      }
    } finally {
      if (dbSession) {
        await dbSession.endSession().catch(() => {});
      }
    }

    res.status(200).json({
      success: true,
      message: "Conversation deleted permanently.",
      deleted_conversation_id: ragConversationId,
    });
  } catch (error) {
    console.error("Delete RAG conversation error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to delete conversation.",
    });
  }
}

export async function chatWithRagSupport(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const sessionId = await resolveSessionId(req);
    if (!sessionId) {
      res.status(401).json({
        success: false,
        message: "Valid SafeLink session is required.",
      });
      return;
    }

    const {
      message,
      rag_conversation_id,
      preferred_language = "en",
      auto_detect_language = true,
      input_mode = "text",
      original_transcript = null,
      category_filter = "all",
    } = req.body ?? {};

    const cleanMessage =
      typeof message === "string" ? normalizeText(message).slice(0, 4000) : "";

    if (!cleanMessage) {
      res.status(400).json({
        success: false,
        message: "Please enter a message or voice transcript.",
      });
      return;
    }

    const sessionDoc = await Session.findOne({ safelink_id: sessionId })
      .select("language")
      .lean();
    const sessionLang: RagLanguage = isSupportedLanguage(sessionDoc?.language)
      ? sessionDoc!.language
      : "en";

    const detection = detectLanguage(
      cleanMessage,
      isSupportedLanguage(preferred_language) ? preferred_language : sessionLang,
    );

    const responseLanguage: RagLanguage =
      preferred_language === "auto" || auto_detect_language === true
        ? detection.confidence >= 0.68
          ? detection.language
          : isSupportedLanguage(preferred_language)
            ? preferred_language
            : sessionLang
        : isSupportedLanguage(preferred_language)
          ? preferred_language
          : sessionLang;

    const explicitConvoId =
      typeof rag_conversation_id === "string" ? rag_conversation_id.trim() : "";

    let conversation = explicitConvoId
      ? await RagConversation.findOne({
          rag_conversation_id: explicitConvoId,
          session_id: sessionId,
          deleted_for_user: { $ne: true },
        })
      : await RagConversation.findOne({
          session_id: sessionId,
          deleted_for_user: { $ne: true },
        }).sort({ updatedAt: -1 });

    if (explicitConvoId && !conversation) {
      res.status(404).json({
        success: false,
        message: "AI support conversation not found.",
      });
      return;
    }

    if (!conversation) {
      conversation = await RagConversation.create({
        rag_conversation_id: `RAG-${randomUUID()}`,
        session_id: sessionId,
        preferred_language: responseLanguage,
        auto_detect_language: Boolean(auto_detect_language),
        encryption_version: "v1",
        messages: [],
        handoffs: [],
      });
    } else {
      conversation.preferred_language = responseLanguage;
      conversation.auto_detect_language = Boolean(auto_detect_language);
    }

    const historyMessages = conversation.messages.map((m: any) => ({
      sender: m.sender,
      text: m.text
        ? decryptConversationMessageText(m.text, conversation.rag_conversation_id)
        : "",
    }));

    const catFilter: RagCategory | "all" =
      category_filter !== "all" && isValidCategory(category_filter)
        ? category_filter
        : "all";

    const vagueHelp = isVagueHelpRequest(cleanMessage);

    // Cross-lingual query translation when user writes in Amharic/Oromo/Tigrigna
    const translatedQuery = vagueHelp
      ? null
      : await translateQueryForCrossLingualRetrieval(
          cleanMessage,
          detection.language,
        );

    // Retrieve ONLY top relevant chunks from approved & active documentation
    // Skip retrieval on vague/general openings so unrelated KB topics aren't surfaced prematurely
    const retrievedChunks = vagueHelp
      ? []
      : await retrieveRelevantChunks({
          query: cleanMessage,
          translatedQuery,
          categoryFilter: catFilter,
          languageFilter: "all", // cross-lingual across all document languages
          topK: Number(process.env.RAG_TOP_K) || 3,
          minScore: Number(process.env.RAG_MIN_SCORE) || 0.34,
        });

    // Generate grounded, trauma-informed response in user's preferred language
    const llmOutcome = await generateGroundedRagResponse({
      userMessage: cleanMessage,
      preferredLanguage: responseLanguage,
      detectedLanguage: detection.language,
      historyMessages,
      retrievedChunks,
    });

    // Contextual + doc-informed + confidence-scored recommendation among the 3 advisors
    const recResult = await recommendAdvisors({
      userMessage: cleanMessage,
      historyMessages,
      retrievedChunks,
      responseLanguage,
      llmSignals: llmOutcome.llmRecommendations,
      llmImmediateDanger: llmOutcome.immediateDanger,
      llmNeedsClarification: llmOutcome.needsClarification,
      llmClarifyingQuestion: llmOutcome.clarifyingQuestion,
    });

    const userMsg = {
      message_id: randomUUID(),
      sender: "user" as const,
      input_mode: input_mode === "voice" ? ("voice" as const) : ("text" as const),
      text: cleanMessage,
      original_transcript:
        typeof original_transcript === "string" ? original_transcript : null,
      detected_language: detection.language,
      response_language: responseLanguage,
      citations: [],
      recommendations: [],
      needs_clarification: false,
      immediate_danger: recResult.immediate_danger,
      insufficient_documentation: false,
      timestamp: new Date(),
    };

    const suppressClarifyingCitations =
      vagueHelp ||
      (llmOutcome.needsClarification &&
        !llmOutcome.insufficientDocumentation &&
        llmOutcome.llmRecommendations.length === 0 &&
        recResult.recommendations.length === 0);

    const citations = suppressClarifyingCitations
      ? []
      : retrievedChunks.map((c) => ({
          documentId: c.documentId,
          title: c.documentTitle,
          sectionTitle: c.sectionTitle || "",
          pageNumber: c.pageNumber ?? null,
          category: c.category,
          language: c.language,
          chunkIndex: c.chunkIndex,
          score: c.score,
          excerpt:
            c.content.length > 260
              ? `${c.content.slice(0, 257).trim()}...`
              : c.content,
        }));

    const assistantAnswerText =
      recResult.needs_clarification &&
      recResult.clarifying_question &&
      !llmOutcome.needsClarification &&
      !llmOutcome.answer.includes(recResult.clarifying_question)
        ? `${llmOutcome.answer}\n\n${recResult.clarifying_question}`
        : llmOutcome.answer;

    const assistantMsg = {
      message_id: randomUUID(),
      sender: "assistant" as const,
      input_mode: "text" as const,
      text: assistantAnswerText,
      original_transcript: null,
      detected_language: detection.language,
      response_language: responseLanguage,
      citations,
      recommendations: recResult.recommendations.map((r) => ({
        advisor_type: r.advisor_type,
        confidence: r.confidence,
        reason: r.reason,
        matched_needs: r.matched_needs,
      })),
      needs_clarification: recResult.needs_clarification,
      immediate_danger: recResult.immediate_danger,
      insufficient_documentation: llmOutcome.insufficientDocumentation,
      timestamp: new Date(),
    };

    conversation.messages.push(
      encryptRagMessageForStorage(userMsg, conversation.rag_conversation_id),
      encryptRagMessageForStorage(assistantMsg, conversation.rag_conversation_id),
    );
    await conversation.save();

    res.status(200).json({
      success: true,
      rag_conversation_id: conversation.rag_conversation_id,
      detected_language: detection.language,
      language_confidence: detection.confidence,
      response_language: responseLanguage,
      recommendation_header:
        LOCALIZED_STRINGS[responseLanguage].recommendationHeader,
      user_message: userMsg,
      assistant_message: assistantMsg,
      citations,
      recommendations: recResult.recommendations,
      all_advisors: recResult.all_advisors,
      uncertain: recResult.uncertain,
      needs_clarification: recResult.needs_clarification,
      clarifying_question: recResult.clarifying_question,
      immediate_danger: recResult.immediate_danger,
      insufficient_documentation: llmOutcome.insufficientDocumentation,
      partial_coverage: llmOutcome.partialCoverage,
      conflicting_information: llmOutcome.conflictingInformation,
      identified_needs: recResult.identified_needs,
      llm_provider: llmOutcome.provider,
    });
  } catch (error) {
    console.error("Chat with RAG support error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to process your support request.",
    });
  }
}

export async function connectToAdvisorFromRag(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const sessionId = await resolveSessionId(req);
    if (!sessionId) {
      res.status(401).json({
        success: false,
        message: "Valid SafeLink session is required.",
      });
      return;
    }

    const ragConversationId = String(req.params.ragConversationId || "").trim();
    const {
      advisor_type,
      consent_given,
      consent_scope = "none",
      shared_summary = "",
      selected_message_ids = [],
      preferred_language,
    } = req.body ?? {};

    if (!["legal", "psychological", "medical"].includes(advisor_type)) {
      res.status(400).json({
        success: false,
        message:
          "advisor_type must be legal, psychological, or medical. SafeLink has no General Advisor.",
      });
      return;
    }

    if (consent_given !== true) {
      res.status(400).json({
        success: false,
        message:
          "Explicit user consent (consent_given: true) is required before connecting or sharing information with an advisor.",
      });
      return;
    }

    const validScope: "none" | "summary" | "selected_messages" =
      consent_scope === "summary" || consent_scope === "selected_messages"
        ? consent_scope
        : "none";

    const ragConvo = await RagConversation.findOne({
      rag_conversation_id: ragConversationId,
      session_id: sessionId,
      deleted_for_user: { $ne: true },
    });

    if (!ragConvo) {
      res.status(404).json({
        success: false,
        message: "AI support conversation not found.",
      });
      return;
    }

    const lang: RagLanguage = isSupportedLanguage(preferred_language)
      ? preferred_language
      : isSupportedLanguage(ragConvo.preferred_language)
        ? ragConvo.preferred_language
        : "en";

    let sharedMessages: Array<{ sender: string; text: string }> = [];
    if (
      validScope === "selected_messages" &&
      Array.isArray(selected_message_ids) &&
      selected_message_ids.length > 0
    ) {
      const idSet = new Set(selected_message_ids.map(String));
      sharedMessages = ragConvo.messages
        .filter((m: any) => idSet.has(m.message_id))
        .map((m: any) => ({
          sender: m.sender,
          text: m.text
            ? decryptConversationMessageText(m.text, ragConvo.rag_conversation_id)
            : "",
        }));
    }

    const summaryToShare =
      validScope !== "none" && typeof shared_summary === "string"
        ? shared_summary.trim()
        : "";

    const conversation = await createConversationRequest(
      sessionId,
      advisor_type as AdvisorType,
      lang,
      {
        rag_conversation_id: ragConvo.rag_conversation_id,
        consent_given: true,
        consent_scope: validScope,
        shared_summary: summaryToShare,
        shared_messages: sharedMessages,
      },
    );

    ragConvo.handoffs.push({
      conversation_id: conversation.conversation_id,
      advisor_type: advisor_type as AdvisorType,
      consent_given: true,
      consent_scope: validScope,
      shared_summary:
        encryptNullableString(summaryToShare, ragConvo.rag_conversation_id) ?? "",
      consented_at: new Date(),
    });
    await ragConvo.save();

    res.status(201).json({
      success: true,
      message: "Connected with human advisor with your consent.",
      conversation: sanitizeConversationForClient(conversation, "user"),
      preferred_language: lang,
      consent_scope: validScope,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unable to connect with advisor.";
    console.error("Connect to advisor from RAG error:", error);
    res.status(503).json({
      success: false,
      message,
    });
  }
}
