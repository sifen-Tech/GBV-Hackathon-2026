import {
  decryptEnvelope,
  decryptJson,
  decryptNullableString,
  decryptString,
  encryptJson,
  encryptNullableString,
  encryptString,
  isEncryptedEnvelope,
  isEncryptedString,
} from "./encryptionService";
import type {
  ConfidentialGender,
  ISafeContactPreferences,
} from "../../models/ConfidentialProfile";
import type {
  IRecommendation,
  IRagHandoffContext,
  ISharedAdvisorContext,
} from "../../models/Conversation";

export function encryptConversationMessageText(
  text: string,
  conversationId: string,
): string {
  if (!text) return "";
  return encryptString(text, conversationId);
}

export function decryptConversationMessageText(
  stored: string,
  conversationId: string,
): string {
  if (!stored) return "";
  try {
    return decryptString(stored, { aad: conversationId });
  } catch {
    // Fallback without AAD in case a record was encrypted before AAD binding
    return decryptString(stored);
  }
}

export function encryptRecommendation(
  rec: IRecommendation | null | undefined,
  conversationId: string,
): IRecommendation | null {
  if (!rec) return null;
  return {
    facility_id: rec.facility_id,
    facility_name: rec.facility_name
      ? encryptString(rec.facility_name, conversationId)
      : "",
    location: rec.location ? encryptString(rec.location, conversationId) : "",
    contact: rec.contact ? encryptString(rec.contact, conversationId) : "",
    notes: rec.notes ? encryptString(rec.notes, conversationId) : "",
  };
}

export function decryptRecommendation(
  rec: IRecommendation | null | undefined,
  conversationId: string,
): IRecommendation | null {
  if (!rec) return null;
  return {
    facility_id: rec.facility_id,
    facility_name: rec.facility_name
      ? decryptConversationMessageText(rec.facility_name, conversationId)
      : "",
    location: rec.location
      ? decryptConversationMessageText(rec.location, conversationId)
      : "",
    contact: rec.contact
      ? decryptConversationMessageText(rec.contact, conversationId)
      : "",
    notes: rec.notes
      ? decryptConversationMessageText(rec.notes, conversationId)
      : "",
  };
}

export function encryptRagHandoff(
  handoff: IRagHandoffContext | null | undefined,
  conversationId: string,
): IRagHandoffContext | null {
  if (!handoff) return null;
  return {
    rag_conversation_id: handoff.rag_conversation_id,
    consent_given: handoff.consent_given,
    consented_at: handoff.consented_at,
    consent_scope: handoff.consent_scope,
    shared_summary:
      encryptNullableString(handoff.shared_summary ?? "", conversationId) ?? "",
  };
}

export function decryptRagHandoff(
  handoff: IRagHandoffContext | null | undefined,
  conversationId: string,
): IRagHandoffContext | null {
  if (!handoff) return null;
  const raw = handoff.shared_summary ?? "";
  let decrypted = "";
  if (raw) {
    try {
      decrypted = decryptNullableString(raw, { aad: conversationId }) ?? "";
    } catch {
      decrypted = decryptNullableString(raw) ?? "";
    }
  }
  return {
    rag_conversation_id: handoff.rag_conversation_id,
    consent_given: handoff.consent_given,
    consented_at: handoff.consented_at,
    consent_scope: handoff.consent_scope,
    shared_summary: decrypted,
  };
}

export function decryptSharedAdvisorContexts(
  contexts: ISharedAdvisorContext[] | null | undefined,
  conversationId: string,
): ISharedAdvisorContext[] {
  if (!Array.isArray(contexts) || contexts.length === 0) return [];
  return contexts.map((ctx) => ({
    share_id: ctx.share_id,
    source_advisor_types: Array.isArray(ctx.source_advisor_types)
      ? ctx.source_advisor_types
      : [],
    selected_information_ids: Array.isArray(ctx.selected_information_ids)
      ? ctx.selected_information_ids
      : [],
    shared_content: ctx.shared_content
      ? decryptConversationMessageText(ctx.shared_content, conversationId)
      : "",
    user_consent: Boolean(ctx.user_consent),
    shared_at: ctx.shared_at,
  }));
}

export function encryptRagMessageForStorage(
  msg: any,
  ragConversationId: string,
) {
  return {
    ...msg,
    text: msg.text ? encryptString(msg.text, ragConversationId) : "",
    original_transcript: encryptNullableString(
      msg.original_transcript ?? null,
      ragConversationId,
    ),
    citations: Array.isArray(msg.citations)
      ? msg.citations.map((c: any) => ({
          ...c,
          excerpt: c.excerpt ? encryptString(c.excerpt, ragConversationId) : "",
        }))
      : [],
    recommendations: Array.isArray(msg.recommendations)
      ? msg.recommendations.map((r: any) => ({
          ...r,
          reason: r.reason ? encryptString(r.reason, ragConversationId) : "",
        }))
      : [],
  };
}

