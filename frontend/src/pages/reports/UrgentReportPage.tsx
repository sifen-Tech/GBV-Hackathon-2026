import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  Check,
  Copy,
  Loader2,
  LogIn,
  MapPin,
  Phone,
  ShieldAlert,
  UserPlus,
} from "lucide-react";
import QuickExit from "../../components/QuickExit";
import EmergencyDisclaimerBanner from "../../components/reports/EmergencyDisclaimerBanner";
import {
  fetchEmergencyContacts,
  submitUrgentReport,
  type EmergencyContactItem,
  type ReportDetail,
} from "../../api/reportApi";
import { getAuthRole, getAuthToken } from "../../services/auth";
import { getSafelinkId } from "../../services/session";
import {
  captureOneTimeGpsLocation,
  type CapturedGpsLocation,
} from "../../utils/urgentLocation";

export default function UrgentReportPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();

  const isLoggedInSurvivor =
    Boolean(getAuthToken()) &&
    getAuthRole() === "survivor" &&
    Boolean(getSafelinkId());

  const [contacts, setContacts] = useState<EmergencyContactItem[]>([]);
  const [loadingContacts, setLoadingContacts] = useState(true);

  const [shortMessage, setShortMessage] = useState("");
  const [locationText, setLocationText] = useState("");
  const [preferredSafeContact, setPreferredSafeContact] = useState("");
  const [shareGpsConsent, setShareGpsConsent] = useState(false);
  const [gpsOutcomeNote, setGpsOutcomeNote] = useState<
    "shared" | "unavailable" | null
  >(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submittedReport, setSubmittedReport] = useState<ReportDetail | null>(
    null,
  );
  const [copied, setCopied] = useState(false);

  const geolocationSupported =
    typeof navigator !== "undefined" && Boolean(navigator.geolocation);

  useEffect(() => {
    let cancelled = false;
    fetchEmergencyContacts()
      .then((list) => {
        if (!cancelled) setContacts(list);
      })
      .catch(() => {
        if (!cancelled) setContacts([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingContacts(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shortMessage.trim()) {
      setError(t("report.urgent.validationMessage"));
      return;
    }

    setSubmitting(true);
    setError("");
    setGpsOutcomeNote(null);
    try {
      let gpsLocation: CapturedGpsLocation | undefined;
      if (shareGpsConsent) {
        const gpsResult = await captureOneTimeGpsLocation();
        if (gpsResult.ok) {
          gpsLocation = gpsResult.location;
        }
      }

      const created = await submitUrgentReport({
        short_message: shortMessage.trim(),
        location_text: locationText.trim() || undefined,
        preferred_safe_contact: preferredSafeContact.trim() || undefined,
        gps_location: gpsLocation,
      });
      setGpsOutcomeNote(
        gpsLocation ? "shared" : shareGpsConsent ? "unavailable" : null,
      );
      setSubmittedReport(created);
    } catch {
      setError(t("report.errors.submitFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyRef = async () => {
    if (!submittedReport?.reference_number) return;
    try {
      await navigator.clipboard.writeText(submittedReport.reference_number);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <main className="min-h-screen bg-[#FAFBF7] text-[#173B28]">
      {/* Standalone pages outside UserLayout must still expose Quick Exit immediately */}
      {!isLoggedInSurvivor && <QuickExit />}

      <div className="mx-auto max-w-4xl px-4 py-7 sm:px-7 sm:py-9 lg:px-9">
        <button
          type="button"
          onClick={() =>
            navigate(isLoggedInSurvivor ? "/user/report" : "/")
          }
          className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-[#176B3A] hover:underline"
        >
          <ArrowLeft size={16} />
          <span>{t("back")}</span>
        </button>

        <header className="mb-6 rounded-3xl border border-red-200 bg-white p-6 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-red-50 text-red-700">
              <ShieldAlert size={22} />
            </div>
            <div>
              <span className="inline-block rounded-full bg-red-50 px-3 py-0.5 text-xs font-semibold text-red-800">
                {t("report.urgent.badge")}
              </span>
              <h1 className="mt-2 text-2xl font-bold text-[#173B28] sm:text-3xl">
                {t("report.urgent.title")}
              </h1>
              <p className="mt-2 text-sm leading-6 text-[#607568]">
                {t("report.urgent.safetyMessage")}
              </p>
            </div>
          </div>
        </header>

        <EmergencyDisclaimerBanner className="mb-7" />

        {/* Emergency Contacts Section (always visible even when logged out) */}
        <section className="mb-8 rounded-3xl border border-[#DCE8D9] bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-[#173B28]">
            {t("report.urgent.contactsTitle")}
          </h2>
          <p className="mt-1 text-sm text-[#607568]">
            {t("report.urgent.contactsSubtitle")}
          </p>

          {loadingContacts ? (
            <div className="mt-4 flex items-center gap-2 text-sm text-[#607568]">
              <Loader2 size={16} className="animate-spin text-[#2F8F4E]" />
              <span>{t("common.loading")}</span>
            </div>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {contacts.map((contact) => {
                const isPlaceholder =
                  contact.number === "REPLACE_WITH_VERIFIED_NUMBER";
                return (
                  <div
                    key={contact.contact_id}
                    className="rounded-2xl border border-[#DCE8D9] bg-[#FAFBF7] p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[#173B28]">
                          {contact.name}
                        </p>
                        <p className="mt-0.5 text-xs text-[#607568]">
                          {contact.availability}
                        </p>
                      </div>
                      <Phone
                        size={16}
                        className="shrink-0 text-[#2F8F4E]"
                        aria-hidden="true"
                      />
                    </div>

                    <div className="mt-3">
                      {isPlaceholder ? (
                        <span className="inline-block rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-mono text-xs font-semibold text-amber-900">
                          {contact.number}
                        </span>
                      ) : (
                        <a
                          href={`tel:${contact.number}`}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#E7F1E3] px-3 py-1.5 font-mono text-sm font-bold text-[#176B3A] hover:bg-[#D5E7CF]"
                        >
                          {contact.number}
                        </a>
                      )}
                    </div>

                    {contact.notes && (
                      <p className="mt-2 text-xs leading-5 text-[#607568]">
                        {contact.notes}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Urgent Report Form or Login/Create Account Prompt */}
        {submittedReport ? (
          <section className="rounded-3xl border border-[#BBD8C0] bg-white p-6 shadow-sm sm:p-8">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E7F1E3] text-[#176B3A]">
              <Check size={24} />
            </div>

            <h2 className="mt-4 text-2xl font-bold text-[#173B28]">
              {t("report.confirmation.urgentTitle")}
            </h2>
            <p className="mt-2 text-sm leading-6 text-[#607568]">
              {t("report.confirmation.urgentSubtitle")}
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DCE8D9] bg-[#FAFBF7] p-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#607568]">
                  {t("report.confirmation.referenceNumber")}
                </p>
                <p className="mt-1 font-mono text-xl font-bold text-[#176B3A]">
                  {submittedReport.reference_number}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyRef()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE8D9] bg-white px-3.5 py-2 text-xs font-semibold text-[#173B28] hover:bg-[#E7F1E3]"
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
                <span>{copied ? t("copied") : t("report.confirmation.copyRef")}</span>
              </button>
            </div>

            <EmergencyDisclaimerBanner className="mt-5" />

            {gpsOutcomeNote === "shared" && (
              <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-[#BBD8C0] bg-[#FAFBF7] p-4 text-sm text-[#173B28]">
                <MapPin
                  size={17}
                  className="mt-0.5 shrink-0 text-[#2F8F4E]"
                  aria-hidden="true"
                />
                <p>
                  {t("report.urgent.gpsAttachedConfirmation", {
                    defaultValue:
                      "Your one-time GPS location was attached for your assigned emergency responder only.",
                  })}
                </p>
              </div>
            )}

            {gpsOutcomeNote === "unavailable" && (
              <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-sm text-amber-950">
                <MapPin
                  size={17}
                  className="mt-0.5 shrink-0 text-amber-700"
                  aria-hidden="true"
                />
                <p>
                  {t("report.urgent.gpsUnavailableConfirmation", {
                    defaultValue:
                      "GPS location was denied or unavailable, so your urgent report was still submitted using the manual details you entered.",
                  })}
                </p>
              </div>
            )}

            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() =>
                  navigate(`/user/reports/${submittedReport.report_id}`)
                }
                className="rounded-xl bg-[#176B3A] px-5 py-3 text-sm font-semibold text-white hover:bg-[#2F8F4E]"
              >
                {t("report.confirmation.viewReport")}
              </button>
              <button
                type="button"
                onClick={() => navigate("/user/reports")}
                className="rounded-xl border border-[#DCE8D9] bg-white px-5 py-3 text-sm font-semibold text-[#173B28] hover:bg-[#F4F7F2]"
              >
                {t("report.myReports.title")}
              </button>
            </div>
          </section>
        ) : isLoggedInSurvivor ? (
          <section className="rounded-3xl border border-[#DCE8D9] bg-white p-6 shadow-sm sm:p-8">
            <h2 className="text-xl font-bold text-[#173B28]">
              {t("report.urgent.formTitle")}
            </h2>
            <p className="mt-1 text-sm text-[#607568]">
              {t("report.urgent.formSubtitle")}
            </p>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="urgent-short-message"
                  className="mb-1.5 block text-sm font-semibold text-[#173B28]"
                >
                  {t("report.urgent.messageLabel")} *
                </label>
                <textarea
                  id="urgent-short-message"
                  rows={4}
                  required
                  value={shortMessage}
                  onChange={(e) => setShortMessage(e.target.value)}
                  placeholder={t("report.urgent.messagePlaceholder")}
                  className="w-full rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-4 py-3 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E] focus:bg-white"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="urgent-location"
                    className="mb-1.5 block text-sm font-semibold text-[#173B28]"
                  >
                    {t("report.urgent.locationLabel")}
                  </label>
                  <input
                    id="urgent-location"
                    type="text"
                    value={locationText}
                    onChange={(e) => setLocationText(e.target.value)}
                    placeholder={t("report.urgent.locationPlaceholder")}
                    className="w-full rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-4 py-2.5 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E] focus:bg-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor="urgent-safe-contact"
                    className="mb-1.5 block text-sm font-semibold text-[#173B28]"
                  >
                    {t("report.urgent.safeContactLabel")}
                  </label>
                  <input
                    id="urgent-safe-contact"
                    type="text"
                    value={preferredSafeContact}
                    onChange={(e) => setPreferredSafeContact(e.target.value)}
                    placeholder={t("report.urgent.safeContactPlaceholder")}
                    className="w-full rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-4 py-2.5 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E] focus:bg-white"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-[#DCE8D9] bg-[#FAFBF7] p-4">
                <div className="flex items-start gap-3">
                  <MapPin
                    size={18}
                    className="mt-0.5 shrink-0 text-[#2F8F4E]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#173B28]">
                      {t("report.urgent.gpsTitle", {
                        defaultValue: "One-time GPS location sharing (optional)",
                      })}
                    </p>
                    <p className="mt-1 text-xs leading-5 text-[#607568]">
                      {t("report.urgent.gpsPurpose", {
                        defaultValue:
                          "If you give permission below, your browser will share your current GPS coordinates once when you submit this urgent report so an authorized SafeLink emergency responder can locate and assist you. SafeLink never tracks you continuously or in the background, and never sends your location to police automatically.",
                      })}
                    </p>

                    {geolocationSupported ? (
                      <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-sm text-[#173B28]">
                        <input
                          type="checkbox"
                          checked={shareGpsConsent}
                          onChange={(e) => setShareGpsConsent(e.target.checked)}
                          className="mt-1 h-4 w-4 rounded border-[#DCE8D9] text-[#2F8F4E] focus:ring-[#2F8F4E]"
                        />
                        <span>
                          {t("report.urgent.gpsConsentLabel", {
                            defaultValue:
                              "Allow one-time GPS location access when I submit this urgent report",
                          })}
                        </span>
                      </label>
                    ) : (
                      <p className="mt-2 text-xs font-medium text-amber-800">
                        {t("report.urgent.gpsUnsupportedNote", {
                          defaultValue:
                            "GPS is unavailable on this browser or device. You can still enter your location manually above and submit your urgent report.",
                        })}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-red-700 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-red-800 disabled:opacity-60 sm:w-auto"
              >
                {submitting && <Loader2 size={16} className="animate-spin" />}
                <span>
                  {submitting
                    ? t("report.urgent.submitting")
                    : t("report.urgent.submitButton")}
                </span>
              </button>
            </form>
          </section>
        ) : (
          <section className="rounded-3xl border border-[#DCE8D9] bg-white p-6 shadow-sm sm:p-8">
            <h2 className="text-xl font-bold text-[#173B28]">
              {t("report.urgent.authRequiredTitle")}
            </h2>
            <p className="mt-2 text-sm leading-6 text-[#607568]">
              {t("report.urgent.authRequiredDescription")}
            </p>

            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => navigate("/create")}
                className="inline-flex items-center gap-2 rounded-xl bg-[#176B3A] px-5 py-3 text-sm font-semibold text-white hover:bg-[#2F8F4E]"
              >
                <UserPlus size={16} />
                <span>{t("report.urgent.createAnonymous")}</span>
              </button>

              <button
                type="button"
                onClick={() => navigate("/login")}
                className="inline-flex items-center gap-2 rounded-xl border border-[#DCE8D9] bg-white px-5 py-3 text-sm font-semibold text-[#173B28] hover:bg-[#E7F1E3]"
              >
                <LogIn size={16} />
                <span>{t("report.urgent.loginExisting")}</span>
              </button>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
