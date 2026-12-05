import type { AdvisorType } from "../models/Conversation";

export interface SuggestionSignal {
  tag: string;
  label: string;
  reason: string;
  relevantFor: AdvisorType[];
  patterns: RegExp[];
}

const SUGGESTION_SIGNALS: SuggestionSignal[] = [
  {
    tag: "incident_details",
    label: "Incident description",
    reason:
      "Describes what happened, which may be helpful context if you choose to share it with another advisor.",
    relevantFor: ["legal", "psychological", "medical"],
    patterns: [
      /\b(happened|incident|attack|attacked|assault|assaulted|hit|struck|slapped|pushed|choked|forced|threat|threatened|harass|harassed|abuse|abused|violence|witness)\b/i,
    ],
  },
  {
    tag: "physical_condition",
    label: "Physical condition & injuries",
    reason:
      "Mentions physical symptoms or injuries that you may choose to reference when seeking support.",
    relevantFor: ["legal", "medical", "psychological"],
    patterns: [
      /\b(injury|injured|injuries|pain|hurt|bruise|bruises|bleed|bleeding|wound|fracture|broken|swelling|swollen|scar|burn|concussion|dizzy|symptom|symptoms)\b/i,
    ],
  },
  {
    tag: "incident_timing",
    label: "Date, time, or location",
    reason:
      "Includes timing or location details that can help avoid repeating timelines if you choose to share them.",
    relevantFor: ["legal", "medical"],
    patterns: [
      /\b(yesterday|today|last night|last week|last month|days? ago|weeks? ago|months? ago|morning|evening|midnight|at home|at work|on \w+day)\b/i,
      /\b\d{1,2}[/-]\d{1,2}([/-]\d{2,4})?\b/,
      /\b\d{1,2}\s?(am|pm)\b/i,
    ],
  },
  {
    tag: "medical_treatment",
    label: "Medical care & documentation",
    reason:
      "Mentions medical care, exams, or treatment received, which you can choose to share without exposing your full medical chat.",
    relevantFor: ["legal", "psychological"],
    patterns: [
      /\b(doctor|nurse|clinic|hospital|emergency|treated|treatment|medication|medicine|prescription|x-?ray|scan|stitches|examined|examination|medical report|checkup)\b/i,
    ],
  },
  {
    tag: "safety_context",
    label: "Safety & protection context",
    reason:
      "Mentions safety concerns or steps already taken, which may help another advisor support you.",
    relevantFor: ["legal", "psychological"],
    patterns: [
      /\b(police|officer|court|restraining|protection order|unsafe|afraid|scared|shelter|lock|locks|stalking|following|evidence|photo|photos)\b/i,
    ],
  },
];

export interface AnalyzedMessageInput {
  message_id: string;
  conversation_id: string;
  advisor_id: string;
  advisor_type: AdvisorType;
  sender: "user" | "advisor";
  type?: string;
  text: string;
  timestamp: Date | string;
  deleted?: boolean;
  deleted_for_user?: boolean;
  deleted_for_everyone?: boolean;
  exclude_from_shared_context?: boolean;
}

export interface SuggestedInformationItem {
  message_id: string;
  source_conversation_id: string;
  source_advisor_id: string;
  source_advisor_type: AdvisorType;
  sender: "user" | "advisor";
  suggested_text: string;
  timestamp: Date | string;
  suggestion_tags: string[];
  category_labels: string[];
  reason: string;
  already_saved: boolean;
}

export function buildSmartSuggestionsFromMessages(
  messages: AnalyzedMessageInput[],
  options: {
    targetAdvisorType?: AdvisorType;
    savedMessageIds?: Set<string>;
  } = {},
): SuggestedInformationItem[] {
  const { targetAdvisorType, savedMessageIds = new Set<string>() } = options;
  const results: SuggestedInformationItem[] = [];

  for (const msg of messages) {
    if (
      msg.deleted ||
      msg.deleted_for_user ||
      msg.deleted_for_everyone ||
      msg.exclude_from_shared_context ||
      msg.type === "audio"
    ) {
      continue;
    }

    const cleanText = typeof msg.text === "string" ? msg.text.trim() : "";
    if (cleanText.length < 12) continue;

    // Skip system-style shared handoff banners so we don't re-suggest already-shared blocks.
    if (
      cleanText.startsWith("Shared Information from Previous Advisor") ||
      cleanText.startsWith("[Shared with consent from SafeLink")
    ) {
      continue;
    }

    const matchedSignals = SUGGESTION_SIGNALS.filter((signal) => {
      if (
        targetAdvisorType &&
        !signal.relevantFor.includes(targetAdvisorType)
      ) {
        return false;
      }
      return signal.patterns.some((rx) => rx.test(cleanText));
    });

    if (matchedSignals.length === 0) continue;

    // Prefer user-authored statements unless advisor summarized factual care/follow-up clearly.
    const tags = matchedSignals.map((s) => s.tag);
    const labels = matchedSignals.map((s) => s.label);
    const primaryReason = matchedSignals[0].reason;

    results.push({
      message_id: msg.message_id,
      source_conversation_id: msg.conversation_id,
      source_advisor_id: msg.advisor_id,
      source_advisor_type: msg.advisor_type,
      sender: msg.sender,
      suggested_text: cleanText,
      timestamp: msg.timestamp,
      suggestion_tags: tags,
      category_labels: labels,
      reason: `${primaryReason} Review, edit, or skip before saving—nothing is shared automatically.`,
      already_saved: savedMessageIds.has(msg.message_id),
    });
  }

  return results;
}
