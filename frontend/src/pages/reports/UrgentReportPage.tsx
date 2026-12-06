import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  Ambulance,
  ArrowLeft,
  BellRing,
  Brain,
  Check,
  Copy,
  HeartHandshake,
  Loader2,
  LogIn,
  MapPin,
  Phone,
  PhoneCall,
  Scale,
  Send,
  Shield,
  ShieldAlert,
  UserPlus,
  X,
} from "lucide-react";
import QuickExit from "../../components/QuickExit";
import EmergencyDisclaimerBanner from "../../components/reports/EmergencyDisclaimerBanner";
import {
  fetchEmergencyContacts,
  submitEmergencyAssistanceRequest,
  submitUrgentReport,
  type EmergencyAssistanceRequestItem,
  type EmergencyContactItem,
  type ReportDetail,
} from "../../api/reportApi";
import { getAuthRole, getAuthToken } from "../../services/auth";
import { getSafelinkId } from "../../services/session";
import {
  captureOneTimeGpsLocation,
  type CapturedGpsLocation,
} from "../../utils/urgentLocation";

const SECTOR_ICON_MAP: Record<string, typeof Shield> = {
  police: Shield,
  medical: Ambulance,
  gbvHelpline: HeartHandshake,
  psychological: Brain,
  legal: Scale,
  protectionUnit: ShieldAlert,
};

function sanitizeTelHref(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, "");
  return cleaned ? `tel:${cleaned}` : "#";
}

function isVerifiedNumber(num?: string): boolean {
  if (!num) return false;
  const trimmed = num.trim();
  if (!trimmed || trimmed === "REPLACE_WITH_VERIFIED_NUMBER") return false;
  return /[\d]{3,}/.test(trimmed);
}

