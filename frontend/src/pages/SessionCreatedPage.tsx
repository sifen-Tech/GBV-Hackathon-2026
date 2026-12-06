import { useState } from "react";
import { Check, Copy, Download, MailCheck, PhoneCall } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { CreatedAccountInfo } from "./CreateSessionPage";
import {
  ApiClientError,
  sendConfidentialVerification,
  verifyConfidentialContact,
} from "../api/authApi";

interface SessionCreatedPageProps {
  accountInfo: CreatedAccountInfo;
  onContinue: () => void;
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const textArea = document.createElement("textarea");
    textArea.value = text;
    textArea.style.position = "fixed";
    textArea.style.left = "-9999px";
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    document.execCommand("copy");
    document.body.removeChild(textArea);
    return true;
  } catch {
    return false;
  }
}

function SessionCreatedPage({
  accountInfo,
  onContinue,
}: SessionCreatedPageProps) {
  const { t } = useTranslation();
  const { safelinkId, accountType, recoveryCode, profile: initialProfile } =
    accountInfo;

  const [copiedId, setCopiedId] = useState(false);
  const [copiedRecovery, setCopiedRecovery] = useState(false);
  const [savedRecoveryConfirmed, setSavedRecoveryConfirmed] = useState(false);

  const [profile, setProfile] = useState(initialProfile);
  const [activeChannel, setActiveChannel] = useState<"email" | "phone" | null>(
    null,
  );
  const [otpInput, setOtpInput] = useState("");
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyMessage, setVerifyMessage] = useState("");
  const [verifyError, setVerifyError] = useState("");

  const isAnonymous = accountType === "anonymous";
  const canContinue = !isAnonymous || savedRecoveryConfirmed;

  const handleCopyId = async () => {
    if (await copyText(safelinkId)) {
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    }
  };

  const handleCopyRecovery = async () => {
    if (!recoveryCode) return;
    if (await copyText(recoveryCode)) {
      setCopiedRecovery(true);
      setTimeout(() => setCopiedRecovery(false), 2000);
    }
  };

  const handleDownloadRecovery = () => {
    if (!recoveryCode) return;
    const content = [
      "SafeLink Account Backup",
      "=======================",
      `SafeLink ID: ${safelinkId}`,
      `Recovery Code: ${recoveryCode}`,
      "",
      "Keep this file in a private place.",
      "This recovery code is shown only once and can reset your password.",
    ].join("\n");

    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `safelink-recovery-${safelinkId}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleSendCode = async (channel: "email" | "phone") => {
    setVerifyError("");
    setVerifyMessage("");
    setVerifyLoading(true);
    try {
      const res = await sendConfidentialVerification(channel);
      setProfile(res.profile);
      setActiveChannel(channel);
      setOtpInput("");
      setVerifyMessage(t("auth.verify.codeSent"));
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "RATE_LIMITED") {
        setVerifyError(t("auth.errors.rateLimited"));
      } else {
        setVerifyError(t("auth.verify.sendFailed"));
      }
    } finally {
      setVerifyLoading(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChannel) return;
    setVerifyError("");
    setVerifyMessage("");

    if (!/^\d{6}$/.test(otpInput.trim())) {
      setVerifyError(t("auth.verify.invalidFormat"));
      return;
    }

    setVerifyLoading(true);
    try {
      const res = await verifyConfidentialContact(activeChannel, otpInput.trim());
      setProfile(res.profile);
      setActiveChannel(null);
      setOtpInput("");
      setVerifyMessage(t("auth.verify.verifiedSuccess"));
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "RATE_LIMITED") {
        setVerifyError(t("auth.errors.rateLimited"));
      } else {
        setVerifyError(t("auth.verify.invalidCode"));
      }
    } finally {
      setVerifyLoading(false);
    }
  };

  return (
    <main className="fixed inset-0 flex items-center justify-center overflow-y-auto bg-transparent px-4 py-8">
      <div className="glass-card-elevated my-auto w-full max-w-[480px] px-6 py-7 sm:px-8">
        <div className="flex h-[54px] items-center justify-center">
          <img
            src="/safelink-logo.png"
            alt="SafeLink"
            className="block h-auto max-h-[52px] w-[108px] object-contain"
          />
        </div>

        <div className="mt-2 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#7FFFD4] bg-white/45 shadow-[0_0_16px_rgba(92,225,230,0.35)]">
            <Check size={22} strokeWidth={2.5} className="text-[#1E262C]" />
          </div>

          <p className="mt-3 text-xs font-semibold uppercase tracking-[0.16em] text-[#3D4B56]">
            {t("sessionCreatedPage.created")}
          </p>

          <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[#1E262C]">
            {t("yourSafeLinkId")}
          </h1>

          <p className="mx-auto mt-2 max-w-[360px] text-sm leading-5 text-[#495863]">
            {t("sessionCreatedPage.description")}
          </p>
        </div>

        {/* SafeLink ID box */}
        <div className="mt-5">
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-[#495863]">
            {t("sessionCreatedPage.privateId")}
          </p>

          <div className="glass-subcard flex items-center gap-3 px-4 py-3.5">
            <p className="min-w-0 flex-1 break-all text-center font-mono text-xl font-bold tracking-wider text-[#1E262C]">
              {safelinkId}
            </p>

            <button
              type="button"
              onClick={handleCopyId}
              title={t(copiedId ? "copied" : "copySafeLinkId")}
              aria-label={t(copiedId ? "copied" : "copySafeLinkId")}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/60 text-[#1E262C] shadow-sm transition hover:bg-white"
            >
              {copiedId ? <Check size={18} /> : <Copy size={18} />}
            </button>
          </div>
          {copiedId && (
            <p className="mt-1 text-center text-xs font-medium text-[#1E262C]">
              {t("sessionCreatedPage.copiedMessage")}
            </p>
          )}
        </div>

        {/* One-time recovery code for Anonymous users */}
        {isAnonymous && recoveryCode && (
          <div className="glass-subcard mt-5 p-4">
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#1E262C]">
              {t("auth.recovery.oneTimeTitle")}
            </p>
            <p className="mt-1 text-xs leading-5 text-[#495863]">
              {t("auth.recovery.oneTimeDescription")}
            </p>

            <div className="mt-3 rounded-xl border border-white/50 bg-white/50 px-3 py-3 text-center font-mono text-base font-bold tracking-wider text-[#1E262C]">
              {recoveryCode}
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleCopyRecovery}
                className="glass-pill-secondary min-h-[38px] gap-1.5 px-3 py-2 text-xs"
              >
                {copiedRecovery ? <Check size={15} /> : <Copy size={15} />}
                {copiedRecovery ? t("copied") : t("auth.recovery.copyCode")}
              </button>
              <button
                type="button"
                onClick={handleDownloadRecovery}
                className="glass-pill-secondary min-h-[38px] gap-1.5 px-3 py-2 text-xs"
              >
                <Download size={15} />
                {t("auth.recovery.downloadCode")}
              </button>
            </div>

            <p className="mt-3 text-xs leading-5 text-[#495863]">
              {t("auth.register.anonymousHonestWarning")}
            </p>

            <label className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-xl border border-white/45 bg-white/40 p-3 text-xs font-medium text-[#1E262C]">
              <input
                type="checkbox"
                checked={savedRecoveryConfirmed}
                onChange={(e) => setSavedRecoveryConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#1E262C]"
              />
              <span>{t("auth.recovery.savedCheckbox")}</span>
            </label>
          </div>
        )}

        {/* Optional contact verification for Confidential users */}
        {!isAnonymous && profile && (profile.email || profile.phone) && (
          <div className="glass-subcard mt-5 p-4">
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#1E262C]">
              {t("auth.verify.title")}
            </p>
            <p className="mt-1 text-xs leading-5 text-[#495863]">
              {t("auth.verify.subtitle")}
            </p>

            <div className="mt-3 space-y-2">
              {profile.email && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-white/45 bg-white/45 px-3 py-2.5 text-xs">
                  <div className="flex min-w-0 items-center gap-2">
                    <MailCheck size={15} className="shrink-0 text-[#1E262C]" />
                    <span className="truncate font-medium text-[#1E262C]">
                      {profile.email}
                    </span>
                  </div>
                  {profile.email_verified ? (
                    <span className="shrink-0 rounded-full border border-[#7FFFD4]/60 bg-white/55 px-2.5 py-0.5 font-semibold text-[#1E262C]">
                      {t("auth.verify.verifiedBadge")}
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={verifyLoading}
                      onClick={() => handleSendCode("email")}
                      className="shrink-0 font-semibold text-[#1E262C] hover:underline disabled:opacity-50"
                    >
                      {t("auth.verify.sendCode")}
                    </button>
                  )}
                </div>
              )}

              {profile.phone && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-white/45 bg-white/45 px-3 py-2.5 text-xs">
                  <div className="flex min-w-0 items-center gap-2">
                    <PhoneCall size={15} className="shrink-0 text-[#1E262C]" />
                    <span className="truncate font-medium text-[#1E262C]">
                      {profile.phone}
                    </span>
                  </div>
                  {profile.phone_verified ? (
                    <span className="shrink-0 rounded-full border border-[#7FFFD4]/60 bg-white/55 px-2.5 py-0.5 font-semibold text-[#1E262C]">
                      {t("auth.verify.verifiedBadge")}
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={verifyLoading}
                      onClick={() => handleSendCode("phone")}
                      className="shrink-0 font-semibold text-[#1E262C] hover:underline disabled:opacity-50"
                    >
                      {t("auth.verify.sendCode")}
                    </button>
                  )}
                </div>
              )}
            </div>

            {activeChannel && (
              <form onSubmit={handleVerifyCode} className="mt-3 flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ""))}
                  placeholder={t("auth.verify.codePlaceholder")}
                  className="glass-input flex-1 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={verifyLoading || otpInput.length !== 6}
                  className="glass-pill-glow min-h-[38px] px-4 py-2 text-xs disabled:opacity-50"
                >
                  {verifyLoading ? t("common.loading") : t("auth.verify.verifyButton")}
                </button>
              </form>
            )}

            {verifyMessage && (
              <p className="mt-2 text-xs font-medium text-[#1E262C]">
                {verifyMessage}
              </p>
            )}
            {verifyError && (
              <p className="mt-2 text-xs font-medium text-red-700">
                {verifyError}
              </p>
            )}
          </div>
        )}

        <button
          type="button"
          disabled={!canContinue}
          onClick={onContinue}
          className="glass-pill-glow mt-6 w-full gap-2 px-5 py-3.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
        >
          {t("sessionCreatedPage.continue")}
          <span aria-hidden="true">→</span>
        </button>

        <p className="mt-3 text-center text-[11px] leading-4 text-[#495863]">
          {t("sessionCreatedPage.reminder")}
        </p>
      </div>
    </main>
  );
}

export default SessionCreatedPage;
