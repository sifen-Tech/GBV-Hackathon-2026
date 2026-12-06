
import { FormEvent, useState } from "react";
import axios from "axios";
import {
  ArrowLeft,
  Check,
  Clock3,
  MapPin,
  Phone,
  UserPlus,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { API_ROOT } from "../../api/apiConfig";
import { getAuthToken } from "../../services/auth";

const API_URL = API_ROOT;

type AdvisorType = "medical" | "legal" | "psychological";
type AdvisorGender = "male" | "female";

export default function CreateAdvisor() {
  const navigate = useNavigate();
  const { t } = useTranslation();

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    gender: "" as AdvisorGender | "",
    type: "" as AdvisorType | "",
    phone_number: "",
    location: "",
    start: "09:00",
    end: "17:00",
    active: true,
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [createdAdvisorId, setCreatedAdvisorId] = useState("");

  const handleChange = (
    event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
  ) => {
    const { name, value } = event.target;

    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    setError("");
    setSuccess("");
    setCreatedAdvisorId("");

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!formData.name.trim()) {
      setError(t("admin.createAdvisor.validation.name"));
      return;
    }

    if (!formData.email.trim() || !emailRegex.test(formData.email.trim())) {
      setError(t("admin.createAdvisor.validation.email"));
      return;
    }

    if (!formData.gender) {
      setError(t("admin.createAdvisor.validation.gender"));
      return;
    }

    if (!formData.type) {
      setError(t("admin.createAdvisor.validation.type"));
      return;
    }

    if (!formData.phone_number.trim() || formData.phone_number.trim().length < 7) {
      setError(t("admin.createAdvisor.validation.phone"));
      return;
    }

    if (!formData.location.trim()) {
      setError(t("admin.createAdvisor.validation.location"));
      return;
    }

    if (!formData.start || !formData.end) {
      setError(t("admin.createAdvisor.validation.hours"));
      return;
    }

    if (formData.start === formData.end) {
      setError(t("admin.createAdvisor.validation.timeOrder"));
      return;
    }

    try {
      setLoading(true);

      const token =
        localStorage.getItem("adminToken") || getAuthToken();

      const response = await axios.post(
        `${API_URL}/advisors`,
        {
          name: formData.name.trim(),
          email: formData.email.trim(),
          gender: formData.gender,
          type: formData.type,
          phone_number: formData.phone_number.trim(),
          location: formData.location.trim(),
          working_hours: {
            start: formData.start,
            end: formData.end,
          },
          active: formData.active,
        },
        {
          withCredentials: true,
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            "Content-Type": "application/json",
          },
        },
      );

      setSuccess(
        response.data?.message || t("admin.createAdvisor.success"),
      );
      setCreatedAdvisorId(response.data?.advisor?.advisor_id || "");

      setFormData({
        name: "",
        email: "",
        gender: "",
        type: "",
        phone_number: "",
        location: "",
        start: "09:00",
        end: "17:00",
        active: true,
      });
    } catch (error) {
      if (axios.isAxiosError(error)) {
        setError(
          error.response?.data?.message || t("admin.createAdvisor.errors.create"),
        );
      } else {
        setError(t("admin.common.errors.tryAgain"));
      }
    } finally {
      setLoading(false);
    }
  };

  const inputClass =
    "glass-input w-full px-4 py-3 text-sm text-[#1E262C] placeholder:text-[#60727D] disabled:cursor-not-allowed disabled:opacity-60";

  const labelClass =
    "mb-2 block text-sm font-semibold text-[#1E262C]";

  return (
    <main className="min-h-screen bg-transparent text-[#1E262C]">
      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">

        {/* Top navigation */}
        <div className="mb-8 flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate("/admin/advisors")}
            disabled={loading}
            className="glass-pill-secondary group flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#1E262C] disabled:opacity-50"
          >
            <ArrowLeft
              size={17}
              className="transition-transform group-hover:-translate-x-1"
            />
            {t("admin.createAdvisor.back")}
          </button>

          <div className="hidden items-center gap-2 sm:flex">
            <div className="flex h-8 w-8 items-center justify-center rounded-full border border-[#7FFFD4]/60 bg-[#1E262C]">
              <UserPlus size={15} className="text-[#7FFFD4]" />
            </div>

            <span className="text-xs font-semibold uppercase tracking-[0.16em] text-[#455A64]">
              {t("admin.brand.administration")}
            </span>
          </div>
        </div>

        {/* Header */}
        <header className="mb-8">
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-[#455A64]">
            {t("admin.createAdvisor.eyebrow")}
          </p>

          <h1 className="text-3xl font-bold tracking-tight text-[#1E262C] sm:text-4xl">
            {t("admin.createAdvisor.title")}
          </h1>

          <p className="mt-3 max-w-2xl text-sm leading-6 text-[#455A64]">
            {t("admin.createAdvisor.description")}
          </p>
        </header>

        {/* Status messages */}
        {error && (
          <div
            role="alert"
            className="glass-subcard mb-6 flex items-start gap-3 border-red-300/60 bg-red-50/75 px-4 py-3"
          >
            <div className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-red-600" />

            <p className="text-sm font-medium text-red-800">
              {error}
            </p>
          </div>
        )}

        {success && (
          <div
            role="status"
            className="glass-subcard mb-6 flex flex-col gap-3 border-[#7FFFD4]/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-3">
              <Check
                size={18}
                className="mt-0.5 shrink-0 text-[#5CE1E6]"
              />

              <div>
                <p className="text-sm font-medium text-[#1E262C]">
                  {success}
                </p>
                {createdAdvisorId && (
                  <p className="mt-0.5 text-xs font-semibold text-[#455A64]">
                    ID: {createdAdvisorId}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => navigate("/admin/advisors")}
              className="glass-pill-glow shrink-0 px-4 py-2 text-xs font-semibold"
            >
              {t("admin.advisors.title")}
            </button>
          </div>
        )}

        {/* Main form */}
        <form
          onSubmit={handleSubmit}
          className="glass-card-elevated overflow-hidden"
        >
          {/* Personal information section */}
          <section>
            <div className="border-b border-white/35 bg-white/25 px-5 py-5 sm:px-8">
              <div className="flex items-start gap-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#7FFFD4]/60 bg-[#1E262C] text-sm font-bold text-[#7FFFD4]">
                  01
                </div>

                <div>
                  <h2 className="text-lg font-bold text-[#1E262C]">
                    {t("admin.createAdvisor.personalInformation")}
                  </h2>

                  <p className="mt-1 text-sm text-[#455A64]">
                    {t("admin.createAdvisor.personalDescription")}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid gap-x-8 gap-y-6 px-5 py-7 sm:px-8 lg:grid-cols-2">
              {/* Full name */}
              <div>
                <label
                  htmlFor="advisor-name"
                  className={labelClass}
                >
                  {t("admin.createAdvisor.fields.fullName")}
                  <span className="ml-1 text-[#5CE1E6]">*</span>
                </label>

                <input
                  id="advisor-name"
                  type="text"
                  name="name"
                  value={formData.name}
                  onChange={handleChange}
                  placeholder={t("admin.createAdvisor.placeholders.fullName")}
                  disabled={loading}
                  className={inputClass}
                />
              </div>

              {/* Email */}
              <div>
                <label
                  htmlFor="advisor-email"
                  className={labelClass}
                >
                  {t("admin.createAdvisor.fields.email")}
                  <span className="ml-1 text-[#5CE1E6]">*</span>
                </label>

                <input
                  id="advisor-email"
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder={t("admin.createAdvisor.placeholders.email")}
                  disabled={loading}
                  className={inputClass}
                />
              </div>

              {/* Gender */}
              <div>
                <label
                  htmlFor="advisor-gender"
                  className={labelClass}
                >
                  {t("admin.createAdvisor.fields.gender")}
                  <span className="ml-1 text-[#5CE1E6]">*</span>
                </label>

                <select
                  id="advisor-gender"
                  name="gender"
                  value={formData.gender}
                  onChange={handleChange}
                  disabled={loading}
                  className={`${inputClass} cursor-pointer`}
                >
                  <option value="">{t("admin.createAdvisor.options.selectGender")}</option>
                  <option value="male">{t("admin.createAdvisor.options.male")}</option>
                  <option value="female">{t("admin.createAdvisor.options.female")}</option>
                </select>
              </div>

              {/* Advisor type */}
              <div>
                <label
                  htmlFor="advisor-type"
                  className={labelClass}
                >
                  {t("admin.createAdvisor.fields.supportArea")}
                  <span className="ml-1 text-[#5CE1E6]">*</span>
                </label>

                <select
                  id="advisor-type"
                  name="type"
                  value={formData.type}
                  onChange={handleChange}
                  disabled={loading}
                  className={`${inputClass} cursor-pointer`}
                >
                  <option value="">{t("admin.createAdvisor.options.selectSupportArea")}</option>
                  <option value="medical">{t("admin.createAdvisor.options.medical")}</option>
                  <option value="legal">{t("admin.createAdvisor.options.legal")}</option>
                  <option value="psychological">
                    {t("admin.createAdvisor.options.psychological")}
                  </option>
                </select>
              </div>

              {/* Phone */}
              <div>
                <label
                  htmlFor="advisor-phone"
                  className={labelClass}
                >
                  {t("admin.createAdvisor.fields.phone")}
                  <span className="ml-1 text-[#5CE1E6]">*</span>
                </label>

                <div className="relative">
                  <Phone
                    size={17}
                    className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#455A64]"
                  />

                  <input
                    id="advisor-phone"
                    type="tel"
                    name="phone_number"
                    value={formData.phone_number}
                    onChange={handleChange}
                    placeholder={t("admin.createAdvisor.placeholders.phone")}
                    disabled={loading}
                    className={`${inputClass} pl-11`}
                  />
                </div>
              </div>

              {/* Location */}
              <div>
                <label
                  htmlFor="advisor-location"
                  className={labelClass}
                >
                  {t("admin.createAdvisor.fields.location")}
                  <span className="ml-1 text-[#5CE1E6]">*</span>
                </label>

                <div className="relative">
                  <MapPin
                    size={17}
                    className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#455A64]"
                  />

                  <input
                    id="advisor-location"
                    type="text"
                    name="location"
                    value={formData.location}
                    onChange={handleChange}
                    placeholder={t("admin.createAdvisor.placeholders.location")}
                    disabled={loading}
                    className={`${inputClass} pl-11`}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Availability section */}
          <section className="border-t border-white/35">
            <div className="border-b border-white/35 bg-white/25 px-5 py-5 sm:px-8">
              <div className="flex items-start gap-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#7FFFD4]/60 bg-[#1E262C] text-sm font-bold text-[#7FFFD4]">
                  02
                </div>

                <div>
                  <h2 className="text-lg font-bold text-[#1E262C]">
                    {t("admin.createAdvisor.availability")}
                  </h2>

                  <p className="mt-1 text-sm text-[#455A64]">
                    {t("admin.createAdvisor.availabilityDescription")}
                  </p>
                </div>
              </div>
            </div>

            <div className="px-5 py-7 sm:px-8">

              <div className="grid gap-6 sm:grid-cols-2">
                {/* Start */}
                <div>
                  <label
                    htmlFor="advisor-start"
                    className={labelClass}
                  >
                    {t("admin.createAdvisor.fields.availableFrom")}
                    <span className="ml-1 text-[#5CE1E6]">*</span>
                  </label>

                  <div className="relative">
                    <Clock3
                      size={17}
                      className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#455A64]"
                    />

                    <input
                      id="advisor-start"
                      type="time"
                      name="start"
                      value={formData.start}
                      onChange={handleChange}
                      disabled={loading}
                      className={`${inputClass} pl-11`}
                    />
                  </div>
                </div>

                {/* End */}
                <div>
                  <label
                    htmlFor="advisor-end"
                    className={labelClass}
                  >
                    {t("admin.createAdvisor.fields.availableUntil")}
                    <span className="ml-1 text-[#5CE1E6]">*</span>
                  </label>

                  <div className="relative">
                    <Clock3
                      size={17}
                      className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#455A64]"
                    />

                    <input
                      id="advisor-end"
                      type="time"
                      name="end"
                      value={formData.end}
                      onChange={handleChange}
                      disabled={loading}
                      className={`${inputClass} pl-11`}
                    />
                  </div>
                </div>
              </div>

              {/* Status */}
              <div className="glass-subcard mt-7 flex items-center justify-between gap-6 px-5 py-4">
                <div>
                  <p className="text-sm font-semibold text-[#1E262C]">
                    {t("admin.createAdvisor.fields.accountStatus")}
                  </p>

                  <p className="mt-1 text-xs leading-5 text-[#455A64]">
                    {t("admin.createAdvisor.activeDescription")}
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={formData.active}
                  aria-label={t("admin.createAdvisor.toggleAccountStatus")}
                  onClick={() =>
                    setFormData((previous) => ({
                      ...previous,
                      active: !previous.active,
                    }))
                  }
                  disabled={loading}
                  className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                    formData.active
                      ? "bg-[#1E262C] ring-2 ring-[#7FFFD4]"
                      : "bg-white/50"
                  } disabled:cursor-not-allowed disabled:opacity-50`}
                >
                  <span
                    className={`absolute top-1 h-5 w-5 rounded-full shadow-sm transition-all ${
                      formData.active ? "left-6 bg-[#7FFFD4]" : "left-1 bg-[#455A64]"
                    }`}
                  />
                </button>
              </div>

              <p className="mt-3 text-xs font-medium text-[#1E262C]">
                {formData.active
                  ? t("admin.createAdvisor.activeStatus")
                  : t("admin.createAdvisor.inactiveStatus")}
              </p>
            </div>
          </section>

          {/* Form footer */}
          <div className="flex flex-col-reverse gap-4 border-t border-white/35 bg-white/20 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <div>
              <p className="text-xs text-[#455A64]">
                <span className="text-[#5CE1E6]">*</span> {t("admin.createAdvisor.requiredFields")}
              </p>
            </div>

            <div className="flex flex-col-reverse gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => navigate("/admin/advisors")}
                disabled={loading}
                className="glass-pill-secondary px-6 py-3 text-sm font-semibold text-[#1E262C] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {t("admin.common.cancel")}
              </button>

              <button
                type="submit"
                disabled={loading}
                className="glass-pill-glow flex items-center justify-center gap-2 px-7 py-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  t("admin.createAdvisor.creating")
                ) : (
                  <>
                    <UserPlus size={16} />
                    {t("admin.createAdvisor.submit")}
                  </>
                )}
              </button>
            </div>
          </div>
        </form>

        {/* Footer note */}
        <footer className="mt-6 text-center">
          <p className="text-xs leading-5 text-[#455A64]">
            {t("admin.createAdvisor.footerNote")}
          </p>
        </footer>
      </div>
    </main>
  );
}
