const HTML_ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/**
 * Escapes HTML-significant characters in untrusted text before persistence or reflection.
 */
export function escapeText(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] || ch);
}

/**
 * Trims, bounds, and escapes a required string input.
 */
export function cleanRequiredText(
  value: unknown,
  field: string,
  minLen = 1,
  maxLen = 2000,
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof value !== "string") {
    return { ok: false, error: `${field} must be a string.` };
  }
  const trimmed = value.trim();
  if (trimmed.length < minLen || trimmed.length > maxLen) {
    return {
      ok: false,
      error: `${field} must be between ${minLen} and ${maxLen} characters.`,
    };
  }
  return { ok: true, value: escapeText(trimmed) };
}

/**
 * Validates an http(s) URL without allowing javascript: or data: schemes.
 */
export function cleanHttpUrl(
  value: unknown,
  field: string,
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof value !== "string") {
    return { ok: false, error: `${field} must be a URL string.` };
  }
  const trimmed = value.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { ok: false, error: `${field} must use http or https.` };
    }
    return { ok: true, value: parsed.toString() };
  } catch {
    return { ok: false, error: `${field} must be a valid URL.` };
  }
}

/**
 * Checks whether a string is a valid enum value.
 */
export function isOneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
): value is T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value);
}
