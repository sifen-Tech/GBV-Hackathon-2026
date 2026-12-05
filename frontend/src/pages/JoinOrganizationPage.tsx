import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Eye,
  EyeOff,
  Lock,
  Shield,
  UserCheck,
} from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import axios from "axios";
import QuickExit from "../components/QuickExit";
import { useLanguage, type Language } from "../context/LanguageContext";
import type {
  ConfidentialGender,
  SafeContactMethod,
} from "../api/authApi";
import {
  joinOrganizationExistingAccount,
  registerAnonymousViaInvite,
  registerConfidentialViaInvite,
  validateOrgInvite,
} from "../api/organizationApi";
import { getAuthRole, getAuthToken, saveAuthSession } from "../services/auth";
import { reconnectSocket } from "../services/socket";
import type { CreatedAccountInfo } from "./CreateSessionPage";

interface JoinOrganizationPageProps {
  onSessionCreated: (info: CreatedAccountInfo) => void;
}

export default function JoinOrganizationPage({
  onSessionCreated,
}: JoinOrganizationPageProps) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { t } = useTranslation();
  const { language, setLanguage } = useLanguage();

  const initialToken = searchParams.get("invite") || "";
  const isLoggedInSurvivor =
    Boolean(getAuthToken()) && getAuthRole() === "survivor";

  const [lookupMode, setLookupMode] = useState<"token" | "employee_id">(
    initialToken ? "token" : "token",
  );
  const [inviteToken, setInviteToken] = useState(initialToken);
  const [orgCode, setOrgCode] = useState("");
  const [employeeId, setEmployeeId] = useState("");

  const [validated, setValidated] = useState<{
    organization_name: string;
    plan_name: string;
  } | null>(null);

  const [accountChoice, setAccountChoice] = useState<
    "choose" | "anonymous" | "confidential"
  >("choose");

  // Account creation fields
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [gender, setGender] = useState<ConfidentialGender>("prefer_not_to_say");
  const [preferredMethod, setPreferredMethod] =
    useState<SafeContactMethod>("in_app_only");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const currentLookup =
    lookupMode === "token"
      ? { inviteToken: inviteToken.trim() }
      : { orgCode: orgCode.trim().toUpperCase(), employeeId: employeeId.trim() };

  useEffect(() => {
    if (initialToken) {
      void validateOrgInvite({ inviteToken: initialToken })
        .then((res) =>
          setValidated({
            organization_name: res.organization_name,
            plan_name: res.plan_name,
          }),
        )
        .catch(() => {
          setError(t("org.join.invalidInvite"));
        });
    }
  }, [initialToken, t]);

  const handleValidate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");
    setLoading(true);
    try {
      const res = await validateOrgInvite(currentLookup);
      setValidated({
        organization_name: res.organization_name,
        plan_name: res.plan_name,
      });
    } catch {
      setValidated(null);
      setError(t("org.join.invalidInvite"));
    } finally {
      setLoading(false);
    }
  };

  const handleJoinExisting = async () => {
    setError("");
    setLoading(true);
    try {
      await joinOrganizationExistingAccount(currentLookup);
      setSuccessMsg(t("org.join.joinedExistingSuccess"));
      setTimeout(() => {
        navigate("/user/profile", { replace: true });
      }, 1200);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(err.response?.data?.message || t("org.join.invalidInvite"));
      } else {
        setError(t("org.join.invalidInvite"));
      }
    } finally {
      setLoading(false);
    }
  };

  const validatePasswordFields = (): string | null => {
    if (!password) return t("auth.errors.passwordRequired");
    if (password.length < 8 || password.length > 72) {
      return t("auth.errors.passwordLength");
    }
    if (password !== confirmPassword) {
      return t("auth.errors.passwordsMismatch");
    }
    return null;
  };

  const handleCreateAnonymous = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const pwErr = validatePasswordFields();
    if (pwErr) {
      setError(pwErr);
      return;
    }
    setLoading(true);
    try {
      const res = await registerAnonymousViaInvite({
        ...currentLookup,
        password,
        language,
      });
      saveAuthSession({
        token: res.token,
        role: "survivor",
        id: res.session.safelink_id,
        mustChangePassword: false,
        session: res.session,
      });
      reconnectSocket();
      onSessionCreated({
        safelinkId: res.session.safelink_id,
        accountType: "anonymous",
        recoveryCode: res.recovery_code,
      });
      navigate("/session-created", { replace: true });
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(err.response?.data?.message || t("org.join.invalidInvite"));
      } else {
        setError(t("org.join.invalidInvite"));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCreateConfidential = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const pwErr = validatePasswordFields();
    if (pwErr) {
      setError(pwErr);
      return;
    }
    setLoading(true);
    try {
      const res = await registerConfidentialViaInvite({
        ...currentLookup,
        password,
        preferred_language: language,
        name: name.trim() || undefined,
        email: email.trim() || null,
        phone: phone.trim() || null,
        gender,
        safe_contact_preferences: {
          preferred_method: preferredMethod,
          safe_to_call: false,
          safe_to_leave_message: false,
          do_not_contact: false,
        },
      });
      saveAuthSession({
        token: res.token,
        role: "survivor",
        id: res.session.safelink_id,
        mustChangePassword: false,
        session: res.session,
      });
      reconnectSocket();
      onSessionCreated({
        safelinkId: res.session.safelink_id,
        accountType: "confidential",
        profile: res.profile,
      });
      navigate("/session-created", { replace: true });
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(err.response?.data?.message || t("org.join.invalidInvite"));
      } else {
        setError(t("org.join.invalidInvite"));
      }
    } finally {
      setLoading(false);
    }
  };

  const inputClass =
    "w-full rounded-xl border border-[#2F8F4E]/25 bg-[#FAFBF7] px-4 py-2.5 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E] focus:bg-white";

  return (
    <main
      className="min-h-screen bg-[#FAFBF7] bg-cover bg-center bg-no-repeat px-4 py-16 text-[#173B28]"
      style={{ backgroundImage: "url('/safelink-login-bg.png')" }}
    >
      <QuickExit />

      <button
        type="button"
        onClick={() => navigate(isLoggedInSurvivor ? "/user/profile" : "/support")}
        className="fixed left-4 top-4 z-20 flex items-center gap-2 rounded-full bg-white/90 px-3.5 py-2 text-sm font-medium text-[#173B28] shadow-sm backdrop-blur-sm transition hover:bg-white sm:left-6 sm:top-6"
      >
        <ArrowLeft size={17} />
        {t("back")}
      </button>

      <div className="mx-auto max-w-xl rounded-3xl border border-white/70 bg-white/95 p-6 shadow-xl backdrop-blur-sm sm:p-8">
        <div className="text-center">
          <img
            src="/safelink-logo.png"
            alt="SafeLink"
            className="mx-auto h-12 w-auto object-contain"
          />
          <h1 className="mt-3 text-2xl font-bold text-[#173B28]">
            {t("org.join.title")}
          </h1>
          <p className="mt-1 text-sm text-[#5B6F62]">{t("org.join.subtitle")}</p>
        </div>

        {/* Employee Privacy Notice & Work Device Warning */}
        <div className="mt-5 space-y-2.5">
          <div className="flex items-start gap-2.5 rounded-xl border border-[#2F8F4E]/25 bg-[#E7F1E3]/80 p-3.5 text-xs leading-5 text-[#173B28]">
            <Lock size={16} className="mt-0.5 shrink-0 text-[#176B3A]" />
            <span>{t("org.join.employeePrivacyNotice")}</span>
          </div>
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs leading-5 text-amber-900">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-700" />
            <span>{t("org.join.workDeviceWarning")}</span>
          </div>
        </div>

        {!validated && (
          <form onSubmit={handleValidate} className="mt-5 space-y-4">
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#FAFBF7] p-1">
              <button
                type="button"
                onClick={() => setLookupMode("token")}
                className={`rounded-lg px-3 py-2 text-xs font-semibold ${
                  lookupMode === "token"
                    ? "bg-[#2F8F4E] text-white"
                    : "text-[#5B6F62]"
                }`}
              >
                {t("org.join.useInviteCode")}
              </button>
              <button
                type="button"
                onClick={() => setLookupMode("employee_id")}
                className={`rounded-lg px-3 py-2 text-xs font-semibold ${
                  lookupMode === "employee_id"
                    ? "bg-[#2F8F4E] text-white"
                    : "text-[#5B6F62]"
                }`}
              >
                {t("org.join.useEmployeeId")}
              </button>
            </div>

            {lookupMode === "token" ? (
              <div>
                <label className="mb-1 block text-xs font-semibold">
                  {t("org.join.inviteCodeLabel")}
                </label>
                <input
                  type="text"
                  value={inviteToken}
                  onChange={(e) => setInviteToken(e.target.value)}
                  placeholder={t("org.join.inviteCodePlaceholder")}
                  className={inputClass}
                />
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">
                    {t("org.invitations.orgCodeLabel")}
                  </label>
                  <input
                    type="text"
                    value={orgCode}
                    onChange={(e) => setOrgCode(e.target.value)}
                    placeholder="ORG-2026-XXXXXX"
                    className={`${inputClass} font-mono uppercase`}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">
                    {t("org.join.employeeIdLabel")}
                  </label>
                  <input
                    type="text"
                    value={employeeId}
                    onChange={(e) => setEmployeeId(e.target.value)}
                    placeholder="EMP-1042"
                    className={inputClass}
                  />
                </div>
              </div>
            )}

            {error && (
              <div role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#2F8F4E] py-3 text-sm font-semibold text-white hover:bg-[#176B3A] disabled:opacity-60"
            >
              {loading ? t("common.loading") : t("org.join.verifyInviteButton")}
            </button>
          </form>
        )}

        {validated && (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] p-4 text-xs">
              <p className="font-semibold text-[#176B3A]">
                {t("org.join.inviteValidFor", { org: validated.organization_name })}
              </p>
              <p className="mt-1 text-[#5B6F62]">
                {t("org.overview.currentPlan")}: <strong>{validated.plan_name}</strong>
              </p>
            </div>

            {isLoggedInSurvivor ? (
              <div className="space-y-3">
                <p className="text-xs leading-5 text-[#5B6F62]">
                  {t("org.join.existingAccountDescription")}
                </p>
                {error && (
                  <div className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">
                    {error}
                  </div>
                )}
                {successMsg && (
                  <div className="rounded-xl bg-[#E7F1E3] px-3 py-2 text-xs font-semibold text-[#176B3A]">
                    {successMsg}
                  </div>
                )}
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleJoinExisting}
                  className="w-full rounded-xl bg-[#2F8F4E] py-3 text-sm font-semibold text-white hover:bg-[#176B3A] disabled:opacity-60"
                >
                  {loading ? t("common.loading") : t("org.join.joinExistingButton")}
                </button>
              </div>
            ) : (
              <>
                {accountChoice === "choose" && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setAccountChoice("anonymous")}
                      className="rounded-2xl border border-[#2F8F4E]/25 bg-[#FAFBF7] p-4 text-left transition hover:border-[#2F8F4E] hover:bg-[#E7F1E3]/60"
                    >
                      <Shield size={20} className="text-[#176B3A]" />
                      <h2 className="mt-2 font-bold text-[#173B28]">
                        {t("auth.register.anonymousCardTitle")}
                      </h2>
                      <p className="mt-1 text-xs text-[#5B6F62]">
                        {t("auth.register.anonymousCardDescription")}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setAccountChoice("confidential")}
                      className="rounded-2xl border border-[#2F8F4E]/25 bg-[#FAFBF7] p-4 text-left transition hover:border-[#2F8F4E] hover:bg-[#E7F1E3]/60"
                    >
                      <UserCheck size={20} className="text-[#176B3A]" />
                      <h2 className="mt-2 font-bold text-[#173B28]">
                        {t("auth.register.confidentialCardTitle")}
                      </h2>
                      <p className="mt-1 text-xs text-[#5B6F62]">
                        {t("auth.register.confidentialCardDescription")}
                      </p>
                    </button>
                  </div>
                )}

                {accountChoice !== "choose" && (
                  <form
                    onSubmit={
                      accountChoice === "anonymous"
                        ? handleCreateAnonymous
                        : handleCreateConfidential
                    }
                    className="space-y-3.5"
                  >
                    <button
                      type="button"
                      onClick={() => setAccountChoice("choose")}
                      className="text-xs font-semibold text-[#176B3A] hover:underline"
                    >
                      ← {t("org.join.changeAccountType")}
                    </button>

                    <div>
                      <label className="mb-1 block text-xs font-semibold">
                        {t("chooseLanguage")}
                      </label>
                      <select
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

                    {accountChoice === "confidential" && (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <input
                          type="text"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder={`${t("auth.confidential.name")} (${t("sessionForm.optional")})`}
                          className={inputClass}
                        />
                        <select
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
                        <input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder={`${t("auth.confidential.email")} (${t("sessionForm.optional")})`}
                          className={inputClass}
                        />
                        <input
                          type="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder={`${t("auth.confidential.phone")} (${t("sessionForm.optional")})`}
                          className={inputClass}
                        />
                        <select
                          value={preferredMethod}
                          onChange={(e) =>
                            setPreferredMethod(e.target.value as SafeContactMethod)
                          }
                          className={`${inputClass} sm:col-span-2`}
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
                    )}

                    <div className="relative">
                      <input
                        type={showPassword ? "text" : "password"}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={t("auth.fields.passwordPlaceholder")}
                        maxLength={72}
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

                    <input
                      type={showPassword ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder={t("auth.fields.confirmPasswordPlaceholder")}
                      maxLength={72}
                      className={inputClass}
                    />

                    {error && (
                      <div role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">
                        {error}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full rounded-xl bg-[#2F8F4E] py-3 text-sm font-semibold text-white hover:bg-[#176B3A] disabled:opacity-60"
                    >
                      {loading
                        ? t("auth.register.creating")
                        : accountChoice === "anonymous"
                          ? t("auth.register.createAnonymousButton")
                          : t("auth.register.createConfidentialButton")}
                    </button>
                  </form>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
