import type { Language, Session } from "../types/session";

function readSavedSession(): Session | null {
  try {
    const saved = localStorage.getItem("safelink_session");
    return saved ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
}

export function getSafelinkId(): string {
  return readSavedSession()?.safelink_id ?? "";
}

export function getSavedLanguage(): Language {
  const fromSession = readSavedSession()?.language;
  if (
    fromSession === "am" ||
    fromSession === "om" ||
    fromSession === "ti" ||
    fromSession === "en"
  ) {
    return fromSession;
  }
  const standalone = localStorage.getItem("safelink_language");
  if (
    standalone === "am" ||
    standalone === "om" ||
    standalone === "ti" ||
    standalone === "en"
  ) {
    return standalone;
  }
  return "en";
}
