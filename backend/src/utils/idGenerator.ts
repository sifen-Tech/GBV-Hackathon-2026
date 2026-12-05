import { randomInt } from "crypto";

// Uppercase letters and digits excluding 0, O, 1, I, L to prevent visual confusion.
export const UNAMBIGUOUS_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export type IdPrefix =
  | "SF"
  | "ADV"
  | "ADMIN"
  | "ADM"
  | "REV"
  | "RPT"
  | "ORG"
  | "SUB"
  | "PAY"
  | "INV"
  | "AD";
export type AccountRole =
  | "survivor"
  | "advisor"
  | "admin"
  | "reviewer"
  | "organization";

export function generateRandomChars(length: number): string {
  let result = "";
  for (let i = 0; i < length; i += 1) {
    result += UNAMBIGUOUS_ALPHABET[randomInt(0, UNAMBIGUOUS_ALPHABET.length)];
  }
  return result;
}

/**
 * Generates an ID in PREFIX-YYYY-XXXXXX format using crypto.randomInt.
 */
export function generatePrefixedId(
  prefix: IdPrefix,
  year: number = new Date().getFullYear(),
): string {
  return `${prefix}-${year}-${generateRandomChars(6)}`;
}

/**
 * Generates a high-entropy recovery code (5 groups of 4 unambiguous characters).
 */
export function generateRecoveryCode(): string {
  const groups: string[] = [];
  for (let i = 0; i < 5; i += 1) {
    groups.push(generateRandomChars(4));
  }
  return groups.join("-");
}

export function normalizeRecoveryCode(code: string): string {
  return code.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

/**
 * Extracts the text before the first hyphen for exact prefix matching.
 */
export function parsePrefix(id: string): string {
  const normalized = id.trim().toUpperCase();
  const hyphenIndex = normalized.indexOf("-");
  return hyphenIndex === -1 ? normalized : normalized.slice(0, hyphenIndex);
}

/**
 * Routing hint only — authoritative role always comes from the database.
 * Uses exact prefix equality; never uses startsWith so "ADM" and "ADMIN" stay distinct.
 */
export function inferRoleHintFromId(id: string): AccountRole | null {
  const prefix = parsePrefix(id);
  if (prefix === "SF" || prefix === "SAFE" || prefix === "SL") {
    return "survivor";
  }
  if (prefix === "ADV") {
    return "advisor";
  }
  if (prefix === "ADMIN" || prefix === "ADM") {
    return "admin";
  }
  if (prefix === "REV") {
    return "reviewer";
  }
  if (prefix === "ORG") {
    return "organization";
  }
  return null;
}

export function isDuplicateKeyError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: number; keyPattern?: Record<string, unknown> };
  return err.code === 11000;
}

/**
 * Inserts a document with a freshly generated ID and retries only on duplicate-key
 * errors for the ID field (never check-then-insert).
 */
export async function createWithUniqueId<T>(
  prefix: IdPrefix,
  attemptCreate: (generatedId: string) => Promise<T>,
  idFieldName?: string,
  maxRetries = 10,
): Promise<T> {
  let lastError: unknown;

  for (let attempt = 0; attempt < maxRetries; attempt += 1) {
    const candidateId = generatePrefixedId(prefix);
    try {
      return await attemptCreate(candidateId);
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        const keyPattern = (error as { keyPattern?: Record<string, unknown> })
          .keyPattern;
        if (
          !idFieldName ||
          !keyPattern ||
          Object.prototype.hasOwnProperty.call(keyPattern, idFieldName)
        ) {
          lastError = error;
          continue;
        }
      }
      throw error;
    }
  }

  throw lastError ?? new Error("Failed to generate a unique account ID.");
}
