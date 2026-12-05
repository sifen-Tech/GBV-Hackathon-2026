import { useState } from "react";
import { ArrowLeft, Check, Copy, Download, Eye, EyeOff } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ApiClientError,
  completeConfidentialPasswordReset,
  completeProfessionalPasswordReset,
  requestConfidentialPasswordReset,
  requestProfessionalPasswordReset,
  resetAnonymousAccount,
  verifyConfidentialResetCode,
  verifyProfessionalResetCode,
} from "../api/authApi";

type AccountKind = "anonymous" | "confidential" | "professional";

export default function ForgotPasswordPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { t } = useTranslation();

  const initialKind: AccountKind =
    searchParams.get("type") === "professional"
      ? "professional"
      : searchParams.get("type") === "confidential"
        ? "confidential"
        : "anonymous";

  const [kind, setKind] = useState<AccountKind>(initialKind);

  // Anonymous fields
  const [anonId, setAnonId] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [newRecoveryCode, setNewRecoveryCode] = useState("");
  const [copiedNewCode, setCopiedNewCode] = useState(false);
  const [savedNewCode, setSavedNewCode] = useState(false);

  // Confidential fields
  const [confChannel, setConfChannel] = useState<"email" | "phone">("email");
  const [confIdentifier, setConfIdentifier] = useState("");

  // Professional fields
  const [profEmail, setProfEmail] = useState("");

  // Shared OTP + password reset steps
  const [otpStep, setOtpStep] = useState<"request" | "verify" | "reset" | "done">(
    "request",
  );
  const [otp, setOtp] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  const switchKind = (next: AccountKind) => {
    setKind(next);
    setOtpStep("request");
    setOtp("");
    setResetToken("");
    setNewPassword("");
    setConfirmPassword("");
    setNewRecoveryCode("");
    setSavedNewCode(false);
    setError("");
    setInfo("");
  };

  const mapError = (err: unknown, fallbackKey: string): string => {
    if (err instanceof ApiClientError) {
      if (err.code === "RATE_LIMITED") return t("auth.errors.rateLimited");
      if (err.code === "NETWORK_ERROR") return t("auth.errors.network");
      if (err.code === "INVALID_CREDENTIALS") return t("auth.forgot.invalidRecovery");
    }
    return t(fallbackKey);
  };

  const validateNewPasswords = (): string | null => {
    if (!newPassword) return t("auth.errors.passwordRequired");
    if (newPassword.length < 8 || newPassword.length > 72) {
      return t("auth.errors.passwordLength");
    }
    if (newPassword !== confirmPassword) {
      return t("auth.errors.passwordsMismatch");
    }
    return null;
  };

  const handleAnonymousReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setInfo("");

    if (!anonId.trim()) {
      setError(t("login.missingId"));
      return;
    }
    if (!recoveryCode.trim()) {
      setError(t("auth.forgot.recoveryCodeRequired"));
      return;
    }
    const pwErr = validateNewPasswords();
    if (pwErr) {
      setError(pwErr);
      return;
    }

    setLoading(true);
    try {
      const res = await resetAnonymousAccount(
        anonId.trim(),
        recoveryCode.trim(),
        newPassword,
        confirmPassword,
      );
      setNewRecoveryCode(res.recovery_code);
      setOtpStep("done");
    } catch (err) {
      setError(mapError(err, "auth.forgot.invalidRecovery"));
    } finally {
      setLoading(false);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setInfo("");

    if (kind === "confidential" && !confIdentifier.trim()) {
      setError(t("auth.forgot.contactRequired"));
      return;
    }
    if (kind === "professional" && !profEmail.trim()) {
      setError(t("auth.errors.invalidEmail"));
      return;
    }

    setLoading(true);
    try {
      if (kind === "confidential") {
        await requestConfidentialPasswordReset(
          confChannel,
          confIdentifier.trim(),
        );
      } else {
        await requestProfessionalPasswordReset(profEmail.trim());
      }
      setInfo(t("auth.forgot.genericCodeSent"));
      setOtpStep("verify");
    } catch (err) {
      setError(mapError(err, "auth.forgot.requestFailed"));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setInfo("");

    if (!/^\d{6}$/.test(otp.trim())) {
      setError(t("auth.verify.invalidFormat"));
      return;
    }

    setLoading(true);
    try {
      const res =
        kind === "confidential"
          ? await verifyConfidentialResetCode(
              confChannel,
              confIdentifier.trim(),
              otp.trim(),
            )
          : await verifyProfessionalResetCode(profEmail.trim(), otp.trim());
      setResetToken(res.resetToken);
      setOtpStep("reset");
    } catch (err) {
      setError(mapError(err, "auth.verify.invalidCode"));
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteOtpReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setInfo("");

    const pwErr = validateNewPasswords();
    if (pwErr) {
      setError(pwErr);
      return;
    }

    setLoading(true);
    try {
      if (kind === "confidential") {
        await completeConfidentialPasswordReset(
          confChannel,
          confIdentifier.trim(),
          resetToken,
          newPassword,
          confirmPassword,
        );
      } else {
        await completeProfessionalPasswordReset(
          profEmail.trim(),
          resetToken,
          newPassword,
          confirmPassword,
        );
      }
      setOtpStep("done");
    } catch (err) {
      setError(mapError(err, "auth.forgot.resetFailed"));
    } finally {
      setLoading(false);
    }
  };

  const handleCopyNewCode = async () => {
    if (!newRecoveryCode) return;
    try {
      await navigator.clipboard.writeText(newRecoveryCode);
      setCopiedNewCode(true);
      setTimeout(() => setCopiedNewCode(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleDownloadNewCode = () => {
    if (!newRecoveryCode) return;
    const content = [
      "SafeLink New Recovery Code",
      "==========================",
      `SafeLink ID: ${anonId.trim()}`,
      `New Recovery Code: ${newRecoveryCode}`,
      "",
      "Your previous recovery code is no longer valid.",
    ].join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `safelink-recovery-${anonId.trim()}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const inputClass =
    "w-full rounded-xl border border-[#2F8F4E]/20 bg-[#FAFBF7] px-4 py-2.5 text-sm text-[#173B28] outline-none transition placeholder:text-[#9AAEA4] focus:border-[#2F8F4E] focus:bg-white focus:ring-2 focus:ring-[#2F8F4E]/10";

  return (
    <main
      className="fixed inset-0 flex items-center justify-center overflow-y-auto bg-[#FAFBF7] bg-cover bg-center bg-no-repeat px-4 py-12"
      style={{
        backgroundImage: "url('/safelink-login-bg.png')",
      }}
    >
      <button
        type="button"
        onClick={() => navigate("/login")}
        className="fixed left-4 top-4 z-20 flex items-center gap-2 rounded-full bg-white/90 px-3.5 py-2 text-sm font-medium text-[#173B28] shadow-sm backdrop-blur-sm transition hover:bg-white sm:left-6 sm:top-6"
      >
        <ArrowLeft size={17} />
        {t("advisorPortal.common.backToLogin").replace(/^←\s*/, "")}
      </button>

      <div className="relative z-10 my-auto w-full max-w-[460px] rounded-[1.5rem] border border-[#2F8F4E]/15 bg-white/95 px-6 py-6 shadow-[0_20px_60px_rgba(23,59,40,0.14)] backdrop-blur-sm sm:px-7">
        <div className="mb-3 flex justify-center">
          <img
            src="/safelink-logo.png"
            alt="SafeLink"
            className="w-[100px] object-contain"
          />
        </div>

        <div className="text-center">
          <h1 className="text-2xl font-bold text-[#173B28]">
            {t("auth.forgot.title")}
          </h1>
          <p className="mt-1 text-xs text-[#6B7F72]">
            {t("auth.forgot.subtitle")}
          </p>
        </div>

        {/* Account Type Tabs */}
        <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl bg-[#FAFBF7] p-1">
          {(["anonymous", "confidential", "professional"] as AccountKind[]).map(
            (tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => switchKind(tab)}
                className={`rounded-lg px-2 py-2 text-xs font-semibold transition ${
                  kind === tab
                    ? "bg-[#2F8F4E] text-white shadow-sm"
                    : "text-[#5B6F62] hover:bg-[#E7F1E3]"
                }`}
              >
                {t(`auth.forgot.tabs.${tab}`)}
              </button>
            ),
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-600"
          >
            {error}
          </div>
        )}

        {info && (
          <div
            role="status"
            className="mt-4 rounded-xl bg-[#E7F1E3] px-3 py-2 text-xs text-[#176B3A]"
          >
            {info}
          </div>
        )}

        {/* ANONYMOUS RECOVERY */}
        {kind === "anonymous" && otpStep !== "done" && (
          <form onSubmit={handleAnonymousReset} className="mt-4 space-y-3.5">
            <div>
              <label
                htmlFor="fp-anon-id"
                className="mb-1 block text-xs font-semibold text-[#173B28]"
              >
                {t("auth.login.idLabel")}
              </label>
              <input
                id="fp-anon-id"
                type="text"
                value={anonId}
                onChange={(e) => setAnonId(e.target.value)}
                placeholder={t("auth.login.idPlaceholder")}
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor="fp-recovery-code"
                className="mb-1 block text-xs font-semibold text-[#173B28]"
              >
                {t("auth.forgot.recoveryCodeLabel")}
              </label>
              <input
                id="fp-recovery-code"
                type="text"
                value={recoveryCode}
                onChange={(e) => setRecoveryCode(e.target.value)}
                placeholder={t("auth.forgot.recoveryCodePlaceholder")}
                className={`${inputClass} font-mono uppercase`}
              />
            </div>

            <div>
              <label
                htmlFor="fp-anon-pass"
                className="mb-1 block text-xs font-semibold text-[#173B28]"
              >
                {t("auth.fields.newPassword")}
              </label>
              <div className="relative">
                <input
                  id="fp-anon-pass"
                  type={showPassword ? "text" : "password"}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  maxLength={72}
                  placeholder={t("auth.fields.passwordPlaceholder")}
                  className={`${inputClass} pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B7F72]"
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="fp-anon-confirm"
                className="mb-1 block text-xs font-semibold text-[#173B28]"
              >
                {t("auth.fields.confirmPassword")}
              </label>
              <input
                id="fp-anon-confirm"
                type={showPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                maxLength={72}
                placeholder={t("auth.fields.confirmPasswordPlaceholder")}
                className={inputClass}
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#2F8F4E] py-2.5 text-sm font-semibold text-white transition hover:bg-[#176B3A] disabled:opacity-60"
            >
              {loading ? t("common.loading") : t("auth.forgot.resetButton")}
            </button>
          </form>
        )}

        {/* ANONYMOUS SUCCESS: NEW RECOVERY CODE */}
        {kind === "anonymous" && otpStep === "done" && (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl bg-[#E7F1E3] p-4">
              <p className="text-xs font-bold text-[#176B3A]">
                {t("auth.forgot.newRecoveryTitle")}
              </p>
              <p className="mt-1 text-xs text-[#365844]">
                {t("auth.forgot.newRecoveryDescription")}
              </p>
              <div className="mt-3 rounded-lg bg-white px-3 py-2.5 text-center font-mono text-sm font-bold tracking-wider text-[#173B28]">
                {newRecoveryCode}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleCopyNewCode}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-[#BFD5C2] bg-white px-3 py-2 text-xs font-semibold text-[#176B3A]"
                >
                  {copiedNewCode ? <Check size={14} /> : <Copy size={14} />}
                  {copiedNewCode ? t("copied") : t("auth.recovery.copyCode")}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadNewCode}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-[#BFD5C2] bg-white px-3 py-2 text-xs font-semibold text-[#176B3A]"
                >
                  <Download size={14} />
                  {t("auth.recovery.downloadCode")}
                </button>
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-2 rounded-xl bg-[#FAFBF7] p-3 text-xs text-[#173B28]">
              <input
                type="checkbox"
                checked={savedNewCode}
                onChange={(e) => setSavedNewCode(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#2F8F4E]"
              />
              <span>{t("auth.recovery.savedCheckbox")}</span>
            </label>

            <button
              type="button"
              disabled={!savedNewCode}
              onClick={() => navigate("/login", { replace: true })}
              className="w-full rounded-xl bg-[#2F8F4E] py-2.5 text-sm font-semibold text-white transition hover:bg-[#176B3A] disabled:opacity-50"
            >
              {t("auth.forgot.returnToLogin")}
            </button>
          </div>
        )}

        {/* CONFIDENTIAL / PROFESSIONAL OTP FLOW */}
        {kind !== "anonymous" && otpStep === "request" && (
          <form onSubmit={handleSendOtp} className="mt-4 space-y-3.5">
            {kind === "confidential" && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#173B28]">
                  {t("auth.forgot.channelLabel")}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(["email", "phone"] as const).map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => {
                        setConfChannel(ch);
                        setConfIdentifier("");
                      }}
                      className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                        confChannel === ch
                          ? "border-[#2F8F4E] bg-[#E7F1E3] text-[#176B3A]"
                          : "border-[#DCE8D9] bg-[#FAFBF7] text-[#5B6F62]"
                      }`}
                    >
                      {t(`auth.confidential.${ch}`)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="fp-identifier"
                className="mb-1 block text-xs font-semibold text-[#173B28]"
              >
                {kind === "professional"
                  ? t("auth.forgot.professionalEmail")
                  : t(`auth.confidential.${confChannel}`)}
              </label>
              <input
                id="fp-identifier"
                type={
                  kind === "professional" || confChannel === "email"
                    ? "email"
                    : "tel"
                }
                value={kind === "professional" ? profEmail : confIdentifier}
                onChange={(e) =>
                  kind === "professional"
                    ? setProfEmail(e.target.value)
                    : setConfIdentifier(e.target.value)
                }
                placeholder={
                  kind === "professional" || confChannel === "email"
                    ? t("auth.confidential.emailPlaceholder")
                    : t("auth.confidential.phonePlaceholder")
                }
                className={inputClass}
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#2F8F4E] py-2.5 text-sm font-semibold text-white transition hover:bg-[#176B3A] disabled:opacity-60"
            >
              {loading ? t("common.loading") : t("auth.forgot.sendCode")}
            </button>
          </form>
        )}

        {kind !== "anonymous" && otpStep === "verify" && (
          <form onSubmit={handleVerifyOtp} className="mt-4 space-y-3.5">
            <div>
              <label
                htmlFor="fp-otp"
                className="mb-1 block text-xs font-semibold text-[#173B28]"
              >
                {t("advisorPortal.verifyOtp.code")}
              </label>
              <input
                id="fp-otp"
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                placeholder={t("auth.verify.codePlaceholder")}
                className={`${inputClass} text-center font-mono text-lg tracking-[0.4em]`}
              />
            </div>

            <button
              type="submit"
              disabled={loading || otp.length !== 6}
              className="w-full rounded-xl bg-[#2F8F4E] py-2.5 text-sm font-semibold text-white transition hover:bg-[#176B3A] disabled:opacity-60"
            >
              {loading ? t("common.loading") : t("auth.verify.verifyButton")}
            </button>
          </form>
        )}

        {kind !== "anonymous" && otpStep === "reset" && (
          <form onSubmit={handleCompleteOtpReset} className="mt-4 space-y-3.5">
            <div>
              <label
                htmlFor="fp-otp-new-pw"
                className="mb-1 block text-xs font-semibold text-[#173B28]"
              >
                {t("auth.fields.newPassword")}
              </label>
              <div className="relative">
                <input
                  id="fp-otp-new-pw"
                  type={showPassword ? "text" : "password"}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  maxLength={72}
                  placeholder={t("auth.fields.passwordPlaceholder")}
                  className={`${inputClass} pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B7F72]"
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="fp-otp-confirm-pw"
                className="mb-1 block text-xs font-semibold text-[#173B28]"
              >
                {t("auth.fields.confirmPassword")}
              </label>
              <input
                id="fp-otp-confirm-pw"
                type={showPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                maxLength={72}
                placeholder={t("auth.fields.confirmPasswordPlaceholder")}
                className={inputClass}
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#2F8F4E] py-2.5 text-sm font-semibold text-white transition hover:bg-[#176B3A] disabled:opacity-60"
            >
              {loading ? t("common.loading") : t("auth.forgot.resetButton")}
            </button>
          </form>
        )}

        {kind !== "anonymous" && otpStep === "done" && (
          <div className="mt-4 space-y-4 text-center">
            <div className="rounded-xl bg-[#E7F1E3] p-4 text-sm font-medium text-[#176B3A]">
              {t("auth.forgot.passwordUpdated")}
            </div>
            <button
              type="button"
              onClick={() => navigate("/login", { replace: true })}
              className="w-full rounded-xl bg-[#2F8F4E] py-2.5 text-sm font-semibold text-white transition hover:bg-[#176B3A]"
            >
              {t("auth.forgot.returnToLogin")}
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
