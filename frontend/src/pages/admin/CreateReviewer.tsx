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

type ReviewerGender = "male" | "female";

export default function CreateReviewer() {
  const navigate = useNavigate();
  const { t } = useTranslation();

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    gender: "" as ReviewerGender | "",
    phone_number: "",
    location: "",
    start: "09:00",
    end: "17:00",
    active: true,
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [createdReviewerId, setCreatedReviewerId] = useState("");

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
    setCreatedReviewerId("");

    if (!formData.name.trim()) {
      setError(t("admin.createReviewer.validation.name"));
      return;
    }

    if (!formData.email.trim()) {
      setError(t("admin.createReviewer.validation.email"));
      return;
    }

    if (!formData.gender) {
      setError(t("admin.createReviewer.validation.gender"));
      return;
    }

    if (!formData.phone_number.trim()) {
      setError(t("admin.createReviewer.validation.phone"));
      return;
    }

    if (!formData.location.trim()) {
      setError(t("admin.createReviewer.validation.location"));
      return;
    }

    if (!formData.start || !formData.end) {
      setError(t("admin.createReviewer.validation.hours"));
      return;
    }

    if (formData.start >= formData.end) {
      setError(t("admin.createReviewer.validation.timeOrder"));
      return;
    }

    try {
      setLoading(true);

      const token = localStorage.getItem("adminToken") || getAuthToken();

      const response = await axios.post(
        `${API_URL}/admin/reviewers`,
        {
          name: formData.name.trim(),
          email: formData.email.trim(),
          gender: formData.gender,
          phone_number: formData.phone_number.trim(),
          location: formData.location.trim(),
          working_hours: {
            start: formData.start,
            end: formData.end,
          },
          active: formData.active,
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        },
      );

      setSuccess(
        response.data?.message || t("admin.createReviewer.success"),
      );
      setCreatedReviewerId(response.data?.reviewer?.reviewer_id || "");

      setFormData({
        name: "",
        email: "",
        gender: "",
        phone_number: "",
        location: "",
        start: "09:00",
        end: "17:00",
        active: true,
      });
    } catch (error) {
      if (axios.isAxiosError(error)) {
        setError(
          error.response?.data?.message ||
            t("admin.createReviewer.errors.create"),
        );
      } else {
        setError(t("admin.common.errors.tryAgain"));
      }
    } finally {
      setLoading(false);
    }
  };

  const inputClass =
    "w-full rounded-lg border border-[#C9DCCB] bg-[#FAFBF7] px-4 py-3 text-sm text-[#173B28] outline-none transition placeholder:text-[#8AA38F] hover:border-[#9DBFA4] focus:border-[#2F8F4E] focus:ring-2 focus:ring-[#2F8F4E]/10 disabled:cursor-not-allowed disabled:opacity-60";

  const labelClass = "mb-2 block text-sm font-semibold text-[#173B28]";

  return (
    <main className="min-h-screen bg-[#FAFBF7] text-[#173B28]">
      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        {/* Top navigation */}
        <div className="mb-8 flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate("/admin/reviewers")}
            disabled={loading}
            className="group flex items-center gap-2 text-sm font-medium text-[#176B3A] transition hover:text-[#2F8F4E] disabled:opacity-50"
          >
            <ArrowLeft
              size={17}
              className="transition-transform group-hover:-translate-x-1"
            />
            {t("admin.createReviewer.back")}
          </button>

          <div className="hidden items-center gap-2 sm:flex">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#2F8F4E]">
              <UserPlus size={15} className="text-white" />
            </div>

            <span className="text-xs font-semibold uppercase tracking-[0.16em] text-[#176B3A]">
              {t("admin.brand.administration")}
            </span>
          </div>
        </div>

        {/* Header */}
        <header className="mb-8">
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-[#2F8F4E]">
            {t("admin.createReviewer.eyebrow")}
          </p>

          <h1 className="text-3xl font-bold tracking-tight text-[#173B28] sm:text-4xl">
            {t("admin.createReviewer.title")}
          </h1>

          <p className="mt-3 max-w-2xl text-sm leading-6 text-[#5C7764]">
            {t("admin.createReviewer.description")}
          </p>
        </header>

        {/* Status messages */}
        {error && (
          <div
            role="alert"
            className="mb-6 flex items-start gap-3 rounded-lg border border-[#C7DCC9] bg-[#E7F1E3] px-4 py-3"
          >
            <div className="mt-0.5 h-2 w-2 shrink-0 rounded-full bg-[#176B3A]" />

            <p className="text-sm font-medium text-[#173B28]">{error}</p>
          </div>
        )}

        {success && (
          <div
            role="status"
            className="mb-6 flex items-start gap-3 rounded-lg border border-[#B8D4BC] bg-[#E7F1E3] px-4 py-3"
          >
            <Check size={18} className="mt-0.5 shrink-0 text-[#2F8F4E]" />

            <div>
              <p className="text-sm font-medium text-[#173B28]">{success}</p>
              {createdReviewerId && (
                <p className="mt-1 font-mono text-xs font-semibold text-[#176B3A]">
                  {createdReviewerId}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Main form */}
        <form
          onSubmit={handleSubmit}
          className="overflow-hidden rounded-2xl border border-[#D7E5D9] bg-white shadow-[0_8px_30px_rgba(23,59,40,0.06)]"
        >
          {/* Personal information section */}
          <section>
            <div className="border-b border-[#D7E5D9] bg-[#E7F1E3]/60 px-5 py-5 sm:px-8">
              <div className="flex items-start gap-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#2F8F4E] text-sm font-bold text-white">
                  01
                </div>

                <div>
                  <h2 className="text-lg font-bold text-[#173B28]">
                    {t("admin.createReviewer.personalInformation")}
                  </h2>

                  <p className="mt-1 text-sm text-[#5C7764]">
                    {t("admin.createReviewer.personalDescription")}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid gap-x-8 gap-y-6 px-5 py-7 sm:px-8 lg:grid-cols-2">
              {/* Full name */}
              <div>
                <label htmlFor="reviewer-name" className={labelClass}>
                  {t("admin.createReviewer.fields.fullName")}
                  <span className="ml-1 text-[#2F8F4E]">*</span>
                </label>

                <input
                  id="reviewer-name"
                  type="text"
                  name="name"
                  value={formData.name}
                  onChange={handleChange}
                  placeholder={t("admin.createReviewer.placeholders.fullName")}
                  disabled={loading}
                  className={inputClass}
                />
              </div>

              {/* Email */}
              <div>
                <label htmlFor="reviewer-email" className={labelClass}>
                  {t("admin.createReviewer.fields.email")}
                  <span className="ml-1 text-[#2F8F4E]">*</span>
                </label>

                <input
                  id="reviewer-email"
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder={t("admin.createReviewer.placeholders.email")}
                  disabled={loading}
                  className={inputClass}
                />
              </div>

              {/* Gender */}
              <div>
                <label htmlFor="reviewer-gender" className={labelClass}>
                  {t("admin.createReviewer.fields.gender")}
                  <span className="ml-1 text-[#2F8F4E]">*</span>
                </label>

                <select
                  id="reviewer-gender"
                  name="gender"
                  value={formData.gender}
                  onChange={handleChange}
                  disabled={loading}
                  className={`${inputClass} cursor-pointer`}
                >
                  <option value="">
                    {t("admin.createAdvisor.options.selectGender")}
                  </option>
                  <option value="male">
                    {t("admin.createAdvisor.options.male")}
                  </option>
                  <option value="female">
                    {t("admin.createAdvisor.options.female")}
                  </option>
                </select>
              </div>

              {/* Phone */}
              <div>
                <label htmlFor="reviewer-phone" className={labelClass}>
                  {t("admin.createReviewer.fields.phone")}
                  <span className="ml-1 text-[#2F8F4E]">*</span>
                </label>

                <div className="relative">
                  <Phone
                    size={17}
                    className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#719079]"
                  />

                  <input
                    id="reviewer-phone"
                    type="tel"
                    name="phone_number"
                    value={formData.phone_number}
                    onChange={handleChange}
                    placeholder={t("admin.createReviewer.placeholders.phone")}
                    disabled={loading}
                    className={`${inputClass} pl-11`}
                  />
                </div>
              </div>

              {/* Location */}
              <div className="lg:col-span-2">
                <label htmlFor="reviewer-location" className={labelClass}>
                  {t("admin.createReviewer.fields.location")}
                  <span className="ml-1 text-[#2F8F4E]">*</span>
                </label>

                <div className="relative">
                  <MapPin
                    size={17}
                    className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#719079]"
                  />

                  <input
                    id="reviewer-location"
                    type="text"
                    name="location"
                    value={formData.location}
                    onChange={handleChange}
                    placeholder={t(
                      "admin.createReviewer.placeholders.location",
                    )}
                    disabled={loading}
                    className={`${inputClass} pl-11`}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Availability section */}
          <section className="border-t border-[#D7E5D9]">
            <div className="border-b border-[#D7E5D9] bg-[#E7F1E3]/60 px-5 py-5 sm:px-8">
              <div className="flex items-start gap-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#176B3A] text-sm font-bold text-white">
                  02
                </div>

                <div>
                  <h2 className="text-lg font-bold text-[#173B28]">
                    {t("admin.createReviewer.availability")}
                  </h2>

                  <p className="mt-1 text-sm text-[#5C7764]">
                    {t("admin.createReviewer.availabilityDescription")}
                  </p>
                </div>
              </div>
            </div>

            <div className="px-5 py-7 sm:px-8">
              <div className="grid gap-6 sm:grid-cols-2">
                {/* Start */}
                <div>
                  <label htmlFor="reviewer-start" className={labelClass}>
                    {t("admin.createReviewer.fields.availableFrom")}
                    <span className="ml-1 text-[#2F8F4E]">*</span>
                  </label>

                  <div className="relative">
                    <Clock3
                      size={17}
                      className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#719079]"
                    />

                    <input
                      id="reviewer-start"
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
                  <label htmlFor="reviewer-end" className={labelClass}>
                    {t("admin.createReviewer.fields.availableUntil")}
                    <span className="ml-1 text-[#2F8F4E]">*</span>
                  </label>

                  <div className="relative">
                    <Clock3
                      size={17}
                      className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#719079]"
                    />

                    <input
                      id="reviewer-end"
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
              <div className="mt-7 flex items-center justify-between gap-6 rounded-xl border border-[#D7E5D9] bg-[#FAFBF7] px-5 py-4">
                <div>
                  <p className="text-sm font-semibold text-[#173B28]">
                    {t("admin.createReviewer.fields.accountStatus")}
                  </p>

                  <p className="mt-1 text-xs leading-5 text-[#5C7764]">
                    {t("admin.createReviewer.activeDescription")}
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={formData.active}
                  aria-label={t("admin.createReviewer.toggleAccountStatus")}
                  onClick={() =>
                    setFormData((previous) => ({
                      ...previous,
                      active: !previous.active,
                    }))
                  }
                  disabled={loading}
                  className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                    formData.active ? "bg-[#2F8F4E]" : "bg-[#AFC8B3]"
                  } disabled:cursor-not-allowed disabled:opacity-50`}
                >
                  <span
                    className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow-sm transition-all ${
                      formData.active ? "left-6" : "left-1"
                    }`}
                  />
                </button>
              </div>

              <p className="mt-3 text-xs font-medium text-[#2F8F4E]">
                {formData.active
                  ? t("admin.createReviewer.activeStatus")
                  : t("admin.createReviewer.inactiveStatus")}
              </p>
            </div>
          </section>

          {/* Form footer */}
          <div className="flex flex-col-reverse gap-4 border-t border-[#D7E5D9] bg-[#FAFBF7] px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <div>
              <p className="text-xs text-[#719079]">
                <span className="text-[#2F8F4E]">*</span>{" "}
                {t("admin.createReviewer.requiredFields")}
              </p>
            </div>

            <div className="flex flex-col-reverse gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => navigate("/admin/dashboard")}
                disabled={loading}
                className="rounded-lg px-6 py-3 text-sm font-semibold text-[#176B3A] transition hover:bg-[#E7F1E3] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {t("admin.common.cancel")}
              </button>

              <button
                type="submit"
                disabled={loading}
                className="flex items-center justify-center gap-2 rounded-lg bg-[#2F8F4E] px-7 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#176B3A] focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]/30 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  t("admin.createReviewer.creating")
                ) : (
                  <>
                    <UserPlus size={16} />
                    {t("admin.createReviewer.submit")}
                  </>
                )}
              </button>
            </div>
          </div>
        </form>

        {/* Footer note */}
        <footer className="mt-6 text-center">
          <p className="text-xs leading-5 text-[#719079]">
            {t("admin.createReviewer.footerNote")}
          </p>
        </footer>
      </div>
    </main>
  );
}
