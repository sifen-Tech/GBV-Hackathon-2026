import type { AdvisorType } from "../../models/Advisor";
import type { RagCategory, RagLanguage } from "../../models/RagDocument";

export type { AdvisorType, RagCategory, RagLanguage };

export const SUPPORTED_LANGUAGES: RagLanguage[] = ["en", "am", "om", "ti"];

export const LANGUAGE_LABELS: Record<RagLanguage, string> = {
  en: "English",
  am: "Amharic (አማርኛ)",
  om: "Afaan Oromo",
  ti: "Tigrigna (ትግርኛ)",
};

export interface LanguageDetectionResult {
  language: RagLanguage;
  confidence: number;
  script: "ethiopic" | "latin" | "mixed";
}

// Characters far more characteristic of Tigrigna than Amharic
const TIGRIGNA_CHAR_REGEX = /[ቐቑቒቓቔቕቖቘቚቛቜቝዀዂዃዄዅ]/g;

const TIGRIGNA_MARKERS = [
  "ኣብ",
  "ናይ",
  "ከም",
  "እዩ",
  "እያ",
  "እዮም",
  "ዘሎ",
  "ዝኾነ",
  "ብዛዕባ",
  "ሓገዝ",
  "ሓደጋ",
  "ሕጊ",
  "ሕክምና",
  "ስነ-ልቦና",
  "ጥዕና",
  "ኣማኻሪ",
  "ምስ",
  "ናብ",
  "ካብ",
  "ከመይ",
  "እንታይ",
  "ንኽ",
  "ኣለኒ",
  "ይስምዓኒ",
  "ፈተነ",
  "ጥቕዓት",
  "ጸገም",
  "መሰል",
  "ፖሊስ",
  "ሆስፒታል",
  "ደገፍ",
  "ብሓቂ",
  "ተቐዳሚ",
];

const AMHARIC_MARKERS = [
  "ነው",
  "ናት",
  "ላይ",
  "ውስጥ",
  "እና",
  "የሚ",
  "አለ",
  "አለኝ",
  "ሆነ",
  "ወደ",
  "ከ",
  "ለ",
  "ስለ",
  "እርዳታ",
  "አደጋ",
  "ሕግ",
  "ህግ",
  "ሕክምና",
  "ህክምና",
  "ሥነ",
  "ስነ",
  "ልቦና",
  "አማካሪ",
  "ምን",
  "እንዴት",
  "ይሰማኛል",
  "ጥቃት",
  "ችግር",
  "መብት",
  "ድጋፍ",
  "ፍርድ",
  "ቤት",
  "ሐኪም",
  "ሀኪም",
  "ጨንቆኛል",
  "ፈርቻለሁ",
];

const OROMO_MARKERS = [
  "fi",
  "akka",
  "irra",
  "irratti",
  "keessa",
  "keessatti",
  "kan",
  "ykn",
  "yoo",
  "waan",
  "isaan",
  "isin",
  "ani",
  "koo",
  "keenya",
  "gargaarsa",
  "deeggarsa",
  "seera",
  "seeraa",
  "mirga",
  "fayyaa",
  "yaala",
  "yaalaa",
  "hospitaala",
  "xiinsammuu",
  "miira",
  "akkasumas",
  "danda",
  "qaba",
  "qabda",
  "jira",
  "miti",
  "maal",
  "eessa",
  "yoom",
  "akkam",
  "balaa",
  "hatattamaa",
  "poolisii",
  "gorsaa",
  "miidhaa",
  "sodaa",
  "gadda",
  "barbaada",
  "barbaadda",
  "dhukkuba",
  "rakkoo",
  "nageenya",
];

const ENGLISH_MARKERS = [
  "the",
  "and",
  "for",
  "with",
  "help",
  "support",
  "need",
  "want",
  "what",
  "how",
  "where",
  "when",
  "please",
  "legal",
  "medical",
  "doctor",
  "hospital",
  "police",
  "report",
  "counselor",
  "psychological",
  "mental",
  "scared",
  "afraid",
  "unsafe",
  "danger",
  "emergency",
  "rights",
  "lawyer",
  "injury",
  "pain",
  "feel",
  "feeling",
  "trauma",
  "stress",
  "anxious",
  "violence",
  "assault",
  "abuse",
  "can",
  "could",
  "should",
  "would",
  "this",
  "that",
  "from",
  "have",
];

export function isSupportedLanguage(lang: unknown): lang is RagLanguage {
  return (
    lang === "en" || lang === "am" || lang === "om" || lang === "ti"
  );
}

