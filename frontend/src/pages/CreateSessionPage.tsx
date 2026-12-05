import { useState } from "react";
import { ArrowLeft, Eye, EyeOff, Lock, Shield, UserCheck } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useLanguage, type Language } from "../context/LanguageContext";
import {
  ApiClientError,
  registerAnonymousAccount,
  registerConfidentialAccount,
  type ConfidentialGender,
  type ConfidentialProfileData,
  type SafeContactMethod,
} from "../api/authApi";
import { saveAuthSession } from "../services/auth";
import { reconnectSocket } from "../services/socket";

export interface CreatedAccountInfo {
  safelinkId: string;
  accountType: "anonymous" | "confidential";
  recoveryCode?: string;
  profile?: ConfidentialProfileData;
}

interface CreateSessionPageProps {
  onSessionCreated: (info: CreatedAccountInfo) => void;
  onBack: () => void;
}

type RegistrationStep = "choose" | "anonymous" | "confidential";

function CreateSessionPage({
  onSessionCreated,
  onBack,
}: CreateSessionPageProps) {
  const navigate = useNavigate();
  const { language, setLanguage } = useLanguage();
  const { t } = useTranslation();

  const [step, setStep] = useState<RegistrationStep>("choose");

  // Shared password fields
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Confidential optional fields
  const [name, setName] = useState("");
  const [age, setAge] = useState("");
  const [gender, setGender] = useState<ConfidentialGender>("prefer_not_to_say");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [preferredMethod, setPreferredMethod] =
    useState<SafeContactMethod>("in_app_only");
  const [safeToCall, setSafeToCall] = useState(false);
  const [safeToLeaveMessage, setSafeToLeaveMessage] = useState(false);
  const [doNotContact, setDoNotContact] = useState(false);

  const [isCreating, setIsCreating] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const resetFormState = (nextStep: RegistrationStep) => {
    setErrorMessage("");
    setPassword("");
    setConfirmPassword("");
    setShowPassword(false);
    setStep(nextStep);
  };

  const validatePasswordFields = (): string | null => {
    if (!password) {
      return t("auth.errors.passwordRequired");
    }
    if (password.length < 8 || password.length > 72) {
      return t("auth.errors.passwordLength");
    }
    if (password !== confirmPassword) {
      return t("auth.errors.passwordsMismatch");
    }
    return null;
  };

  const mapApiError = (err: unknown): string => {
    if (err instanceof ApiClientError) {
      if (err.code === "CONFLICT") return t("auth.errors.contactConflict");
      if (err.code === "RATE_LIMITED") return t("auth.errors.rateLimited");
      if (err.code === "NETWORK_ERROR") return t("auth.errors.network");
      if (err.code === "VALIDATION_ERROR") return t("auth.errors.checkFields");
    }
    return t("sessionForm.createError");
  };

  const handleAnonymousSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");

    const pwError = validatePasswordFields();
    if (pwError) {
      setErrorMessage(pwError);
      return;
    }

    setIsCreating(true);
    try {
      const response = await registerAnonymousAccount(password, language);
      saveAuthSession({
        token: response.token,
        role: "survivor",
        id: response.session.safelink_id,
        mustChangePassword: false,
        session: response.session,
      });
      reconnectSocket();
      onSessionCreated({
        safelinkId: response.session.safelink_id,
        accountType: "anonymous",
        recoveryCode: response.recovery_code,
      });
    } catch (err) {
      setErrorMessage(mapApiError(err));
    } finally {
      setIsCreating(false);
    }
  };

  const handleConfidentialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");

    const pwError = validatePasswordFields();
    if (pwError) {
      setErrorMessage(pwError);
      return;
    }

    let parsedAge: number | null = null;
    if (age.trim()) {
      const num = Number(age.trim());
      if (!Number.isInteger(num) || num < 1 || num > 120) {
        setErrorMessage(t("auth.errors.invalidAge"));
        return;
      }
      parsedAge = num;
    }

    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMessage(t("auth.errors.invalidEmail"));
      return;
    }

    if (phone.trim() && phone.trim().replace(/[\s()-]/g, "").length < 7) {
      setErrorMessage(t("auth.errors.invalidPhone"));
      return;
    }

    setIsCreating(true);
    try {
      const response = await registerConfidentialAccount({
        password,
        preferred_language: language,
        name: name.trim() || undefined,
        age: parsedAge,
        gender,
        phone: phone.trim() || null,
        email: email.trim() || null,
        safe_contact_preferences: {
          preferred_method: preferredMethod,
          safe_to_call: safeToCall,
          safe_to_leave_message: safeToLeaveMessage,
          do_not_contact: doNotContact,
        },
      });
      saveAuthSession({
        token: response.token,
        role: "survivor",
        id: response.session.safelink_id,
        mustChangePassword: false,
        session: response.session,
      });
      reconnectSocket();
      onSessionCreated({
        safelinkId: response.session.safelink_id,
        accountType: "confidential",
        profile: response.profile,
      });
    } catch (err) {
      setErrorMessage(mapApiError(err));
    } finally {
      setIsCreating(false);
    }
  };

  const inputClass =
    "w-full rounded-xl border border-[#2F8F4E]/25 bg-[#FAFBF7] px-4 py-2.5 text-sm text-[#173B28] outline-none transition placeholder:text-[#91A197] focus:border-[#2F8F4E] focus:bg-white focus:ring-2 focus:ring-[#2F8F4E]/15";

  return (
    <main
      className="fixed inset-0 flex items-center justify-center overflow-y-auto bg-[#FAFBF7] bg-cover bg-center bg-no-repeat px-4 py-14"
      style={{
        backgroundImage: "url('/safelink-login-bg.png')",
      }}
    >
      <button
        type="button"
        onClick={() => (step === "choose" ? onBack() : resetFormState("choose"))}
        className="fixed left-4 top-4 z-20 flex items-center gap-2 rounded-full bg-white/90 px-3.5 py-2 text-sm font-medium text-[#173B28] shadow-sm backdrop-blur-sm transition hover:bg-white sm:left-6 sm:top-6"
      >
        <ArrowLeft size={17} />
        {t("back")}
      </button>

      <div className="relative z-10 my-auto w-full max-w-[680px] rounded-3xl border border-white/70 bg-white/95 px-6 py-6 shadow-xl backdrop-blur-sm sm:px-8 sm:py-7">
        <div className="flex h-[54px] items-center justify-center">
          <img
            src="/safelink-logo.png"
            alt="SafeLink"
            className="block h-auto max-h-[52px] w-[108px] object-contain"
          />
        </div>

        {step === "choose" && (
          <div>
            <div className="mt-2 text-center">
              <h1 className="text-2xl font-bold tracking-tight text-[#173B28]">
                {t("auth.register.chooseTitle")}
              </h1>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-[#5B6F62]">
                {t("auth.register.chooseSubtitle")}
              </p>
            </div>

            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              {/* Card A: Anonymous User */}
              <button
                type="button"
                onClick={() => resetFormState("anonymous")}
                className="group flex flex-col justify-between rounded-2xl border border-[#2F8F4E]/25 bg-[#FAFBF7] p-5 text-left transition hover:border-[#2F8F4E] hover:bg-[#E7F1E3]/60 focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
              >
                <div>
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#E7F1E3] text-[#176B3A] transition group-hover:bg-[#2F8F4E] group-hover:text-white">
                    <Shield size={21} />
                  </div>
                  <h2 className="mt-4 text-lg font-bold text-[#173B28]">
                    {t("auth.register.anonymousCardTitle")}
                  </h2>
                  <p className="mt-2 text-sm leading-5 text-[#5B6F62]">
                    {t("auth.register.anonymousCardDescription")}
                  </p>
                </div>
                <span className="mt-5 inline-flex items-center gap-1 text-sm font-semibold text-[#176B3A]">
                  {t("auth.register.chooseAnonymous")} →
                </span>
              </button>

              {/* Card B: Confidential User */}
              <button
                type="button"
                onClick={() => resetFormState("confidential")}
                className="group flex flex-col justify-between rounded-2xl border border-[#2F8F4E]/25 bg-[#FAFBF7] p-5 text-left transition hover:border-[#2F8F4E] hover:bg-[#E7F1E3]/60 focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
              >
                <div>
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#E7F1E3] text-[#176B3A] transition group-hover:bg-[#2F8F4E] group-hover:text-white">
                    <UserCheck size={21} />
                  </div>
                  <h2 className="mt-4 text-lg font-bold text-[#173B28]">
                    {t("auth.register.confidentialCardTitle")}
                  </h2>
                  <p className="mt-2 text-sm leading-5 text-[#5B6F62]">
                    {t("auth.register.confidentialCardDescription")}
                  </p>
                </div>
                <span className="mt-5 inline-flex items-center gap-1 text-sm font-semibold text-[#176B3A]">
                  {t("auth.register.chooseConfidential")} →
                </span>
              </button>
            </div>

            <div className="mt-6 text-center text-xs text-[#5B6F62]">
              {t("auth.register.alreadyHaveAccount")}{" "}
              <button
                type="button"
                onClick={() => navigate("/login")}
                className="font-semibold text-[#176B3A] hover:underline"
              >
                {t("auth.login.loginButton")}
              </button>
            </div>
          </div>
        )}

        {step === "anonymous" && (
          <form onSubmit={handleAnonymousSubmit} className="mt-3 space-y-4">
            <div className="text-center">
              <h1 className="text-2xl font-bold text-[#173B28]">
                {t("auth.register.anonymousFormTitle")}
              </h1>
              <p className="mt-1 text-sm text-[#5B6F62]">
                {t("auth.register.anonymousFormSubtitle")}
              </p>
            </div>

            <div>
              <label
                htmlFor="anon-language"
                className="mb-1.5 block text-sm font-semibold text-[#173B28]"
              >
                {t("chooseLanguage")}
              </label>
              <select
                id="anon-language"
                value={language}
                onChange={(e) => setLanguage(e.target.value as Language)}
                className={inputClass}
              >
                <option value="en">{t("language.en")}</option>
                <option value="am">{t("language.am")}</option>
                <option value="om">{t("language.om")}</option>
                <option value="ti">{t("language.ti")}</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="anon-password"
                className="mb-1.5 block text-sm font-semibold text-[#173B28]"
              >
                {t("auth.fields.password")}
              </label>
              <div className="relative">
                <input
                  id="anon-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t("auth.fields.passwordPlaceholder")}
                  maxLength={72}
                  autoComplete="new-password"
                  className={`${inputClass} pr-11`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={t(showPassword ? "login.hide" : "login.show")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#6B7F72] hover:text-[#176B3A]"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              <p className="mt-1 text-xs text-[#6B7F72]">
                {t("auth.fields.passwordHint")}
              </p>
            </div>

            <div>
              <label
                htmlFor="anon-confirm-password"
                className="mb-1.5 block text-sm font-semibold text-[#173B28]"
              >
                {t("auth.fields.confirmPassword")}
              </label>
              <input
                id="anon-confirm-password"
                type={showPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder={t("auth.fields.confirmPasswordPlaceholder")}
                maxLength={72}
                autoComplete="new-password"
                className={inputClass}
              />
            </div>

            <div className="rounded-xl border border-[#2F8F4E]/20 bg-[#E7F1E3]/70 px-3.5 py-2.5 text-xs leading-5 text-[#365844]">
              {t("auth.register.anonymousHonestWarning")}
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                {errorMessage}
              </div>
            )}

            <button
              type="submit"
              disabled={isCreating}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2F8F4E] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#176B3A] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isCreating ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  {t("auth.register.creating")}
                </>
              ) : (
                t("auth.register.createAnonymousButton")
              )}
            </button>
          </form>
        )}

        {step === "confidential" && (
          <form onSubmit={handleConfidentialSubmit} className="mt-3 space-y-4">
            <div className="text-center">
              <h1 className="text-2xl font-bold text-[#173B28]">
                {t("auth.register.confidentialFormTitle")}
              </h1>
              <p className="mt-1 text-sm text-[#5B6F62]">
                {t("auth.register.confidentialFormSubtitle")}
              </p>
            </div>

            <div className="flex items-start gap-2.5 rounded-xl border border-[#2F8F4E]/20 bg-[#E7F1E3]/70 px-3.5 py-2.5 text-xs leading-5 text-[#365844]">
              <Lock size={15} className="mt-0.5 shrink-0 text-[#176B3A]" />
              <span>{t("auth.register.confidentialPrivacyNote")}</span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="conf-name"
                  className="mb-1 block text-xs font-semibold text-[#173B28]"
                >
                  {t("auth.confidential.name")} ({t("sessionForm.optional")})
                </label>
                <input
                  id="conf-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t("auth.confidential.namePlaceholder")}
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor="conf-age"
                  className="mb-1 block text-xs font-semibold text-[#173B28]"
                >
                  {t("auth.confidential.age")} ({t("sessionForm.optional")})
                </label>
                <input
                  id="conf-age"
                  type="number"
                  min={1}
                  max={120}
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  placeholder={t("auth.confidential.agePlaceholder")}
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor="conf-gender"
                  className="mb-1 block text-xs font-semibold text-[#173B28]"
                >
                  {t("auth.confidential.gender")} ({t("sessionForm.optional")})
                </label>
                <select
                  id="conf-gender"
                  value={gender}
                  onChange={(e) =>
                    setGender(e.target.value as ConfidentialGender)
                  }
                  className={inputClass}
                >
                  <option value="prefer_not_to_say">
                    {t("auth.confidential.genderOptions.preferNotToSay")}
                  </option>
                  <option value="female">
                    {t("auth.confidential.genderOptions.female")}
                  </option>
                  <option value="male">
                    {t("auth.confidential.genderOptions.male")}
                  </option>
                  <option value="non_binary">
                    {t("auth.confidential.genderOptions.nonBinary")}
                  </option>
                  <option value="other">
                    {t("auth.confidential.genderOptions.other")}
                  </option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="conf-language"
                  className="mb-1 block text-xs font-semibold text-[#173B28]"
                >
                  {t("chooseLanguage")}
                </label>
                <select
                  id="conf-language"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as Language)}
                  className={inputClass}
                >
                  <option value="en">{t("language.en")}</option>
                  <option value="am">{t("language.am")}</option>
                  <option value="om">{t("language.om")}</option>
                  <option value="ti">{t("language.ti")}</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="conf-email"
                  className="mb-1 block text-xs font-semibold text-[#173B28]"
                >
                  {t("auth.confidential.email")} ({t("sessionForm.optional")})
                </label>
                <input
                  id="conf-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t("auth.confidential.emailPlaceholder")}
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor="conf-phone"
                  className="mb-1 block text-xs font-semibold text-[#173B28]"
                >
                  {t("auth.confidential.phone")} ({t("sessionForm.optional")})
                </label>
                <input
                  id="conf-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder={t("auth.confidential.phonePlaceholder")}
                  className={inputClass}
                />
              </div>
            </div>

            {/* Safe contact preferences */}
            <div className="rounded-2xl border border-[#DCE8D9] bg-[#FAFBF7] p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-[#176B3A]">
                {t("auth.confidential.safeContactTitle")}
              </p>

              <div className="mt-3">
                <label
                  htmlFor="conf-method"
                  className="mb-1 block text-xs font-semibold text-[#173B28]"
                >
                  {t("auth.confidential.preferredMethod")}
                </label>
                <select
                  id="conf-method"
                  value={preferredMethod}
                  onChange={(e) =>
                    setPreferredMethod(e.target.value as SafeContactMethod)
                  }
                  className={inputClass}
                >
                  <option value="in_app_only">
                    {t("auth.confidential.methods.inAppOnly")}
                  </option>
                  <option value="none">
                    {t("auth.confidential.methods.none")}
                  </option>
                  <option value="email">
                    {t("auth.confidential.methods.email")}
                  </option>
                  <option value="phone">
                    {t("auth.confidential.methods.phone")}
                  </option>
                  <option value="sms">
                    {t("auth.confidential.methods.sms")}
                  </option>
                </select>
              </div>

              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                <label className="flex items-center gap-2 text-xs text-[#173B28]">
                  <input
                    type="checkbox"
                    checked={safeToCall}
                    onChange={(e) => setSafeToCall(e.target.checked)}
                    className="h-4 w-4 accent-[#2F8F4E]"
                  />
                  {t("auth.confidential.safeToCall")}
                </label>
                <label className="flex items-center gap-2 text-xs text-[#173B28]">
                  <input
                    type="checkbox"
                    checked={safeToLeaveMessage}
                    onChange={(e) => setSafeToLeaveMessage(e.target.checked)}
                    className="h-4 w-4 accent-[#2F8F4E]"
                  />
                  {t("auth.confidential.safeToLeaveMessage")}
                </label>
                <label className="flex items-center gap-2 text-xs text-[#173B28]">
                  <input
                    type="checkbox"
                    checked={doNotContact}
                    onChange={(e) => setDoNotContact(e.target.checked)}
                    className="h-4 w-4 accent-[#2F8F4E]"
                  />
                  {t("auth.confidential.doNotContact")}
                </label>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="conf-password"
                  className="mb-1 block text-xs font-semibold text-[#173B28]"
                >
                  {t("auth.fields.password")}
                </label>
                <div className="relative">
                  <input
                    id="conf-password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t("auth.fields.passwordPlaceholder")}
                    maxLength={72}
                    autoComplete="new-password"
                    className={`${inputClass} pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={t(showPassword ? "login.hide" : "login.show")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#6B7F72] hover:text-[#176B3A]"
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="conf-confirm-password"
                  className="mb-1 block text-xs font-semibold text-[#173B28]"
                >
                  {t("auth.fields.confirmPassword")}
                </label>
                <input
                  id="conf-confirm-password"
                  type={showPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder={t("auth.fields.confirmPasswordPlaceholder")}
                  maxLength={72}
                  autoComplete="new-password"
                  className={inputClass}
                />
              </div>
            </div>

            <p className="text-xs text-[#6B7F72]">
              {t("auth.fields.passwordHint")}
            </p>

            {errorMessage && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                {errorMessage}
              </div>
            )}

            <button
              type="submit"
              disabled={isCreating}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2F8F4E] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#176B3A] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isCreating ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  {t("auth.register.creating")}
                </>
              ) : (
                t("auth.register.createConfidentialButton")
              )}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}

export default CreateSessionPage;
