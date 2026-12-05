import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import axios from "axios";
import {
  fetchOrgOverview,
  updateOrgSettings,
  type OrganizationProfile,
} from "../../api/organizationApi";
import { changeAccountPassword } from "../../api/authApi";
import { saveAuthSession, getAuthId } from "../../services/auth";

export default function OrgSettingsPage() {
  const { t } = useTranslation();

  const [org, setOrg] = useState<OrganizationProfile | null>(null);
  const [contactPerson, setContactPerson] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("");
  const [approxEmployees, setApproxEmployees] = useState("");
  const [website, setWebsite] = useState("");
  const [regNumber, setRegNumber] = useState("");

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pwMessage, setPwMessage] = useState("");
  const [pwError, setPwError] = useState("");

  useEffect(() => {
    void fetchOrgOverview()
      .then((res) => {
        const o = res.organization;
        setOrg(o);
        setContactPerson(o.contact_person);
        setPhone(o.phone);
        setCity(o.city);
        setCountry(o.country);
        setApproxEmployees(String(o.approximate_employees));
        setWebsite(o.website || "");
        setRegNumber(o.registration_number || "");
      })
      .catch(() => setError(t("org.errors.loadOverview")))
      .finally(() => setLoading(false));
  }, [t]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage("");
    setError("");
    setSaving(true);
    try {
      const res = await updateOrgSettings({
        contact_person: contactPerson.trim(),
        phone: phone.trim(),
        city: city.trim(),
        country: country.trim(),
        approximate_employees: Number(approxEmployees),
        website: website.trim(),
        registration_number: regNumber.trim(),
      });
      setOrg(res.organization);
      setMessage(t("org.settings.saved"));
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(err.response?.data?.message || t("org.errors.generic"));
      } else {
        setError(t("org.errors.generic"));
      }
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMessage("");
    setPwError("");
    if (newPassword.length < 8 || newPassword.length > 72) {
      setPwError(t("auth.errors.passwordLength"));
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError(t("auth.errors.passwordsMismatch"));
      return;
    }
    setPwSaving(true);
    try {
      const res = await changeAccountPassword(newPassword, confirmPassword);
      saveAuthSession({
        token: res.token,
        role: "organization",
        id: org?.org_id || getAuthId(),
        mustChangePassword: false,
      });
      setNewPassword("");
      setConfirmPassword("");
      setPwMessage(t("org.settings.passwordChanged"));
    } catch {
      setPwError(t("auth.errors.changePasswordFailed"));
    } finally {
      setPwSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10 text-sm text-[#5B6F62] sm:px-8">
        {t("common.loading")}
      </div>
    );
  }

  const inputClass =
    "w-full rounded-xl border border-[#2F8F4E]/25 bg-[#FAFBF7] px-4 py-2.5 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E] focus:bg-white";

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-7 sm:px-8">
      <header>
        <h1 className="text-2xl font-bold text-[#173B28]">
          {t("org.settings.title")}
        </h1>
        <p className="mt-1 text-sm text-[#5B6F62]">
          {org?.org_id} · {org?.contact_email}
        </p>
      </header>

      <form
        onSubmit={handleSaveProfile}
        className="space-y-4 rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm sm:p-6"
      >
        <h2 className="text-base font-bold text-[#173B28]">
          {t("org.settings.contactSection")}
        </h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold">
              {t("org.fields.contactPerson")}
            </label>
            <input
              type="text"
              value={contactPerson}
              onChange={(e) => setContactPerson(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">
              {t("org.fields.phone")}
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">
              {t("org.fields.city")}
            </label>
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">
              {t("org.fields.country")}
            </label>
            <input
              type="text"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">
              {t("org.fields.approximateEmployees")}
            </label>
            <input
              type="number"
              min={1}
              value={approxEmployees}
              onChange={(e) => setApproxEmployees(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">
              {t("org.fields.website")}
            </label>
            <input
              type="url"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold">
              {t("org.fields.registrationNumber")}
            </label>
            <input
              type="text"
              value={regNumber}
              onChange={(e) => setRegNumber(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>

        {message && (
          <div className="rounded-xl bg-[#E7F1E3] px-4 py-2 text-xs font-medium text-[#176B3A]">
            {message}
          </div>
        )}
        {error && (
          <div className="rounded-xl bg-red-50 px-4 py-2 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-[#2F8F4E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#176B3A] disabled:opacity-50"
        >
          {saving ? t("common.loading") : t("org.settings.saveButton")}
        </button>
      </form>

      <form
        onSubmit={handleChangePassword}
        className="space-y-4 rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm sm:p-6"
      >
        <h2 className="text-base font-bold text-[#173B28]">
          {t("advisorWorkspace.changePassword")}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold">
              {t("auth.fields.newPassword")}
            </label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              maxLength={72}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">
              {t("auth.fields.confirmPassword")}
            </label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              maxLength={72}
              className={inputClass}
            />
          </div>
        </div>

        {pwMessage && (
          <div className="rounded-xl bg-[#E7F1E3] px-4 py-2 text-xs font-medium text-[#176B3A]">
            {pwMessage}
          </div>
        )}
        {pwError && (
          <div className="rounded-xl bg-red-50 px-4 py-2 text-xs font-medium text-red-700">
            {pwError}
          </div>
        )}

        <button
          type="submit"
          disabled={pwSaving}
          className="rounded-xl bg-[#176B3A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#2F8F4E] disabled:opacity-50"
        >
          {pwSaving ? t("common.loading") : t("advisorWorkspace.changePassword")}
        </button>
      </form>
    </div>
  );
}
