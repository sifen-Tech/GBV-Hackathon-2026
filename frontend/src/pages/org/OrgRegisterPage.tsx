import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Building2,
  Check,
  Copy,
  Eye,
  EyeOff,
  Lock,
  MailCheck,
  ShieldCheck,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import axios from "axios";
import {
  fetchPublicPlans,
  registerOrganizationAccount,
  resendOrganizationEmailCode,
  verifyOrganizationEmailCode,
  type OrganizationType,
  type PlanItem,
} from "../../api/organizationApi";
import { saveAuthSession } from "../../services/auth";

const ORG_TYPES: OrganizationType[] = [
  "ngo",
  "company",
  "hospital",
  "university",
  "government_body",
  "other",
];

export default function OrgRegisterPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();

  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [step, setStep] = useState<"form" | "verify">("form");

  // Form fields
  const [name, setName] = useState("");
  const [type, setType] = useState<OrganizationType>("ngo");
  const [contactPerson, setContactPerson] = useState("");
  const [contactPosition, setContactPosition] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("Ethiopia");
  const [approxEmployees, setApproxEmployees] = useState("");
  const [website, setWebsite] = useState("");
  const [description, setDescription] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [planCode, setPlanCode] = useState("basic");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [privacyAgreed, setPrivacyAgreed] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  // Post-registration verify step
  const [createdOrgId, setCreatedOrgId] = useState("");
  const [authToken, setAuthToken] = useState("");
  const [copiedId, setCopiedId] = useState(false);
  const [otp, setOtp] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verifyMsg, setVerifyMsg] = useState("");
  const [emailVerified, setEmailVerified] = useState(false);

  useEffect(() => {
    void fetchPublicPlans()
      .then((list) => {
        setPlans(list);
        if (list.length > 0) setPlanCode(list[0].code);
      })
      .catch(() => {});
  }, []);

  const inputClass =
    "w-full rounded-xl border border-[#2F8F4E]/25 bg-[#FAFBF7] px-4 py-2.5 text-sm text-[#173B28] outline-none transition placeholder:text-[#91A197] focus:border-[#2F8F4E] focus:bg-white focus:ring-2 focus:ring-[#2F8F4E]/15";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    const empCount = Number(approxEmployees);
    if (
      !name.trim() ||
      !contactPerson.trim() ||
      !contactPosition.trim() ||
      !contactEmail.trim() ||
      !phone.trim() ||
      !address.trim() ||
      !country.trim()
    ) {
      setError(t("org.register.errors.requiredFields"));
      return;
    }
    if (!Number.isInteger(empCount) || empCount < 1) {
      setError(t("org.register.errors.invalidEmployees"));
      return;
    }
    if (!privacyAgreed) {
      setError(t("org.register.errors.agreementRequired"));
      return;
    }
    if (password.length < 8 || password.length > 72) {
      setError(t("auth.errors.passwordLength"));
      return;
    }
    if (password !== confirmPassword) {
      setError(t("auth.errors.passwordsMismatch"));
      return;
    }

    setSubmitting(true);
    try {
      const res = await registerOrganizationAccount({
        name: name.trim(),
        type,
        contact_person: contactPerson.trim(),
        contact_position: contactPosition.trim(),
        contact_email: contactEmail.trim(),
        phone: phone.trim(),
        address: address.trim(),
        city: city.trim() || address.trim(),
        country: country.trim(),
        approximate_employees: empCount,
        website: website.trim() || undefined,
        description: description.trim() || undefined,
        registration_number: registrationNumber.trim() || undefined,
        password,
        confirm_password: confirmPassword,
        privacy_agreement_accepted: true,
        plan_code: planCode,
      });

      saveAuthSession({
        token: res.token,
        role: "organization",
        id: res.id,
        mustChangePassword: false,
        organization: res.organization as unknown as Record<string, unknown>,
      });

      setCreatedOrgId(res.id);
      setAuthToken(res.token);
      setStep("verify");
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(err.response?.data?.message || t("org.register.errors.failed"));
      } else {
        setError(t("org.register.errors.failed"));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyId = async () => {
    if (!createdOrgId) return;
    try {
      await navigator.clipboard.writeText(createdOrgId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setVerifyMsg("");
    if (!/^\d{6}$/.test(otp.trim())) {
      setError(t("auth.verify.invalidFormat"));
      return;
    }
    setVerifying(true);
    try {
      await verifyOrganizationEmailCode(otp.trim(), authToken);
      setEmailVerified(true);
      setVerifyMsg(t("org.register.verifySuccess"));
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(err.response?.data?.message || t("auth.verify.invalidCode"));
      } else {
        setError(t("auth.verify.invalidCode"));
      }
    } finally {
      setVerifying(false);
    }
  };

  const handleResend = async () => {
    setError("");
    setVerifyMsg("");
    try {
      await resendOrganizationEmailCode(authToken);
      setVerifyMsg(t("auth.verify.codeSent"));
    } catch {
      setError(t("auth.verify.sendFailed"));
    }
  };

  return (
    <main
      className="min-h-screen bg-[#FAFBF7] bg-cover bg-center bg-no-repeat px-4 py-14 text-[#173B28]"
      style={{ backgroundImage: "url('/safelink-login-bg.png')" }}
    >
      <button
        type="button"
        onClick={() => navigate("/support")}
        className="fixed left-4 top-4 z-20 flex items-center gap-2 rounded-full bg-white/90 px-3.5 py-2 text-sm font-medium text-[#173B28] shadow-sm backdrop-blur-sm transition hover:bg-white sm:left-6 sm:top-6"
      >
        <ArrowLeft size={17} />
        {t("back")}
      </button>

      <div className="mx-auto max-w-3xl rounded-3xl border border-white/70 bg-white/95 p-6 shadow-xl backdrop-blur-sm sm:p-8">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E7F1E3] text-[#176B3A]">
            <Building2 size={24} />
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-[#173B28] sm:text-3xl">
            Register Your Organization
          </h1>
          <p className="mt-1.5 max-w-xl text-sm text-[#5B6F62]">
            {t("org.register.subtitle")} Applications enter Pending Approval for
            SafePath administrator verification before subscription activation.
          </p>
        </div>

        {step === "form" && (
          <form onSubmit={handleSubmit} className="mt-6 space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="org-name" className="mb-1 block text-xs font-semibold">
                  {t("org.fields.name")} *
                </label>
                <input
                  id="org-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t("org.placeholders.name")}
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="org-type" className="mb-1 block text-xs font-semibold">
                  {t("org.fields.type")} *
                </label>
                <select
                  id="org-type"
                  value={type}
                  onChange={(e) => setType(e.target.value as OrganizationType)}
                  className={inputClass}
                >
                  {ORG_TYPES.map((tOpt) => (
                    <option key={tOpt} value={tOpt}>
                      {t(`org.types.${tOpt}`)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="org-emp" className="mb-1 block text-xs font-semibold">
                  {t("org.fields.approximateEmployees")} *
                </label>
                <input
                  id="org-emp"
                  type="number"
                  min={1}
                  required
                  value={approxEmployees}
                  onChange={(e) => setApproxEmployees(e.target.value)}
                  placeholder="50"
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="org-contact" className="mb-1 block text-xs font-semibold">
                  {t("org.fields.contactPerson")} *
                </label>
                <input
                  id="org-contact"
                  type="text"
                  required
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                  placeholder={t("org.placeholders.contactPerson")}
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="org-position" className="mb-1 block text-xs font-semibold">
                  Contact Person&apos;s Position *
                </label>
                <input
                  id="org-position"
                  type="text"
                  required
                  value={contactPosition}
                  onChange={(e) => setContactPosition(e.target.value)}
                  placeholder="HR Director / Wellbeing Lead"
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="org-email" className="mb-1 block text-xs font-semibold">
                  {t("org.fields.contactEmail")} *
                </label>
                <input
                  id="org-email"
                  type="email"
                  required
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="wellbeing@organization.org"
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="org-phone" className="mb-1 block text-xs font-semibold">
                  {t("org.fields.phone")} *
                </label>
                <input
                  id="org-phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+251911000000"
                  className={inputClass}
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="org-address" className="mb-1 block text-xs font-semibold">
                  Organization Address *
                </label>
                <input
                  id="org-address"
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Bole Sub-City, Woreda 03, Addis Ababa"
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-2 gap-3 sm:col-span-2">
                <div>
                  <label htmlFor="org-city" className="mb-1 block text-xs font-semibold">
                    {t("org.fields.city")}
                  </label>
                  <input
                    id="org-city"
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Addis Ababa"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="org-country" className="mb-1 block text-xs font-semibold">
                    {t("org.fields.country")} *
                  </label>
                  <input
                    id="org-country"
                    type="text"
                    required
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    placeholder="Ethiopia"
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="org-website" className="mb-1 block text-xs font-semibold">
                  {t("org.fields.website")} ({t("sessionForm.optional")})
                </label>
                <input
                  id="org-website"
                  type="url"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://organization.org"
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="org-regno" className="mb-1 block text-xs font-semibold">
                  {t("org.fields.registrationNumber")} ({t("sessionForm.optional")})
                </label>
                <input
                  id="org-regno"
                  type="text"
                  value={registrationNumber}
                  onChange={(e) => setRegistrationNumber(e.target.value)}
                  placeholder="REG-12345"
                  className={inputClass}
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="org-description" className="mb-1 block text-xs font-semibold">
                  Organization Description ({t("sessionForm.optional")})
                </label>
                <textarea
                  id="org-description"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Brief overview of your organization and employee support goals"
                  className={inputClass}
                />
              </div>
            </div>

            {/* Plan Selection */}
            <div className="rounded-2xl border border-[#DCE8D9] bg-[#FAFBF7] p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-[#176B3A]">
                {t("org.register.selectPlan")}
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                {plans.map((p) => {
                  const selected = planCode === p.code;
                  return (
                    <button
                      key={p.code}
                      type="button"
                      onClick={() => setPlanCode(p.code)}
                      className={`rounded-xl border p-3.5 text-left transition ${
                        selected
                          ? "border-[#2F8F4E] bg-[#E7F1E3] shadow-sm"
                          : "border-[#DCE8D9] bg-white hover:border-[#2F8F4E]/50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#173B28]">{p.name}</span>
                        <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-[#176B3A]">
                          {p.price_display}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-[#5B6F62]">
                        {t("org.plans.upToSeats", { count: p.seat_limit })} ·{" "}
                        {t(`org.plans.periods.${p.billing_period}`)}
                      </p>
                      <p className="mt-1.5 text-[11px] leading-4 text-[#6B7F72]">
                        {p.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Password */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="org-pw" className="mb-1 block text-xs font-semibold">
                  {t("auth.fields.password")} *
                </label>
                <div className="relative">
                  <input
                    id="org-pw"
                    type={showPassword ? "text" : "password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t("auth.fields.passwordPlaceholder")}
                    maxLength={72}
                    className={`${inputClass} pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={t(showPassword ? "login.hide" : "login.show")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B7F72]"
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
                <p className="mt-1 text-xs text-[#6B7F72]">{t("auth.fields.passwordHint")}</p>
              </div>
              <div>
                <label htmlFor="org-pw2" className="mb-1 block text-xs font-semibold">
                  {t("auth.fields.confirmPassword")} *
                </label>
                <input
                  id="org-pw2"
                  type={showPassword ? "text" : "password"}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder={t("auth.fields.confirmPasswordPlaceholder")}
                  maxLength={72}
                  className={inputClass}
                />
              </div>
            </div>

            {/* Mandatory Privacy Commitment */}
            <div className="rounded-2xl border border-[#2F8F4E]/30 bg-[#E7F1E3]/75 p-4">
              <div className="flex items-start gap-2.5">
                <Lock size={18} className="mt-0.5 shrink-0 text-[#176B3A]" />
                <p className="text-xs leading-5 text-[#173B28]">
                  {t("org.register.privacyCommitmentStatement")}
                </p>
              </div>
              <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-xs font-semibold text-[#173B28]">
                <input
                  type="checkbox"
                  checked={privacyAgreed}
                  onChange={(e) => setPrivacyAgreed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#2F8F4E]"
                />
                <span>{t("org.register.privacyAgreementCheckbox")}</span>
              </label>
            </div>

            {error && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center rounded-xl bg-[#2F8F4E] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#176B3A] disabled:opacity-60"
            >
              {submitting ? t("common.loading") : t("org.register.submitButton")}
            </button>

            <p className="text-center text-xs text-[#5B6F62]">
              {t("auth.register.alreadyHaveAccount")}{" "}
              <button
                type="button"
                onClick={() => navigate("/login")}
                className="font-semibold text-[#176B3A] hover:underline"
              >
                {t("auth.login.loginButton")}
              </button>
            </p>
          </form>
        )}

        {step === "verify" && (
          <div className="mt-6 space-y-5">
            <div className="rounded-2xl border border-[#2F8F4E]/25 bg-[#E7F1E3] p-5 text-center">
              <p className="text-xs font-bold uppercase tracking-wider text-[#176B3A]">
                {t("org.register.yourOrgId")}
              </p>
              <div className="mt-2 flex items-center justify-center gap-2">
                <span className="font-mono text-xl font-bold tracking-wider text-[#173B28]">
                  {createdOrgId}
                </span>
                <button
                  type="button"
                  onClick={handleCopyId}
                  className="rounded-lg bg-white p-2 text-[#176B3A] shadow-sm hover:bg-[#FAFBF7]"
                >
                  {copiedId ? <Check size={16} /> : <Copy size={16} />}
                </button>
              </div>
              <p className="mt-2 text-xs text-[#365844]">
                {t("org.register.saveOrgIdNote")}
              </p>
            </div>

            <div className="rounded-2xl border border-[#DCE8D9] bg-[#FAFBF7] p-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#173B28]">
                <MailCheck size={18} className="text-[#2F8F4E]" />
                <span>{t("org.register.verifyEmailTitle")}</span>
              </div>
              <p className="mt-1 text-xs leading-5 text-[#5B6F62]">
                {t("org.register.verifyEmailSubtitle")}
              </p>

              {!emailVerified ? (
                <form onSubmit={handleVerifyEmail} className="mt-4 flex flex-col gap-3 sm:flex-row">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                    placeholder={t("auth.verify.codePlaceholder")}
                    className={`${inputClass} text-center font-mono tracking-[0.35em]`}
                  />
                  <button
                    type="submit"
                    disabled={verifying || otp.length !== 6}
                    className="rounded-xl bg-[#2F8F4E] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#176B3A] disabled:opacity-50"
                  >
                    {verifying ? t("common.loading") : t("auth.verify.verifyButton")}
                  </button>
                </form>
              ) : (
                <div className="mt-3 flex items-center gap-2 rounded-xl bg-[#E7F1E3] px-4 py-2.5 text-xs font-semibold text-[#176B3A]">
                  <ShieldCheck size={16} />
                  <span>{t("org.register.verifySuccess")}</span>
                </div>
              )}

              {!emailVerified && (
                <button
                  type="button"
                  onClick={handleResend}
                  className="mt-3 text-xs font-semibold text-[#176B3A] hover:underline"
                >
                  {t("org.register.resendCode")}
                </button>
              )}

              {verifyMsg && (
                <p className="mt-2 text-xs font-medium text-[#2F8F4E]">{verifyMsg}</p>
              )}
              {error && (
                <p className="mt-2 text-xs font-medium text-red-600">{error}</p>
              )}
            </div>

            <button
              type="button"
              onClick={() => navigate("/org/dashboard", { replace: true })}
              className="w-full rounded-xl bg-[#2F8F4E] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#176B3A]"
            >
              {t("org.register.continueToDashboard")} →
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
