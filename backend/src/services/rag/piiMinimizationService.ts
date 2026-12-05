/**
 * Minimizes personal identifying information (PII) before sending user text or
 * conversation history to external LLM providers (Addis AI).
 * Preserves clinical, emotional, legal, and safety context while redacting
 * direct identifiers.
 */
export function minimizePiiForExternalLlm(rawText: string): string {
  if (typeof rawText !== "string" || !rawText) return "";

  let text = rawText;

  // Email addresses
  text = text.replace(
    /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    "[EMAIL_REDACTED]",
  );

  // URLs
  text = text.replace(/\bhttps?:\/\/[^\s<>"']+/gi, "[LINK_REDACTED]");

  // SafeLink internal account/conversation IDs
  text = text.replace(
    /\b(?:SF|ADV|ADM|REV|RAG|CONV|AAC)-[A-Za-z0-9-]{4,}\b/gi,
    "[ID_REDACTED]",
  );

  // Phone numbers (international +251..., local 09.../07..., or formatted 7+ digit phone strings)
  text = text.replace(
    /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?){2,4}\d{3,4}/g,
    (match) => {
      const digits = match.replace(/\D/g, "");
      return digits.length >= 7 ? "[PHONE_REDACTED]" : match;
    },
  );

  // Any remaining standalone long numeric identifiers (6+ digits)
  text = text.replace(/\b\d{6,}\b/g, "[NUMBER_REDACTED]");

  // Explicit English name introductions ("my name is ...", "I am called ...", "call me ...")
  text = text.replace(
    /\b(my name is|i am called|i'm called|call me)\s+([A-Z\p{L}][A-Za-z\p{L}'-]+(?:\s+[A-Z\p{L}][A-Za-z\p{L}'-]+){0,2})/giu,
    "$1 [NAME_REDACTED]",
  );

  // Explicit Amharic / Tigrigna / Oromo name introductions
  text = text.replace(
    /(ስሜ|ሽመይ|maqaan koo)\s+([^\s.,!?።]+(?:\s+[^\s.,!?።]+)?)/giu,
    "$1 [NAME_REDACTED]",
  );

  // Street address indicators with house/building numbers
  text = text.replace(
    /\b\d{1,5}\s+[A-Za-z0-9.\s]{2,30}\b(?:street|st\.?|avenue|ave\.?|road|rd\.?|boulevard|blvd\.?|lane|ln\.?|kebele|woreda)\b/gi,
    "[ADDRESS_REDACTED]",
  );

  return text.replace(/\s{2,}/g, " ").trim();
}
