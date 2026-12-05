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
    <main
      className="fixed inset-0 flex items-center justify-center overflow-y-auto bg-[#FAFBF7] bg-cover bg-center bg-no-repeat px-4 py-8"
      style={{
        backgroundImage: "url('/safelink-login-bg.png')",
      }}
    >
      <div className="my-auto w-full max-w-[470px] rounded-3xl border border-white/70 bg-white/95 px-6 py-6 shadow-xl backdrop-blur-sm sm:px-7">
        <div className="flex h-[54px] items-center justify-center">
          <img
            src="/safelink-logo.png"
            alt="SafeLink"
            className="block h-auto max-h-[52px] w-[108px] object-contain"
          />
        </div>

        <div className="mt-2 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#E7F1E3]">
            <Check size={21} strokeWidth={2.5} className="text-[#2F8F4E]" />
          </div>

          <p className="mt-3 text-xs font-semibold uppercase tracking-[0.16em] text-[#2F8F4E]">
            {t("sessionCreatedPage.created")}
          </p>

          <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[#173B28]">
            {t("yourSafeLinkId")}
          </h1>

          <p className="mx-auto mt-2 max-w-[360px] text-sm leading-5 text-[#5B6F62]">
            {t("sessionCreatedPage.description")}
          </p>
        </div>

        {/* SafeLink ID box */}
        <div className="mt-5">
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-[#5B6F62]">
            {t("sessionCreatedPage.privateId")}
          </p>

          <div className="flex items-center gap-3 rounded-xl border border-[#2F8F4E]/20 bg-[#E7F1E3] px-4 py-3.5">
            <p className="min-w-0 flex-1 break-all text-center font-mono text-xl font-bold tracking-wider text-[#173B28]">
              {safelinkId}
            </p>

            <button
              type="button"
              onClick={handleCopyId}
              title={t(copiedId ? "copied" : "copySafeLinkId")}
              aria-label={t(copiedId ? "copied" : "copySafeLinkId")}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-[#176B3A] shadow-sm transition hover:bg-[#FAFBF7]"
            >
              {copiedId ? <Check size={18} /> : <Copy size={18} />}
            </button>
          </div>
          {copiedId && (
            <p className="mt-1 text-center text-xs font-medium text-[#2F8F4E]">
              {t("sessionCreatedPage.copiedMessage")}
            </p>
          )}
        </div>

        {/* One-time recovery code for Anonymous users */}
        {isAnonymous && recoveryCode && (
          <div className="mt-5 rounded-2xl border border-[#2F8F4E]/25 bg-[#FAFBF7] p-4">
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#176B3A]">
              {t("auth.recovery.oneTimeTitle")}
            </p>
            <p className="mt-1 text-xs leading-5 text-[#5B6F62]">
              {t("auth.recovery.oneTimeDescription")}
            </p>

            <div className="mt-3 rounded-xl border border-[#2F8F4E]/20 bg-white px-3 py-3 text-center font-mono text-base font-bold tracking-wider text-[#173B28]">
              {recoveryCode}
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleCopyRecovery}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#BFD5C2] bg-white px-3 py-2 text-xs font-semibold text-[#176B3A] transition hover:bg-[#E7F1E3]"
              >
                {copiedRecovery ? <Check size={15} /> : <Copy size={15} />}
                {copiedRecovery ? t("copied") : t("auth.recovery.copyCode")}
              </button>
              <button
                type="button"
                onClick={handleDownloadRecovery}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#BFD5C2] bg-white px-3 py-2 text-xs font-semibold text-[#176B3A] transition hover:bg-[#E7F1E3]"
              >
                <Download size={15} />
                {t("auth.recovery.downloadCode")}
              </button>
            </div>

            <p className="mt-3 text-xs leading-5 text-[#5B6F62]">
              {t("auth.register.anonymousHonestWarning")}
            </p>

            <label className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-xl bg-[#E7F1E3]/70 p-3 text-xs font-medium text-[#173B28]">
              <input
                type="checkbox"
                checked={savedRecoveryConfirmed}
                onChange={(e) => setSavedRecoveryConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#2F8F4E]"
              />
              <span>{t("auth.recovery.savedCheckbox")}</span>
            </label>
          </div>
        )}

        {/* Optional contact verification for Confidential users */}
        {!isAnonymous && profile && (profile.email || profile.phone) && (
          <div className="mt-5 rounded-2xl border border-[#DCE8D9] bg-[#FAFBF7] p-4">
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#176B3A]">
              {t("auth.verify.title")}
            </p>
            <p className="mt-1 text-xs leading-5 text-[#5B6F62]">
              {t("auth.verify.subtitle")}
            </p>

            <div className="mt-3 space-y-2">
              {profile.email && (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2.5 text-xs">
                  <div className="flex min-w-0 items-center gap-2">
                    <MailCheck size={15} className="shrink-0 text-[#2F8F4E]" />
                    <span className="truncate font-medium text-[#173B28]">
                      {profile.email}
                    </span>
                  </div>
                  {profile.email_verified ? (
                    <span className="shrink-0 rounded-full bg-[#E7F1E3] px-2.5 py-0.5 font-semibold text-[#176B3A]">
                      {t("auth.verify.verifiedBadge")}
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={verifyLoading}
                      onClick={() => handleSendCode("email")}
                      className="shrink-0 font-semibold text-[#176B3A] hover:underline disabled:opacity-50"
                    >
                      {t("auth.verify.sendCode")}
                    </button>
                  )}
                </div>
              )}

              {profile.phone && (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2.5 text-xs">
                  <div className="flex min-w-0 items-center gap-2">
                    <PhoneCall size={15} className="shrink-0 text-[#2F8F4E]" />
                    <span className="truncate font-medium text-[#173B28]">
                      {profile.phone}
                    </span>
                  </div>
                  {profile.phone_verified ? (
                    <span className="shrink-0 rounded-full bg-[#E7F1E3] px-2.5 py-0.5 font-semibold text-[#176B3A]">
                      {t("auth.verify.verifiedBadge")}
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={verifyLoading}
                      onClick={() => handleSendCode("phone")}
                      className="shrink-0 font-semibold text-[#176B3A] hover:underline disabled:opacity-50"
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
                  className="flex-1 rounded-xl border border-[#2F8F4E]/25 bg-white px-3 py-2 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E]"
                />
                <button
                  type="submit"
                  disabled={verifyLoading || otpInput.length !== 6}
                  className="rounded-xl bg-[#2F8F4E] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#176B3A] disabled:opacity-50"
                >
                  {verifyLoading ? t("common.loading") : t("auth.verify.verifyButton")}
                </button>
              </form>
            )}

            {verifyMessage && (
              <p className="mt-2 text-xs font-medium text-[#2F8F4E]">
                {verifyMessage}
              </p>
            )}
            {verifyError && (
              <p className="mt-2 text-xs font-medium text-red-600">
                {verifyError}
              </p>
            )}
          </div>
        )}

        <button
          type="button"
          disabled={!canContinue}
          onClick={onContinue}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#2F8F4E] px-5 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#176B3A] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {t("sessionCreatedPage.continue")}
          <span aria-hidden="true">→</span>
        </button>

        <p className="mt-3 text-center text-[11px] leading-4 text-[#718277]">
          {t("sessionCreatedPage.reminder")}
        </p>
      </div>
    </main>
  );
}

export default SessionCreatedPage;