export function decryptRagMessageFromStorage(
  rawMsg: any,
  ragConversationId: string,
) {
  const msg =
    typeof rawMsg?.toObject === "function" ? rawMsg.toObject() : { ...rawMsg };
  return {
    ...msg,
    text: msg.text
      ? decryptConversationMessageText(msg.text, ragConversationId)
      : "",
    original_transcript: msg.original_transcript
      ? decryptNullableString(msg.original_transcript, {
          aad: ragConversationId,
        })
      : null,
    citations: Array.isArray(msg.citations)
      ? msg.citations.map((c: any) => ({
          ...c,
          excerpt: c.excerpt
            ? decryptConversationMessageText(c.excerpt, ragConversationId)
            : "",
        }))
      : [],
    recommendations: Array.isArray(msg.recommendations)
      ? msg.recommendations.map((r: any) => ({
          ...r,
          reason: r.reason
            ? decryptConversationMessageText(r.reason, ragConversationId)
            : "",
        }))
      : [],
  };
}

export function decryptRagConversationFromStorage(rawConvo: any) {
  if (!rawConvo) return null;
  const convo =
    typeof rawConvo.toObject === "function"
      ? rawConvo.toObject()
      : { ...rawConvo };
  const id = String(convo.rag_conversation_id || "");

  return {
    ...convo,
    messages: Array.isArray(convo.messages)
      ? convo.messages.map((m: any) => decryptRagMessageFromStorage(m, id))
      : [],
    handoffs: Array.isArray(convo.handoffs)
      ? convo.handoffs.map((h: any) => ({
          ...h,
          shared_summary: h.shared_summary
            ? decryptConversationMessageText(h.shared_summary, id)
            : "",
        }))
      : [],
  };
}

export interface ConfidentialDetailsPayload {
  age: number | null;
  gender: ConfidentialGender;
  safe_contact_preferences: ISafeContactPreferences;
}

export function encryptConfidentialDetails(
  details: ConfidentialDetailsPayload,
  safelinkId: string,
) {
  return encryptJson(details, safelinkId);
}

export function decryptConfidentialProfileFields(rawProfile: any): {
  safelink_id: string;
  name: string;
  age: number | null;
  gender: ConfidentialGender;
  phone: string | null;
  phone_verified: boolean;
  email: string | null;
  email_verified: boolean;
  preferred_language: "en" | "am" | "om" | "ti";
  safe_contact_preferences: ISafeContactPreferences;
} {
  const safelinkId = String(rawProfile.safelink_id || "");
  const name = rawProfile.name
    ? decryptConversationMessageText(rawProfile.name, safelinkId)
    : "";
  const phone = rawProfile.phone
    ? decryptNullableString(rawProfile.phone, { aad: safelinkId })
    : null;
  const email = rawProfile.email
    ? decryptNullableString(rawProfile.email, { aad: safelinkId })
    : null;

  let age: number | null = rawProfile.age ?? null;
  let gender: ConfidentialGender = rawProfile.gender ?? "prefer_not_to_say";
  let safe_contact_preferences: ISafeContactPreferences = {
    preferred_method:
      rawProfile.safe_contact_preferences?.preferred_method ?? "in_app_only",
    safe_to_call: Boolean(rawProfile.safe_contact_preferences?.safe_to_call),
    safe_to_leave_message: Boolean(
      rawProfile.safe_contact_preferences?.safe_to_leave_message,
    ),
    do_not_contact: Boolean(rawProfile.safe_contact_preferences?.do_not_contact),
  };

  if (isEncryptedEnvelope(rawProfile.encrypted_details)) {
    const details = decryptJson<ConfidentialDetailsPayload>(
      rawProfile.encrypted_details,
      safelinkId,
    );
    age = details.age ?? null;
    gender = details.gender ?? "prefer_not_to_say";
    safe_contact_preferences = {
      preferred_method:
        details.safe_contact_preferences?.preferred_method ?? "in_app_only",
      safe_to_call: Boolean(details.safe_contact_preferences?.safe_to_call),
      safe_to_leave_message: Boolean(
        details.safe_contact_preferences?.safe_to_leave_message,
      ),
      do_not_contact: Boolean(
        details.safe_contact_preferences?.do_not_contact,
      ),
    };
  } else if (isEncryptedString(rawProfile.encrypted_details)) {
    const parsed = JSON.parse(
      decryptEnvelope(
        (() => {
          const [, v, iv, tag, ct] = rawProfile.encrypted_details.split(":");
          return { v, iv, tag, ct };
        })(),
        safelinkId,
      ),
    ) as ConfidentialDetailsPayload;
    age = parsed.age ?? null;
    gender = parsed.gender ?? "prefer_not_to_say";
    safe_contact_preferences = parsed.safe_contact_preferences;
  }

  return {
    safelink_id: safelinkId,
    name,
    age,
    gender,
    phone,
    phone_verified: Boolean(rawProfile.phone_verified),
    email,
    email_verified: Boolean(rawProfile.email_verified),
    preferred_language: rawProfile.preferred_language ?? "en",
    safe_contact_preferences,
  };
}