export function normalizeText(raw: string): string {
  return raw
    .normalize("NFC")
    .replace(/\u0000/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function detectLanguage(
  rawText: string,
  fallback: RagLanguage = "en",
): LanguageDetectionResult {
  const text = normalizeText(rawText);
  if (!text) {
    return { language: fallback, confidence: 0.25, script: "latin" };
  }

  const ethiopicChars = (text.match(/[\u1200-\u137F]/g) || []).length;
  const latinChars = (text.match(/[A-Za-z]/g) || []).length;
  const totalAlpha = ethiopicChars + latinChars;

  if (totalAlpha === 0) {
    return { language: fallback, confidence: 0.25, script: "latin" };
  }

  const script: "ethiopic" | "latin" | "mixed" =
    ethiopicChars > 0 && latinChars > 0 && ethiopicChars / totalAlpha > 0.15 && latinChars / totalAlpha > 0.15
      ? "mixed"
      : ethiopicChars >= latinChars
        ? "ethiopic"
        : "latin";

  if (ethiopicChars >= latinChars) {
    let tiScore = (text.match(TIGRIGNA_CHAR_REGEX) || []).length * 3;
    let amScore = 0;

    for (const marker of TIGRIGNA_MARKERS) {
      if (text.includes(marker)) {
        tiScore += 2;
      }
    }
    for (const marker of AMHARIC_MARKERS) {
      if (text.includes(marker)) {
        amScore += 2;
      }
    }

    // Common Amharic verbal/prepositional endings when markers tie
    if (/(?:ነው|ናቸው|አለሁ|ኛል|ዋል|ቸዋል)\b/u.test(text)) amScore += 2;
    if (/(?:እዩ|እያ|እዮም|ኣሎ|ኣለኹ|ኒ|ካብ|ኣብ)\b/u.test(text)) tiScore += 2;

    if (tiScore === 0 && amScore === 0) {
      const preferred = fallback === "ti" ? "ti" : "am";
      return { language: preferred, confidence: 0.55, script };
    }

    if (tiScore > amScore) {
      const gap = tiScore - amScore;
      return {
        language: "ti",
        confidence: Math.min(0.96, 0.65 + gap * 0.06),
        script,
      };
    }

    const gap = amScore - tiScore;
    return {
      language: "am",
      confidence: Math.min(0.96, 0.65 + gap * 0.06),
      script,
    };
  }

  // Latin script: Afaan Oromo vs English
  const lower = text.toLowerCase();
  const tokens = lower.split(/[^a-z']+/).filter(Boolean);
  let omScore = 0;
  let enScore = 0;

  for (const token of tokens) {
    if (OROMO_MARKERS.includes(token)) omScore += 3;
    if (ENGLISH_MARKERS.includes(token)) enScore += 2;
    // Double vowels & glottal apostrophes are strong Oromo orthography signals
    if (/(aa|ee|ii|oo|uu)/.test(token)) omScore += 1.5;
    if (/'[a-z]/.test(token) && !/(n't|'s|'m|'re|'ve|'ll|'d)$/.test(token)) {
      omScore += 2;
    }
  }

  if (omScore === 0 && enScore === 0) {
    const preferred = fallback === "om" ? "om" : "en";
    return { language: preferred, confidence: 0.5, script };
  }

  if (omScore > enScore) {
    return {
      language: "om",
      confidence: Math.min(0.96, 0.6 + (omScore - enScore) * 0.05),
      script,
    };
  }

  return {
    language: "en",
    confidence: Math.min(0.96, 0.6 + (enScore - omScore) * 0.05),
    script,
  };
}

export interface SemanticConcept {
  id: string;
  advisorTargets: AdvisorType[];
  category: RagCategory;
  terms: Record<RagLanguage, string[]>;
}

export const DOMAIN_CONCEPTS: SemanticConcept[] = [
  {
    id: "legal_rights_reporting",
    advisorTargets: ["legal"],
    category: "legal",
    terms: {
      en: [
        "legal", "law", "lawyer", "attorney", "rights", "report", "reporting",
        "police", "court", "justice", "protection order", "restraining order",
        "custody", "divorce", "evidence", "prosecution", "complaint", "case",
        "arrest", "criminal", "statute", "legal aid", "free legal", "advocate",
      ],
      am: [
        "ሕግ", "ህግ", "ጠበቃ", "መብት", "ፖሊስ", "ፍርድ", "ፍርድ ቤት", "ፍትህ",
        "ክስ", "ማመልከቻ", "ጥበቃ", "ሪፖርት", "ማስረጃ", "ምስክር", "ወንጀል",
        "የሕግ ድጋፍ", "የህግ እርዳታ", "ፍቺ", "የሕግ አማካሪ",
      ],
      om: [
        "seera", "seeraa", "abukaatoo", "mirga", "poolisii", "mana murtii",
        "haqa", "himannaa", "eegumsa", "ragaa", "yakka", "gargaarsa seeraa",
        "gorsa seeraa", "gabaasuu", "wal hiikuu",
      ],
      ti: [
        "ሕጊ", "ጠበቓ", "መሰል", "ፖሊስ", "ቤት ፍርዲ", "ፍትሒ", "ክሲ", "ምስክር",
        "ሓለዋ", "መርትዖ", "ገበን", "ናይ ሕጊ ሓገዝ", "ናይ ሕጊ ደገፍ", "ኣማኻሪ ሕጊ",
      ],
    },
  },
  {
    id: "medical_care_injury",
    advisorTargets: ["medical"],
    category: "medical",
    terms: {
      en: [
        "medical", "medical care", "medical support", "doctor", "nurse", "clinic", "hospital",
        "health", "healthcare", "injury", "injuries", "injured", "wound", "wounds", "bleeding",
        "pain", "bruise", "bruises", "fracture", "hurt", "exam", "examination", "treatment",
        "medicine", "medication", "pep", "hiv", "sti", "std", "pregnancy",
        "emergency contraception", "forensic", "infection", "fever", "physical", "checkup",
        "first aid", "pregnant",
      ],
      am: [
        "ሕክምና", "ህክምና", "ሐኪም", "ሀኪም", "ነርስ", "ክሊኒክ", "ሆስፒታል", "ጤና",
        "ጉዳት", "ቁስል", "ደም", "ህመም", "ሕመም", "ምርመራ", "መድሃኒት", "መድኃኒት",
        "እርግዝና", "ኤችአይቪ", "ኢንፌክሽን", "የሕክምና ድጋፍ", "አካላዊ",
      ],
      om: [
        "yaala", "yaalaa", "ogeessa fayyaa", "doktora", "kilinika", "hospitaala",
        "fayyaa", "miidhaa qaamaa", "madaa", "dhiiga", "dhukkubbii", "qorannoo",
        "qoricha", "ulfa", "hiv", "infeekshinii", "gargaarsa yaalaa",
      ],
      ti: [
        "ሕክምና", "ሓኪም", "ነርስ", "ክሊኒክ", "ሆስፒታል", "ጥዕና", "መጉዳእቲ",
        "ቁስሊ", "ደም", "ቃንዛ", "ምርመራ", "መድሓኒት", "ጥንሲ", "ኤችኣይቪ",
        "ረኽሲ", "ናይ ሕክምና ደገፍ", "ኣካላዊ",
      ],
    },
  },
  {
    id: "psychological_trauma_support",
    advisorTargets: ["psychological"],
    category: "psychological",
    terms: {
      en: [
        "psychological", "mental", "mental health", "emotional", "counseling",
        "counselor", "therapist", "therapy", "trauma", "traumatized", "traumatic",
        "ptsd", "depression", "depressed", "anxiety", "anxious", "panic", "fear",
        "scared", "afraid", "terrified", "stressed", "stress", "overwhelmed",
        "nightmare", "nightmares", "sleep", "insomnia", "grief", "shame", "guilt",
        "lonely", "crying", "coping", "self-harm", "suicidal", "hopeless", "sad",
        "distress", "distressed", "flashback", "supportive listening",
      ],
      am: [
        "ሥነ-ልቦና", "ስነ-ልቦና", "ስነ ልቦና", "ሥነ ልቦና", "አእምሮ", "ስሜት", "ጭንቀት",
        "ድብርት", "ፍርሃት", "ድንጋጤ", "ትራውማ", "ምክር", "መረጋጋት", "እንቅልፍ",
        "ሐዘን", "ሀዘን", "ብቸኝነት", "ተስፋ መቁረጥ", "ማልቀስ", "ራስን መጉዳት",
        "ጨንቆኛል", "ፈርቻለሁ", "የስነ ልቦና ድጋፍ",
      ],
      om: [
        "xiinsammuu", "sammuu", "miira", "dhiphina", "yaaddoo", "sodaa",
        "naasuu", "gadda", "gorsa", "tasgabbii", "hirriba", "kophummaa",
        "abdii kutachuu", "boo'uu", "of miidhuu", "deeggarsa xiinsammuu",
      ],
      ti: [
        "ስነ-ልቦና", "ስነ ልቦና", "ኣእምሮ", "ስምዒት", "ጭንቀት", "ድብርት", "ፍርሒ",
        "ስንባደ", "ስቓይ", "ምኽሪ", "ምርግጋእ", "ድቃስ", "ሓዘን", "ብሕትውና",
        "ተስፋ ምቑራጽ", "ምብካይ", "ነብስኻ ምጉዳእ", "ይስምዓኒ", "ናይ ስነ-ልቦና ደገፍ",
      ],
    },
  },
  {
    id: "violence_abuse_multi_need",
    advisorTargets: ["medical", "psychological", "legal"],
    category: "safety",
    terms: {
      en: [
        "sexual assault", "rape", "domestic violence", "intimate partner violence",
        "physical violence", "beaten", "hit me", "attacked", "abused", "harassment",
        "forced", "strangled", "choked", "threatened my life", "gbv",
      ],
      am: [
        "ጾታዊ ጥቃት", "አስገድዶ መድፈር", "የቤት ውስጥ ጥቃት", "ድብደባ", "መታኝ", "ደበደበኝ",
        "ጥቃት", "ማስፈራራት", "ትንኮሳ", "ገደለኝ", "አነቀኝ",
      ],
      om: [
        "miidhaa saalaa", "dirqiin gudeeduu", "miidhaa maatii", "reebicha",
        "na reebe", "haleellaa", "doorsisa", "hacuuccaa", "saaxilamuu",
      ],
      ti: [
        "ጾታዊ ጥቕዓት", "ብሓይሊ ምዕማጽ", "ናይ ገዛ ጥቕዓት", "ምቕጥቃጥ", "ሃሪሙኒ",
        "ጥቕዓት", "ምፍርራሕ", "መጥቃዕቲ", "ሓኒቑኒ",
      ],
    },
  },
  {
    id: "immediate_danger_emergency",
    advisorTargets: ["medical", "legal", "psychological"],
    category: "safety",
    terms: {
      en: [
        "immediate danger", "in danger right now", "emergency", "right now",
        "he is here", "following me", "going to kill", "kill me", "weapon",
        "knife", "gun", "bleeding heavily", "unconscious", "kill myself",
        "end my life", "suicide", "not safe right now", "urgent help", "trapped",
      ],
      am: [
        "አሁን አደጋ", "አደጋ ላይ ነኝ", "ድንገተኛ", "ሊገድለኝ", "እየተከተለኝ", "ቢላዋ",
        "ሽጉጥ", "ራሴን ማጥፋት", "ህይወቴን ማጥፋት", "ደም እየፈሰሰኝ", "አስቸኳይ",
      ],
      om: [
        "balaa irra jira", "amma balaa", "hatattamaa", "na ajjeesuuf",
        "duukaa bu'aa jira", "haaduu", "qawwee", "of ajjeesuu", "dhiigni dhangala'aa",
      ],
      ti: [
        "ሕጂ ሓደጋ", "ኣብ ሓደጋ ኣለኹ", "ህጹጽ", "ክቐትለኒ", "ይስዕበኒ ኣሎ", "ካራ",
        "ሽጉጥ", "ነብሰይ ምጥፋእ", "ብዙሕ ደም", "ህይወተይ",
      ],
    },
  },
  {
    id: "shelter_safety_planning",
    advisorTargets: ["legal", "psychological"],
    category: "safety",
    terms: {
      en: [
        "shelter", "safe house", "safe place", "escape", "leave home",
        "safety plan", "hide", "protection", "relocate", "hotline",
      ],
      am: [
        "መጠለያ", "ደህንነቱ የተጠበቀ ቦታ", "ማምለጥ", "የደህንነት እቅድ", "መደበቅ", "ጥበቃ",
      ],
      om: [
        "iddoo qubsumaa", "bakka nageenyaa", "baqachuu", "karoora nageenyaa", "eegumsa",
      ],
      ti: [
        "መዕቆቢ", "ውሑስ ቦታ", "ምህዳም", "መደብ ድሕነት", "ሓለዋ",
      ],
    },
  },
];

export function extractSemanticConcepts(text: string): {
  conceptIds: string[];
  expandedQueryTerms: string[];
  advisorSignals: Record<AdvisorType, number>;
  immediateDangerSignals: number;
} {
  const lower = text.toLowerCase();
  const conceptIds: string[] = [];
  const expandedTerms = new Set<string>();
  const advisorSignals: Record<AdvisorType, number> = {
    legal: 0,
    psychological: 0,
    medical: 0,
  };
  let immediateDangerSignals = 0;

  for (const concept of DOMAIN_CONCEPTS) {
    let hitCount = 0;
    for (const lang of SUPPORTED_LANGUAGES) {
      for (const term of concept.terms[lang]) {
        const needle = term.toLowerCase();
        const isAsciiSingleWord = /^[a-z0-9-]+$/i.test(needle);
        const matched = isAsciiSingleWord
          ? new RegExp(
              `(?:^|[^a-z0-9])${needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:$|[^a-z0-9])`,
              "i",
            ).test(lower)
          : lower.includes(needle);
        if (matched) {
          hitCount += 1;
        }
      }
    }

    if (hitCount > 0) {
      conceptIds.push(concept.id);
      for (const target of concept.advisorTargets) {
        advisorSignals[target] += hitCount;
      }
      if (concept.id === "immediate_danger_emergency") {
        immediateDangerSignals += hitCount;
      }
      // Expand into all 4 languages so cross-lingual embeddings & lexical fallback match docs in any language
      for (const lang of SUPPORTED_LANGUAGES) {
        for (const t of concept.terms[lang].slice(0, 6)) {
          expandedTerms.add(t);
        }
      }
    }
  }

  return {
    conceptIds,
    expandedQueryTerms: Array.from(expandedTerms),
    advisorSignals,
    immediateDangerSignals,
  };
}

export function classifyDocumentCategory(text: string): RagCategory {
  const { advisorSignals, immediateDangerSignals, conceptIds } =
    extractSemanticConcepts(text);

  if (
    immediateDangerSignals >= 2 ||
    conceptIds.includes("shelter_safety_planning")
  ) {
    if (
      advisorSignals.legal <= 2 &&
      advisorSignals.medical <= 2 &&
      advisorSignals.psychological <= 2
    ) {
      return "safety";
    }
  }

  const ranked = (["legal", "medical", "psychological"] as AdvisorType[])
    .map((type) => ({ type, score: advisorSignals[type] }))
    .sort((a, b) => b.score - a.score);

  if (ranked[0].score > 0) {
    // If safety is clearly dominant without a single specific specialty
    if (
      conceptIds.includes("shelter_safety_planning") &&
      ranked[0].score < 3
    ) {
      return "safety";
    }
    return ranked[0].type;
  }

  return "general_support";
}

const VAGUE_HELP_ANCHORS = new Set([
  // English
  "help", "support", "assist", "assistance", "aid", "advice", "guidance",
  "problem", "problems", "issue", "issues", "trouble", "situation",
  "question", "questions", "hi", "hello", "hey", "greetings",
  "morning", "afternoon", "evening", "talk", "speak", "start", "begin",
  // Amharic
  "እርዳታ", "ድጋፍ", "ችግር", "ጉዳይ", "ጥያቄ", "ሰላም", "ጤና", "ልትረዳኝ", "ልትረጂኝ", "ልትረዱኝ",
  // Afaan Oromo
  "gargaarsa", "deeggarsa", "rakkoo", "rakkoon", "gaaffii", "akkam", "nagaa",
  "gargaaruu", "gargaaraa", "dubbachuu",
  // Tigrigna
  "ሓገዝ", "ደገፍ", "ጸገም", "ጉዳይ", "ሕቶ", "ከመይ", "ክትሕግዘኒ", "ክትሕግዝኒ", "ክትሕግዙኒ",
]);

const VAGUE_HELP_TOKENS = new Set([
  ...VAGUE_HELP_ANCHORS,
  // English conversational & generic words (no specialty/entity/topic terms)
  "i", "me", "my", "myself", "im", "i'm", "ive", "i've", "id", "i'd",
  "you", "your", "we", "us", "someone", "anyone", "somebody", "anybody",
  "something", "anything", "good", "please", "pls", "thanks", "thank",
  "ok", "okay", "yes", "um", "uh", "a", "an", "the", "some", "any",
  "this", "that", "it", "there", "here", "to", "for", "with", "of",
  "in", "on", "about", "through", "and", "or", "but", "just", "really",
  "very", "so", "can", "could", "would", "will", "may", "might", "do",
  "does", "did", "don't", "dont", "cant", "can't", "am", "is", "are",
  "was", "were", "be", "have", "has", "had", "having", "need", "needs",
  "want", "get", "got", "give", "ask", "tell", "know", "understand",
  "what", "where", "how", "if", "whether", "not", "no", "sure",
  "confused", "lost", "unsure", "happened", "going", "hard", "difficult",
  "time", "need", "needed",
  // Amharic generic tokens
  "ይስጥልኝ", "እፈልጋለሁ", "ያስፈልገኛል", "ትችላለህ", "ትችያለሽ", "ትችላላችሁ",
  "እባክዎ", "እባክህ", "እባክሽ", "አለብኝ", "አለኝ", "ነገር", "አጋጥሞኛል",
  "ምን", "ማድረግ", "እንዳለብኝ", "አላውቅም", "እኔ", "ነኝ", "የሆነ", "ትንሽ", "መናገር",
  // Afaan Oromo generic tokens
  "barbaada", "nan", "na", "dandeessaa", "dandeessu", "maaloo", "qaba",
  "jira", "mudate", "maal", "akkan", "godhu", "hin", "beeku", "ani",
  "waan", "tokko", "xiqqoo",
  // Tigrigna generic tokens
  "እደሊ", "ኣለኹ", "ትኽእል", "ትኽእሊ", "ትኽእሉ", "ዶ", "በጃኻ", "በጃኺ",
  "በጃኹም", "ኣለኒ", "ኣሎኒ", "ነገር", "ኣጋጢሙኒ", "እንታይ", "ክገብር", "ከም",
  "ዘለኒ", "ኣይፈልጥን", "ኣነ", "ዝኾነ",
]);

/**
 * Returns true only for vague/general openings or broad requests for help
 * (e.g., "Can I get help?", "I need help.", "I have a problem.") that contain
 * no specific domain/danger signals and no concrete topic/entity words.
 */
export function isVagueHelpRequest(rawText: string): boolean {
  const text = normalizeText(rawText).toLowerCase();
  if (!text) return false;

  const concepts = extractSemanticConcepts(text);
  if (concepts.immediateDangerSignals > 0 || concepts.conceptIds.length > 0) {
    return false;
  }

  const tokens = text.split(/[^\p{L}\p{N}']+/u).filter(Boolean);
  if (tokens.length === 0 || tokens.length > 18) {
    return false;
  }

  return (
    tokens.some((t) => VAGUE_HELP_ANCHORS.has(t)) &&
    tokens.every((t) => VAGUE_HELP_TOKENS.has(t))
  );
}

export const LOCALIZED_STRINGS: Record<
  RagLanguage,
  {
    aiNotice: string;
    insufficientDocs: string;
    vagueHelpResponse: string;
    clarifyingQuestion: string;
    urgentGuidance: string;
    recommendationHeader: string;
    groundedIntro: string;
    generalGuidanceDisclaimer: string;
    conflictingDocsNotice: string;
    partialCoverageNotice: (uncoveredLabels: string) => string;
    sections: {
      understanding: string;
      relevantInfo: string;
      nextSteps: string;
      safetyInfo: string;
    };
    advisorTitles: Record<AdvisorType, string>;
    advisorDefaultReasons: Record<AdvisorType, string>;
    advisorFromDocReason: (advisor: AdvisorType, docTitle: string) => string;
  }
> = {
  en: {
    aiNotice:
      "I am SafeLink's AI support assistant—not a human professional. I can share information from verified SafeLink documentation and help you choose a human advisor.",
    insufficientDocs:
      "I do not have enough verified SafeLink documentation covering your specific question to give a complete answer, and I will not guess or invent details. You can share a bit more about what kind of support you need or connect directly with one of SafeLink's three human advisors (Legal, Psychological, or Medical).",
    vagueHelpResponse:
      "I'm glad you reached out, and I'm here to support you. Could you share a bit about what kind of help you need? You can describe your situation in your own words without sharing any personal identifying information (such as your name, address, or phone number).",
    clarifyingQuestion:
      "To help connect you with the right human support, could you share whether you are mainly looking for medical care, emotional/psychological support, or legal rights and protection information?",
    urgentGuidance:
      "If you are in immediate physical danger or having thoughts of harming yourself, please move to a safer place if possible and contact local emergency services or a trusted person near you right now. SafeLink has NOT automatically contacted emergency services on your behalf.",
    recommendationHeader:
      "Based on what you have shared, these advisors may be able to support you.",
    groundedIntro: "Based on SafeLink's verified support documentation:",
    generalGuidanceDisclaimer:
      "Note: This is general informational guidance based on SafeLink's uploaded resources and does not replace professional medical, legal, or mental health advice.",
    conflictingDocsNotice:
      "Notice on differing sources: SafeLink's verified documents contain differing details on this point, so I cannot confirm which rule applies to your situation. Please connect with a human advisor below for accurate guidance.",
    partialCoverageNotice: (uncoveredLabels) =>
      `Partial coverage notice: Our verified documents cover part of your question above, but do not currently include verified guidance on ${uncoveredLabels}. A human advisor can help with the remaining details.`,
    sections: {
      understanding: "Understanding Your Situation",
      relevantInfo: "Relevant Information",
      nextSteps: "Recommended Next Steps",
      safetyInfo: "Important Safety Information",
    },
    advisorTitles: {
      legal: "Legal Advisor",
      psychological: "Psychological Advisor",
      medical: "Medical Advisor",
    },
    advisorDefaultReasons: {
      legal:
        "Can guide you on legal rights, reporting procedures, protective orders, and accessing justice services.",
      psychological:
        "Can offer trauma-informed emotional support, coping strategies, and access to mental health care.",
      medical:
        "Can provide general medical information, healthcare guidance, and help finding medical services.",
    },
    advisorFromDocReason: (advisor, docTitle) =>
      `Relevant to your situation based on SafeLink guidance ("${docTitle}") and your ${advisor} support needs.`,
  },
  am: {
    aiNotice:
      "እኔ የSafeLink የAI ድጋፍ ረዳት ነኝ — የሰው ባለሙያ አይደለሁም። ከተረጋገጡ የSafeLink ሰነዶች መረጃ ልሰጥዎ እና ተስማሚ የሰው አማካሪ እንዲመርጡ ልረዳዎ እችላለሁ።",
    insufficientDocs:
      "ለጥያቄዎ የተሟላ መልስ ለመስጠት በቂ የተረጋገጠ የSafeLink ሰነድ ስለሌለኝ መረጃ አልፈጥርም። ስለሚፈልጉት ድጋፍ ተጨማሪ ዝርዝር ማጋራት ወይም ከሦስቱ የሰው አማካሪዎች (የሕግ፣ የሥነ-ልቦና ወይም የሕክምና) ከአንዱ ጋር መገናኘት ይችላሉ።",
    vagueHelpResponse:
      "ስለመጡ በጣም ደስ ብሎኛል፤ እርስዎን ለመደገፍ እዚህ አለሁ። ምን ዓይነት እርዳታ እንደሚያስፈልግዎ በጥቂቱ ሊነግሩኝ ይችላሉ? ማንነትዎን የሚገልጹ የግል መረጃዎችን (እንደ ስምዎ፣ አድራሻዎ ወይም ስልክ ቁጥርዎ) ሳያጋሩ ሁኔታዎን በራስዎ ቃላት መግለጽ ይችላሉ።",
    clarifyingQuestion:
      "ትክክለኛውን የሰው ድጋፍ እንዲያገኙ ለመርዳት፣ በዋናነት የሕክምና እርዳታ፣ የስሜትና የሥነ-ልቦና ድጋፍ፣ ወይም የሕግ መብትና የጥበቃ መረጃ መፈለግዎን ሊነግሩኝ ይችላሉ?",
    urgentGuidance:
      "በአሁኑ ጊዜ በአስቸኳይ አካላዊ አደጋ ላይ ከሆኑ ወይም ራስዎን የመጉዳት ሐሳብ ካለዎት፣ እባክዎ ከተቻለ ወደ ደህንነቱ የተጠበቀ ቦታ ይሂዱ እና በአካባቢዎ የሚገኙ የአደጋ ጊዜ አገልግሎቶችን ወይም የሚያምኑትን ሰው ወዲያውኑ ያግኙ። SafeLink በራሱ የአደጋ ጊዜ አገልግሎቶችን አላገኘም።",
    recommendationHeader:
      "ባጋሩት መረጃ መሠረት፣ እነዚህ አማካሪዎች ሊረዱዎት ይችላሉ።",
    groundedIntro: "በተረጋገጡ የSafeLink የድጋፍ ሰነዶች መሠረት፦",
    generalGuidanceDisclaimer:
      "ማሳሰቢያ፦ ይህ መረጃ ከተረጋገጡ የSafeLink ሰነዶች የተወሰደ አጠቃላይ መመሪያ እንጂ የባለሙያ የሕክምና፣ የሕግ ወይም የአእምሮ ጤና ምክርን አይተካም።",
    conflictingDocsNotice:
      "የተለያዩ ምንጮች ማሳሰቢያ፦ በSafeLink የተረጋገጡ ሰነዶች በዚህ ጉዳይ ላይ የተለያየ ዝርዝር ስለሚገልጹ ትክክለኛውን ሁኔታ ለመገምገም ከዚህ በታች ካለ የሰው አማካሪ ጋር ይገናኙ።",
    partialCoverageNotice: (uncoveredLabels) =>
      `ከፊል መረጃ ማሳሰቢያ፦ ከላይ ያለው መረጃ የተገኘው ከተረጋገጡ ሰነዶቻችን ነው፤ ነገር ግን ስለ ${uncoveredLabels} በቂ የተረጋገጠ ሰነድ አሁን አልተገኘም። ለተጨማሪ እገዛ ከሰው አማካሪ ጋር መገናኘት ይችላሉ።`,
    sections: {
      understanding: "ሁኔታዎን መረዳት",
      relevantInfo: "ተዛማጅ መረጃ",
      nextSteps: "የሚመከሩ ቀጣይ እርምጃዎች",
      safetyInfo: "አስፈላጊ የደህንነት መረጃ",
    },
    advisorTitles: {
      legal: "የሕግ አማካሪ",
      psychological: "የሥነ-ልቦና አማካሪ",
      medical: "የሕክምና አማካሪ",
    },
    advisorDefaultReasons: {
      legal:
        "ስለ ሕጋዊ መብቶች፣ የሪፖርት አቀራረብ ሂደቶች፣ የጥበቃ ትእዛዞች እና የፍትህ አገልግሎቶች መመሪያ ሊሰጥዎ ይችላል።",
      psychological:
        "የስሜት ድጋፍ፣ የመቋቋሚያ ዘዴዎች እና የአእምሮ ጤና ድጋፍ እንዲያገኙ ሊረዳዎ ይችላል።",
      medical:
        "አጠቃላይ የሕክምና መረጃ፣ የጤና እንክብካቤ መመሪያ እና ተገቢ የሕክምና አገልግሎቶችን እንዲያገኙ ሊረዳዎ ይችላል።",
    },
    advisorFromDocReason: (_advisor, docTitle) =>
      `ባጋሩት ሁኔታ እና በተረጋገጠው የSafeLink መመሪያ ("${docTitle}") መሠረት ይህ አማካሪ ተስማሚ ነው።`,
  },
  om: {
    aiNotice:
      "Ani gargaaraa deeggarsa AI SafeLink ti — ogeessa namaa miti. Odeeffannoo galmeewwan SafeLink mirkanaa'an irraa qooduu fi gorsaa namaa isiniif malu filachuuf isin gargaaruu nan danda'a.",
    insufficientDocs:
      "Gaaffii keessaniif deebii guutuu kennuuf galmeen SafeLink mirkanaa'e gahaan hin jiru; odeeffannoo hin uumu. Waa'ee deeggarsa barbaaddanii xiqqoo dabalataan ibsuu ykn gorsitoota namaa sadan (Seeraa, Xiinsammuu, ykn Yaalaa) keessaa tokko waliin wal qunnamuu dandeessu.",
    vagueHelpResponse:
      "Quunnamuu keessaniif galatoomaa, isin deeggaruuf as jira. Gargaarsa akkamii akka barbaaddan xiqqoo naaf ibsuu dandeessuu? Odeeffannoo dhuunfaa eenyummaa keessan ibsu (kan akka maqaa, teessoo ykn lakkoofsa bilbilaa) osoo hin qoodin haala keessan jechoota keessaniin ibsuu dandeessu.",
    clarifyingQuestion:
      "Deeggarsa namaa sirrii ta'e isiniif argamsiisuuf, irra caalaatti tajaajila yaalaa, deeggarsa miiraa/xiinsammuu, moo odeeffannoo mirga seeraa fi eegumsaa barbaaddu?",
    urgentGuidance:
      "Yoo amma balaa qaamaa hatattamaa keessa jirtan ykn yaada of miidhuu qabaattan, yoo danda'ame gara bakka nageenya qabuu deemaa tajaajila hatattamaa naannoo keessanii ykn nama amantan battalumatti qunnamaa. SafeLink ofumaan tajaajila hatattamaa hin qunnamne.",
    recommendationHeader:
      "Waan qooddan irratti hundaa'uun, gorsitoonni kun isin deeggaruu danda'u.",
    groundedIntro: "Galmeewwan deeggarsa SafeLink mirkanaa'an irratti hundaa'uun:",
    generalGuidanceDisclaimer:
      "Hubachiisa: Kun qajeelfama odeeffannoo waliigalaa galmeewwan SafeLink irraa argame malee gorsa ogeessa yaalaa, seeraa ykn xiinsammuu bakka hin bu'u.",
    conflictingDocsNotice:
      "Hubachiisa garaagarummaa galmeewwanii: Galmeewwan mirkanaa'an SafeLink dhimma kana irratti odeeffannoo wal-faallessu qabatanii jiru; qajeelfama sirrii argachuuf gorsaa namaa waliin wal qunnamaa.",
    partialCoverageNotice: (uncoveredLabels) =>
      `Hubachiisa uwwisa gartokkee: Galmeewwan keenya mirkanaa'an kutaa tokko qofa uwwisu; garuu waa'ee ${uncoveredLabels} odeeffannoo mirkanaa'e amma hin qabnu. Gorsaa namaa waliin wal qunnamuun deeggarsa guutuu argachuu dandeessu.`,
    sections: {
      understanding: "Haala Keessan Hubachuu",
      relevantInfo: "Odeeffannoo Barbaachisaa",
      nextSteps: "Tarkaanfiiwwan Itti Aanan",
      safetyInfo: "Odeeffannoo Nageenyaa Barbaachisaa",
    },
    advisorTitles: {
      legal: "Gorsaa Seeraa",
      psychological: "Gorsaa Xiinsammuu",
      medical: "Gorsaa Yaalaa",
    },
    advisorDefaultReasons: {
      legal:
        "Waa'ee mirga seeraa, adeemsa gabaasuu, ajaja eegumsaa fi tajaajila haqaa argachuu irratti isin qajeelchuu danda'a.",
      psychological:
        "Deeggarsa miiraa, tooftaa dandamannaa fi tajaajila fayyaa sammuu argachuuf isin gargaaruu danda'a.",
      medical:
        "Odeeffannoo yaalaa waliigalaa, qajeelfama kunuunsa fayyaa fi tajaajila yaalaa sirrii argachuuf isin gargaaruu danda'a.",
    },
    advisorFromDocReason: (_advisor, docTitle) =>
      `Haala keessanii fi qajeelfama SafeLink mirkanaa'e ("${docTitle}") irratti hundaa'uun gorsaan kun ni gorfama.`,
  },
  ti: {
    aiNotice:
      "ኣነ ናይ SafeLink AI ደገፍ ሓጋዚ እየ — ሰብኣዊ ክኢላ ኣይኮንኩን። ካብ ዝተረጋገጹ ሰነዳት SafeLink ሓበሬታ ክህብን ዝሰማምዓኩም ሰብኣዊ ኣማኻሪ ክትመርጹ ክሕግዘኩምን ይኽእል እየ።",
    insufficientDocs:
      "ንሕቶኹም ምሉእ መልሲ ንምሃብ እኹል ዝተረጋገጸ ሰነድ SafeLink ስለዘየለ ሓበሬታ ኣይፈጥርን እየ። ብዛዕባ እትደልዩዎ ደገፍ ብዝበለጸ ክትገልጹ ወይ ምስ ሓደ ካብቶም ሰለስተ ሰብኣዊ ኣማኸርቲ (ሕጋዊ፣ ስነ-ልቦናዊ ወይ ሕክምናዊ) ክትራኸቡ ትኽእሉ ኢኹም።",
    vagueHelpResponse:
      "ብምምጻእኩም ደስ ይብለኒ፣ ክድግፈኩም ኣብዚ ኣለኹ። እንታይ ዓይነት ሓገዝ ከም እትደልዩ ብሓጺሩ ክትነግሩኒ ትኽእሉ ዶ? መንነትኩም ዝገልጽ ውልቃዊ ሓበሬታ (ከም ስምኩም፣ ኣድራሻኹም ወይ ቁጽሪ ስልክኹም) ከየካፈልኩም ኩነታትኩም ብናይ ባዕልኹም ቃላት ክትገልጹ ትኽእሉ ኢኹም።",
    clarifyingQuestion:
      "ትኽክለኛ ሰብኣዊ ደገፍ ንምርካብ ክሕግዘኩም፣ ብቐንዱ ሕክምናዊ ክንክን፣ ስምዒታዊ/ስነ-ልቦናዊ ደገፍ፣ ወይ ናይ ሕጊ መሰላትን ሓለዋን ሓበሬታ ትደልዩ እንተኾይንኩም ክትነግሩኒ ትኽእሉ ዶ?",
    urgentGuidance:
      "ሕጂ ኣብ ቅጽበታዊ ኣካላዊ ሓደጋ እንተሃሊኹም ወይ ነብስኹም ናይ ምጉዳእ ሓሳብ እንተሃሊዩኩም፣ በጃኹም እንተተኻኢሉ ናብ ውሑስ ቦታ ኪዱ እሞ ብኡንብኡ ናይ ከባቢኹም ህጹጽ ኣገልግሎት ወይ እትኣምኑዎ ሰብ ኣዘራርቡ። SafeLink ብባዕሉ ንህጹጽ ኣገልግሎታት ኣይተወከሰን።",
    recommendationHeader:
      "ብመሰረት ዘካፈልኩምዎ፣ እዞም ኣማኸርቲ ክድግፉኹም ይኽእሉ እዮም።",
    groundedIntro: "ብመሰረት ዝተረጋገጹ ሰነዳት ደገፍ SafeLink፦",
    generalGuidanceDisclaimer:
      "መተሓሳሰቢ፦ እዚ ሓበሬታ ካብ ዝተረጋገጹ ሰነዳት SafeLink ዝተወስደ ሓፈሻዊ መምርሒ እምበር ናይ ክኢላ ሕክምና፣ ሕጊ ወይ ስነ-ልቦና ምኽሪ ኣይትክእን።",
    conflictingDocsNotice:
      "ናይ ዝተፈላለዩ ምንጭታት መተሓሳሰቢ፦ ዝተረጋገጹ ሰነዳት SafeLink ኣብዚ ጉዳይ ዝተፈላለየ ዝርዝር ስለዘለዎም፣ ልክዕ ምኽሪ ንምርካብ ምስ ሰብኣዊ ኣማኻሪ ተራኸቡ።",
    partialCoverageNotice: (uncoveredLabels) =>
      `ናይ ክፋል ሓበሬታ መተሓሳሰቢ፦ እቲ ኣብ ላዕሊ ዘሎ ካብ ዝተረጋገጹ ሰነዳትና ዝተረኽበ እዩ፤ ግን ብዛዕባ ${uncoveredLabels} እኹል ዝተረጋገጸ ሰነድ የብልናን። ንዝተረፈ ደገፍ ምስ ሰብኣዊ ኣማኻሪ ክትራኸቡ ትኽእሉ።`,
    sections: {
      understanding: "ኩነታትኩም ምርዳእ",
      relevantInfo: "ኣገዳሲ ሓበሬታ",
      nextSteps: "ዝምከሩ ቀጸልቲ ስጉምትታት",
      safetyInfo: "ኣገዳሲ ናይ ድሕነት ሓበሬታ",
    },
    advisorTitles: {
      legal: "ናይ ሕጊ ኣማኻሪ",
      psychological: "ናይ ስነ-ልቦና ኣማኻሪ",
      medical: "ናይ ሕክምና ኣማኻሪ",
    },
    advisorDefaultReasons: {
      legal:
        "ብዛዕባ ሕጋዊ መሰላት፣ ኣገባብ ምሕባር፣ ትእዛዝ ሓለዋን ኣገልግሎት ፍትሕን ክመርሓኩም ይኽእል።",
      psychological:
        "ስምዒታዊ ደገፍ፣ ስልትታት ምጽዋርን ናይ ኣእምሮ ጥዕና ደገፍ ምርካብን ክህበኩም ይኽእል።",
      medical:
        "ሓፈሻዊ ሕክምናዊ ሓበሬታ፣ መምርሒ ክንክን ጥዕናን ግቡእ ሕክምናዊ ኣገልግሎት ምርካብን ክሕግዘኩም ይኽእል።",
    },
    advisorFromDocReason: (_advisor, docTitle) =>
      `ብመሰረት ኩነታትኩምን ዝተረጋገጸ መምርሒ SafeLink ("${docTitle}")ን እዚ ኣማኻሪ ይምከር።`,
  },
};
