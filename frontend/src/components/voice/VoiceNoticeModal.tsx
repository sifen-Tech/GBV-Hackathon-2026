import { useTranslation } from "react-i18next";
import { ShieldAlert, X } from "lucide-react";

export type VoiceNoticeRole = "user" | "advisor" | "admin" | "reviewer";

function getNoticeStorageKey(role: VoiceNoticeRole, identity: string): string {
  const safeId = identity.trim() || "default";
  if (role === "user") {
    return `safelink_voice_notice_user_${safeId}`;
  }
  // Key advisor/admin acceptance by a short token suffix so it resets on every new login.
  const suffix = safeId.slice(-16);
  return `safelink_voice_notice_${role}_${suffix}`;
}

export function hasAcceptedVoiceNotice(
  role: VoiceNoticeRole,
  identity: string,
): boolean {
  try {
    return localStorage.getItem(getNoticeStorageKey(role, identity)) === "1";
  } catch {
    return false;
  }
}

export function acceptVoiceNotice(
  role: VoiceNoticeRole,
  identity: string,
): void {
  try {
    localStorage.setItem(getNoticeStorageKey(role, identity), "1");
  } catch {
    // Ignore storage errors
  }
}

export function clearVoiceNoticeForRole(
  role: VoiceNoticeRole,
  identity?: string,
): void {
  try {
    if (identity) {
      localStorage.removeItem(getNoticeStorageKey(role, identity));
    }
    const prefix = `safelink_voice_notice_${role}_`;
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith(prefix)) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // Ignore storage errors
  }
}

interface VoiceNoticeModalProps {
  open: boolean;
  onContinue: () => void;
  onUseText: () => void;
}

export default function VoiceNoticeModal({
  open,
  onContinue,
  onUseText,
}: VoiceNoticeModalProps) {
  const { t } = useTranslation();

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[400] flex items-end justify-center bg-[#1E262C]/45 p-0 backdrop-blur-md sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="voice-privacy-notice-title"
      onClick={onUseText}
    >
      <div
        className="glass-card-elevated w-full overflow-hidden rounded-b-none p-5 sm:max-w-md sm:rounded-[24px] sm:p-6"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#7FFFD4]/60 bg-white/45 text-[#1E262C]">
            <ShieldAlert size={22} aria-hidden="true" />
          </div>

          <button
            type="button"
            onClick={onUseText}
            aria-label={t("voice.notice.useTextInstead")}
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#3D4B56] transition hover:bg-white/45 hover:text-[#1E262C]"
          >
            <X size={18} />
          </button>
        </div>

        <h2
          id="voice-privacy-notice-title"
          className="mt-4 text-lg font-semibold text-[#1E262C]"
        >
          {t("voice.notice.title")}
        </h2>

        <p className="mt-2 text-sm leading-6 text-[#3D4B56]">
          {t("voice.notice.intro")}
        </p>

        <ul className="glass-subcard mt-3 space-y-2 p-3.5 text-sm text-[#1E262C]">
          <li className="flex items-start gap-2">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#5CE1E6]" />
            <span>{t("voice.notice.voiceIdentifies")}</span>
          </li>
          <li className="flex items-start gap-2">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#5CE1E6]" />
            <span>{t("voice.notice.textAlwaysWorks")}</span>
          </li>
          <li className="flex items-start gap-2">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#5CE1E6]" />
            <span>{t("voice.notice.canDelete")}</span>
          </li>
        </ul>

        <div className="mt-5 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onUseText}
            className="glass-pill-secondary w-full px-5 py-2.5 text-sm sm:w-auto"
          >
            {t("voice.notice.useTextInstead")}
          </button>

          <button
            type="button"
            onClick={onContinue}
            className="glass-pill-glow w-full px-5 py-2.5 text-sm sm:w-auto"
          >
            {t("voice.notice.continue")}
          </button>
        </div>
      </div>
    </div>
  );
}