export default function UrgentReportPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();

  const isLoggedInSurvivor =
    Boolean(getAuthToken()) &&
    getAuthRole() === "survivor" &&
    Boolean(getSafelinkId());

  const [contacts, setContacts] = useState<EmergencyContactItem[]>([]);
  const [loadingContacts, setLoadingContacts] = useState(true);
  const [contactsError, setContactsError] = useState("");

  // Option B: Sector-targeted emergency assistance request modal state
  const [assistanceSector, setAssistanceSector] =
    useState<EmergencyContactItem | null>(null);
  const [assistMessage, setAssistMessage] = useState("");
  const [assistLocation, setAssistLocation] = useState("");
  const [assistSafeContact, setAssistSafeContact] = useState("");
  const [sendingAssistance, setSendingAssistance] = useState(false);
  const [assistanceError, setAssistanceError] = useState("");
  const [assistanceReceipt, setAssistanceReceipt] = useState<{
    message: string;
    request: EmergencyAssistanceRequestItem;
  } | null>(null);

  // Formal Urgent GBV Report state (survivor account)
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
    setLoadingContacts(true);
    setContactsError("");
    fetchEmergencyContacts()
      .then((list) => {
        if (!cancelled) setContacts(list);
      })
      .catch(() => {
        if (!cancelled) {
          setContacts([]);
          setContactsError(
            t("report.urgent.contactsLoadError", {
              defaultValue:
                "Unable to load verified emergency contacts right now. You can still submit an urgent assistance request below.",
            }),
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingContacts(false);
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  /**
   * Return to the actual previous in-app route without forcing a redirect
   * to the User Dashboard. Uses browser/React Router history when available,
   * falls back to the caller-provided route state, and uses a safe public or
   * reporting-entry fallback if opened directly.
   */
  const handleBack = () => {
    const navState = location.state as { from?: string } | null;
    const historyIdx =
      typeof window !== "undefined" &&
      window.history.state &&
      typeof window.history.state.idx === "number"
        ? window.history.state.idx
        : 0;

    if (historyIdx > 0) {
      navigate(-1);
      return;
    }

    if (navState?.from && navState.from !== location.pathname) {
      navigate(navState.from);
      return;
    }

    navigate(
      location.pathname.startsWith("/user/") && isLoggedInSurvivor
        ? "/user/report"
        : "/support",
    );
  };

  const openAssistanceRequest = (sector: EmergencyContactItem) => {
    setAssistanceSector(sector);
    setAssistanceError("");
    setAssistMessage("");
  };

  const handleSubmitAssistanceRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assistanceSector) return;

    if (!assistMessage.trim()) {
      setAssistanceError(
        t("report.urgent.assistanceMessageRequired", {
          defaultValue:
            "Please briefly describe the urgent assistance you need.",
        }),
      );
      return;
    }

    setSendingAssistance(true);
    setAssistanceError("");

    try {
      const result = await submitEmergencyAssistanceRequest({
        contact_id: assistanceSector.contact_id,
        message: assistMessage.trim(),
        location_text: assistLocation.trim() || undefined,
        preferred_safe_contact: assistSafeContact.trim() || undefined,
      });

      setAssistanceReceipt(result);
      setAssistanceSector(null);
      setAssistMessage("");
      setAssistLocation("");
      setAssistSafeContact("");
    } catch (err: unknown) {
      const axiosMsg = (
        err as { response?: { data?: { message?: string } } }
      )?.response?.data?.message;
      setAssistanceError(
        axiosMsg ||
          t("report.urgent.assistanceSendFailed", {
            defaultValue:
              "Could not send emergency notification right now. Please try again or call an emergency service directly.",
          }),
      );
    } finally {
      setSendingAssistance(false);
    }
  };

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

      <div className="mx-auto max-w-5xl px-4 py-7 sm:px-7 sm:py-9 lg:px-9">
        <button
          type="button"
          onClick={handleBack}
          className="mb-5 inline-flex items-center gap-2 rounded-xl border border-[#DCE8D9] bg-white px-3.5 py-2 text-sm font-semibold text-[#176B3A] shadow-xs transition hover:bg-[#E7F1E3]"
        >
          <ArrowLeft size={16} />
          <span>{t("back")}</span>
        </button>

        <header className="mb-6 rounded-3xl border border-red-200 bg-white p-6 shadow-sm">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-red-50 text-red-700">
              <ShieldAlert size={24} />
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

        {/* Option B Assistance Request Receipt Banner */}
        {assistanceReceipt && (
          <div
            role="status"
            className="mb-7 flex flex-col gap-3 rounded-2xl border border-[#2F8F4E]/40 bg-[#E7F1E3] p-5 shadow-xs sm:flex-row sm:items-start sm:justify-between"
          >
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2F8F4E] text-white">
                <Check size={18} />
              </div>
              <div>
                <p className="text-sm font-bold text-[#173B28]">
                  {t("report.urgent.assistanceSentTitle", {
                    defaultValue: "Emergency Assistance Notification Sent",
                  })}
                </p>
                <p className="mt-1 text-sm text-[#173B28]/85">
                  {assistanceReceipt.message}
                </p>
                <p className="mt-2 font-mono text-xs font-semibold text-[#176B3A]">
                  {t("report.urgent.requestIdLabel", {
                    defaultValue: "Request ID",
                  })}
                  : {assistanceReceipt.request.request_id} •{" "}
                  {assistanceReceipt.request.sector_name} •{" "}
                  {assistanceReceipt.request.status.toUpperCase()}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAssistanceReceipt(null)}
              className="self-end rounded-lg p-1.5 text-[#176B3A] hover:bg-white/60 sm:self-start"
              aria-label={t("common.close", { defaultValue: "Close" })}
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* Emergency Sectors Section (accessible even without login) */}
        <section className="mb-8 rounded-3xl border border-[#DCE8D9] bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-bold text-[#173B28] sm:text-xl">
                {t("report.urgent.contactsTitle")}
              </h2>
              <p className="mt-1 text-sm text-[#607568]">
                {t("report.urgent.contactsSubtitle")}
              </p>
            </div>
          </div>

          {contactsError && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900"
            >
              {contactsError}
            </div>
          )}

          {loadingContacts ? (
            <div className="mt-5 flex items-center gap-2 text-sm text-[#607568]">
              <Loader2 size={16} className="animate-spin text-[#2F8F4E]" />
              <span>{t("common.loading")}</span>
            </div>
          ) : contacts.length === 0 ? (
            <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              {t("report.urgent.noContactsConfigured", {
                defaultValue:
                  "Emergency support contacts need to be configured by an administrator.",
              })}
            </div>
          ) : (
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {contacts.map((contact) => {
                const verified = isVerifiedNumber(contact.number);
                const SectorIcon =
                  SECTOR_ICON_MAP[contact.label_key] || Phone;

                return (
                  <article
                    key={contact.contact_id}
                    className="flex flex-col justify-between rounded-2xl border border-[#DCE8D9] bg-[#FAFBF7] p-5 transition hover:border-[#BBD8C0]"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E7F1E3] text-[#176B3A]">
                          <SectorIcon size={19} aria-hidden="true" />
                        </div>
                        <span className="rounded-full border border-[#DCE8D9] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#176B3A]">
                          {contact.availability || "24/7"}
                        </span>
                      </div>

                      <h3 className="mt-3.5 text-base font-bold text-[#173B28]">
                        {contact.name}
                      </h3>

                      {contact.notes && (
                        <p className="mt-1.5 text-xs leading-5 text-[#607568]">
                          {contact.notes}
                        </p>
                      )}

                      <div className="mt-3.5">
                        {verified ? (
                          <div className="rounded-xl border border-[#CFE0CB] bg-white px-3 py-2">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#607568]">
                              {t("report.urgent.telephoneLabel", {
                                defaultValue: "Verified Telephone",
                              })}
                            </p>
                            <p className="mt-0.5 font-mono text-base font-bold text-[#176B3A]">
                              {contact.number}
                            </p>
                          </div>
                        ) : (
                          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                            <div className="flex items-center gap-1.5 font-semibold">
                              <AlertTriangle size={14} className="shrink-0" />
                              <span>
                                {t("report.urgent.needsAdminConfig", {
                                  defaultValue:
                                    "Number not configured by administrator",
                                })}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 flex flex-col gap-2 pt-2">
                      {verified && (
                        <a
                          href={sanitizeTelHref(contact.number)}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#176B3A] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#2F8F4E]"
                        >
                          <PhoneCall size={16} />
                          <span>
                            {t("report.urgent.callButton", {
                              defaultValue: "Call",
                            })}{" "}
                            {contact.number}
                          </span>
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => openAssistanceRequest(contact)}
                        className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition ${
                          verified
                            ? "border border-[#DCE8D9] bg-white text-[#173B28] hover:bg-[#E7F1E3]"
                            : "bg-red-700 text-white hover:bg-red-800"
                        }`}
                      >
                        <BellRing size={15} />
                        <span>
                          {t("report.urgent.requestAssistanceButton", {
                            defaultValue: "Request Assistance Notification",
                          })}
                        </span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Option B Modal: Request Immediate Admin / Sector Assistance */}
        {assistanceSector && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="assistance-modal-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#173B28]/50 p-4 backdrop-blur-xs"
          >
            <div className="w-full max-w-lg rounded-3xl border border-[#DCE8D9] bg-white p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-3 border-b border-[#EEF4EB] pb-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold text-red-800">
                    <BellRing size={12} />
                    {t("report.urgent.assistanceModalEyebrow", {
                      defaultValue: "Urgent Assistance Notification",
                    })}
                  </span>
                  <h2
                    id="assistance-modal-title"
                    className="mt-2 text-lg font-bold text-[#173B28]"
                  >
                    {assistanceSector.name}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setAssistanceSector(null)}
                  className="rounded-lg p-1.5 text-[#607568] hover:bg-[#E7F1E3] hover:text-[#173B28]"
                  aria-label={t("common.close", { defaultValue: "Close" })}
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSubmitAssistanceRequest} className="mt-4 space-y-4">
                <p className="text-xs leading-5 text-[#607568]">
                  {t("report.urgent.assistanceModalDescription", {
                    defaultValue:
                      "Send an immediate assistance notification for this sector directly to authorized SafeLink administrators.",
                  })}
                </p>

                <div>
                  <label
                    htmlFor="assist-message"
                    className="mb-1.5 block text-xs font-semibold text-[#173B28]"
                  >
                    {t("report.urgent.messageLabel")} *
                  </label>
                  <textarea
                    id="assist-message"
                    rows={3}
                    required
                    value={assistMessage}
                    onChange={(e) => setAssistMessage(e.target.value)}
                    placeholder={t("report.urgent.messagePlaceholder")}
                    className="w-full rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3.5 py-2.5 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E] focus:bg-white"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="assist-location"
                      className="mb-1.5 block text-xs font-semibold text-[#173B28]"
                    >
                      {t("report.urgent.locationLabel")}
                    </label>
                    <input
                      id="assist-location"
                      type="text"
                      value={assistLocation}
                      onChange={(e) => setAssistLocation(e.target.value)}
                      placeholder={t("report.urgent.locationPlaceholder")}
                      className="w-full rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3.5 py-2 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E] focus:bg-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="assist-contact"
                      className="mb-1.5 block text-xs font-semibold text-[#173B28]"
                    >
                      {t("report.urgent.safeContactLabel")}
                    </label>
                    <input
                      id="assist-contact"
                      type="text"
                      value={assistSafeContact}
                      onChange={(e) => setAssistSafeContact(e.target.value)}
                      placeholder={t("report.urgent.safeContactPlaceholder")}
                      className="w-full rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3.5 py-2 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E] focus:bg-white"
                    />
                  </div>
                </div>

                {assistanceError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
                  >
                    {assistanceError}
                  </div>
                )}

                <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setAssistanceSector(null)}
                    disabled={sendingAssistance}
                    className="rounded-xl border border-[#DCE8D9] px-4 py-2.5 text-xs font-semibold text-[#173B28] hover:bg-[#FAFBF7]"
                  >
                    {t("common.cancel", { defaultValue: "Cancel" })}
                  </button>
                  <button
                    type="submit"
                    disabled={sendingAssistance}
                    className="inline-flex items-center gap-2 rounded-xl bg-red-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-60"
                  >
                    {sendingAssistance ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Send size={14} />
                    )}
                    <span>
                      {sendingAssistance
                        ? t("report.urgent.submitting")
                        : t("report.urgent.sendAssistanceNotification", {
                            defaultValue: "Send Assistance Notification",
                          })}
                    </span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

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
