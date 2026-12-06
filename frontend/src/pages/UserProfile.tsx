import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext";
import { useTranslation } from "react-i18next";
import { useVoiceRecorder } from "../context/VoiceRecorderContext";
import {
  getConfidentialProfile,
  logoutUnified,
  sendConfidentialVerification,
  updateConfidentialProfile,
  verifyConfidentialContact,
  type ConfidentialProfileData,
  type SafeContactMethod,
} from "../api/authApi";
import {
  fetchSurvivorNotifications,
  updateSurvivorNotificationPreferences,
} from "../api/reportApi";

interface UserSession {
  safelink_id: string;
  account_type?: "anonymous" | "confidential";
  language: "en" | "am" | "om" | "ti";
  created_at: string;
}

type AdvisorType = "medical" | "legal" | "psychological";

const advisorInfo: Record<
  AdvisorType,
  {
    title: string;
    description: string;
    symbol: string;
  }
> = {
  medical: {
    title: "profile.medicalAdvisor",
    description: "profile.medicalDescription",
    symbol: "✚",
  },
  legal: {
    title: "profile.legalAdvisor",
    description: "profile.legalDescription",
    symbol: "§",
  },
  psychological: {
    title: "profile.psychologicalAdvisor",
    description: "profile.psychologicalDescription",
    symbol: "◌",
  },
};

function UserProfile() {
  const navigate = useNavigate();
  const { language: activeLanguage, setLanguage } = useLanguage();
  const { t } = useTranslation();
  const { cancelRecording } = useVoiceRecorder();

  const [session, setSession] = useState<UserSession | null>(null);
  const [confidentialProfile, setConfidentialProfile] =
    useState<ConfidentialProfileData | null>(null);
  const [verifyChannel, setVerifyChannel] = useState<"email" | "phone" | null>(
    null,
  );
  const [verifyCode, setVerifyCode] = useState("");
  const [verifyStatus, setVerifyStatus] = useState("");
  const [verifyError, setVerifyError] = useState("");
  const [selectedAdvisor, setSelectedAdvisor] = useState<AdvisorType | null>(
    null,
  );

  const [copied, setCopied] = useState(false);
  const [showLanguageMenu, setShowLanguageMenu] = useState(false);
  const [notificationsMuted, setNotificationsMuted] = useState(false);
  const [notifSaving, setNotifSaving] = useState(false);
  const [notifFeedback, setNotifFeedback] = useState("");
  const [prefSaving, setPrefSaving] = useState(false);
  const [prefStatus, setPrefStatus] = useState("");

  useEffect(() => {
    const savedSession = localStorage.getItem("safelink_session");

    if (!savedSession) {
      navigate("/login");
      return;
    }

    try {
      const parsedSession: UserSession = JSON.parse(savedSession);

      if (!parsedSession.safelink_id) {
        navigate("/login");
        return;
      }

      setSession(parsedSession);

      if (parsedSession.account_type === "confidential") {
        void getConfidentialProfile()
          .then((res) => {
            if (res.profile) setConfidentialProfile(res.profile);
          })
          .catch(() => {});
      }

      void fetchSurvivorNotifications()
        .then((notif) => {
          setNotificationsMuted(Boolean(notif.notifications_muted));
        })
        .catch(() => {});

      const savedAdvisor = localStorage.getItem(
        `safelink_selected_advisor_${parsedSession.safelink_id}`,
      );

      if (
        savedAdvisor === "medical" ||
        savedAdvisor === "legal" ||
        savedAdvisor === "psychological"
      ) {
        setSelectedAdvisor(savedAdvisor);
      }
    } catch {
      localStorage.removeItem("safelink_session");
      navigate("/login");
    }
  }, [navigate]);

  const handleCopy = async () => {
    if (!session?.safelink_id) return;

    try {
      await navigator.clipboard.writeText(session.safelink_id);

      setCopied(true);

      setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch {
      console.error("Failed to copy SafeLink ID");
    }
  };

  const handleLanguageChange = (language: UserSession["language"]) => {
    if (!session) return;
    setLanguage(language);

    const updatedSession: UserSession = {
      ...session,
      language,
    };

    localStorage.setItem("safelink_session", JSON.stringify(updatedSession));

    setSession(updatedSession);
    setShowLanguageMenu(false);
  };

  const handleOpenChat = () => {
    if (!session || !selectedAdvisor) return;

    localStorage.setItem(
      `safelink_selected_advisor_${session.safelink_id}`,
      selectedAdvisor,
    );

    navigate("/user/dashboard/chat");
  };

  const handleChangeAdvisor = () => {
    navigate("/user/dashboard");
  };

  const handleLogout = async () => {
    cancelRecording();
    await logoutUnified();
    navigate("/login", { replace: true });
  };

  const handleSendVerification = async (channel: "email" | "phone") => {
    setVerifyError("");
    setVerifyStatus("");
    try {
      const res = await sendConfidentialVerification(channel);
      setConfidentialProfile(res.profile);
      setVerifyChannel(channel);
      setVerifyCode("");
      setVerifyStatus(t("auth.verify.codeSent"));
    } catch {
      setVerifyError(t("auth.verify.sendFailed"));
    }
  };

  const handleConfirmVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyChannel) return;
    setVerifyError("");
    setVerifyStatus("");
    try {
      const res = await verifyConfidentialContact(verifyChannel, verifyCode.trim());
      setConfidentialProfile(res.profile);
      setVerifyChannel(null);
      setVerifyCode("");
      setVerifyStatus(t("auth.verify.verifiedSuccess"));
    } catch {
      setVerifyError(t("auth.verify.invalidCode"));
    }
  };

  const handleToggleNotificationMute = async () => {
    try {
      setNotifSaving(true);
      setNotifFeedback("");
      const next = !notificationsMuted;
      const res = await updateSurvivorNotificationPreferences(next);
      setNotificationsMuted(res.notifications_muted);
      setNotifFeedback(
        res.notifications_muted
          ? t("profile.notificationsMutedSaved", {
              defaultValue: "Notifications muted. Report updates are recorded silently.",
            })
          : t("profile.notificationsEnabledSaved", {
              defaultValue: "Notifications enabled for account and report updates.",
            }),
      );
    } catch {
      setNotifFeedback(
        t("profile.notificationsSaveFailed", {
          defaultValue: "Could not save notification preference.",
        }),
      );
    } finally {
      setNotifSaving(false);
    }
  };

  const handleSaveSafeContactPrefs = async (
    nextPrefs: ConfidentialProfileData["safe_contact_preferences"],
  ) => {
    try {
      setPrefSaving(true);
      setPrefStatus("");
      const res = await updateConfidentialProfile({
        safe_contact_preferences: nextPrefs,
      });
      setConfidentialProfile(res.profile);
      setPrefStatus(
        t("profile.safeContactSaved", {
          defaultValue: "Safe contact preferences saved.",
        }),
      );
    } catch {
      setPrefStatus(
        t("profile.safeContactFailed", {
          defaultValue: "Could not save safe contact preferences.",
        }),
      );
    } finally {
      setPrefSaving(false);
    }
  };

  if (!session) {
    return null;
  }

  const formattedDate = new Date(session.created_at).toLocaleDateString(
    activeLanguage === "am"
      ? "am-ET"
      : activeLanguage === "om"
        ? "om-ET"
        : activeLanguage === "ti"
          ? "ti-ET"
          : "en",
    {
      year: "numeric",
      month: "long",
      day: "numeric",
    },
  );

  return (
    <div className="min-h-screen bg-transparent text-[#1E262C]">
      {/* Header */}
      <header className="border-b border-white/40 bg-white/25 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#455A64]">
              {t("profile.account")}
            </p>

            <h1 className="mt-1 text-xl font-semibold tracking-tight text-[#1E262C]">
              {t("profile.title")}
            </h1>
          </div>

          <button
            onClick={() => navigate("/user/dashboard")}
            className="glass-pill-secondary px-4 py-2 text-sm font-semibold text-[#1E262C]"
          >
            {t("common.dashboard")}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-10">
        {/* Profile introduction */}
        <section className="glass-card-elevated relative overflow-hidden">
          <div className="absolute left-0 top-0 h-full w-1.5 bg-gradient-to-b from-[#7FFFD4] to-[#5CE1E6]" />

          <div className="flex flex-col gap-6 px-7 py-7 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-5">
              <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[#7FFFD4]/70 bg-[#1E262C] text-xl font-semibold text-[#7FFFD4] shadow-[0_0_16px_rgba(92,225,230,0.3)]">
                U
              </div>

              <div>
                <h2 className="text-xl font-semibold text-[#1E262C]">{t("profile.user")}</h2>

                <div className="mt-1 flex items-center gap-2 text-sm text-[#455A64]">
                  <span className="h-2 w-2 rounded-full bg-[#5CE1E6]" />
                  {t("profile.privateAccount")}
                </div>
              </div>
            </div>

            <div className="sm:text-right">
              <p className="text-xs text-[#455A64]">{t("safeLinkId")}</p>

              <div className="mt-1 flex items-center gap-2 sm:justify-end">
                <span className="font-mono text-sm font-semibold text-[#1E262C]">
                  {session.safelink_id}
                </span>

                <button
                  onClick={handleCopy}
                  title={t(copied ? "copied" : "copySafeLinkId")}
                  aria-label={
                    t(copied ? "sessionCreatedPage.copiedMessage" : "copySafeLinkId")
                  }
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/50 bg-white/40 text-[#1E262C] transition hover:border-[#5CE1E6] hover:bg-white/60"
                >
                  {copied ? "✓" : "⧉"}
                </button>
              </div>

              {copied && (
                <p className="mt-1 text-xs font-semibold text-[#1E262C]">
                  {t("copied")}
                </p>
              )}
            </div>
          </div>
        </section>

        {/* Account information */}
        <section className="mt-10">
          <div className="mb-4">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#455A64]">
              {t("profile.account")}
            </p>

            <h3 className="mt-1 text-lg font-semibold text-[#1E262C]">{t("profile.accountInfo")}</h3>
          </div>

          <div className="glass-card overflow-visible">
            <div className="grid grid-cols-1 gap-1 border-b border-white/35 px-6 py-5 sm:grid-cols-2">
              <span className="text-sm text-[#455A64]">{t("safeLinkId")}</span>

              <span className="font-mono text-sm font-medium text-[#1E262C] sm:text-right">
                {session.safelink_id}
              </span>
            </div>

            {/* Language */}
            <div className="relative grid grid-cols-1 gap-2 px-6 py-5 sm:grid-cols-2">
              <span className="text-sm text-[#455A64]">{t("profile.preferredLanguage")}</span>

              <div className="flex items-center gap-3 sm:justify-end">
                <span className="text-sm font-medium text-[#1E262C]">
                  {t(`language.${activeLanguage}`)}
                </span>

                <button
                  onClick={() => setShowLanguageMenu(!showLanguageMenu)}
                  className="text-sm font-semibold text-[#1E262C] underline decoration-[#5CE1E6] underline-offset-4 hover:text-[#455A64]"
                >
                  {t("profile.change")}
                </button>
              </div>

              {showLanguageMenu && (
                <div className="glass-card-elevated absolute right-6 top-[70px] z-20 w-44 overflow-hidden">
                  {(["en", "am", "om", "ti"] as UserSession["language"][]).map(
                    (language) => (
                      <button
                        key={language}
                        onClick={() => handleLanguageChange(language)}
                        className={`block w-full px-4 py-3 text-left text-sm transition hover:bg-white/40 ${
                          activeLanguage === language
                            ? "bg-white/35 font-semibold text-[#1E262C]"
                            : "text-[#455A64]"
                        }`}
                      >
                        {t(`language.${language}`)}
                      </button>
                    ),
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-1 border-t border-white/35 px-6 py-5 sm:grid-cols-2">
              <span className="text-sm text-[#455A64]">{t("profile.accountType")}</span>

              <span className="text-sm font-medium text-[#1E262C] sm:text-right">
                {session.account_type === "confidential"
                  ? t("auth.register.confidentialCardTitle")
                  : t("auth.register.anonymousCardTitle")}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-1 border-t border-white/35 px-6 py-5 sm:grid-cols-2">
              <span className="text-sm text-[#455A64]">{t("profile.created")}</span>

              <span className="text-sm font-medium text-[#1E262C] sm:text-right">
                {formattedDate}
              </span>
            </div>
          </div>
        </section>

        {confidentialProfile && (
          <section className="mt-10">
            <div className="mb-4">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#455A64]">
                {t("auth.register.confidentialCardTitle")}
              </p>
              <h3 className="mt-1 text-lg font-semibold text-[#1E262C]">
                {t("auth.confidential.safeContactTitle")}
              </h3>
            </div>

            <div className="glass-card px-6 py-5 text-sm">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <span className="text-xs text-[#455A64]">
                    {t("auth.confidential.email")}
                  </span>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="font-medium text-[#1E262C]">
                      {confidentialProfile.email || t("advisorWorkspace.notProvided")}
                    </span>
                    {confidentialProfile.email &&
                      (confidentialProfile.email_verified ? (
                        <span className="rounded-full border border-[#7FFFD4]/70 bg-white/50 px-2.5 py-0.5 text-xs font-semibold text-[#1E262C]">
                          {t("auth.verify.verifiedBadge")}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSendVerification("email")}
                          className="text-xs font-semibold text-[#1E262C] underline decoration-[#5CE1E6]"
                        >
                          {t("auth.verify.sendCode")}
                        </button>
                      ))}
                  </div>
                </div>

                <div>
                  <span className="text-xs text-[#455A64]">
                    {t("auth.confidential.phone")}
                  </span>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="font-medium text-[#1E262C]">
                      {confidentialProfile.phone || t("advisorWorkspace.notProvided")}
                    </span>
                    {confidentialProfile.phone &&
                      (confidentialProfile.phone_verified ? (
                        <span className="rounded-full border border-[#7FFFD4]/70 bg-white/50 px-2.5 py-0.5 text-xs font-semibold text-[#1E262C]">
                          {t("auth.verify.verifiedBadge")}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSendVerification("phone")}
                          className="text-xs font-semibold text-[#1E262C] underline decoration-[#5CE1E6]"
                        >
                          {t("auth.verify.sendCode")}
                        </button>
                      ))}
                  </div>
                </div>
              </div>

              {verifyChannel && (
                <form
                  onSubmit={handleConfirmVerification}
                  className="mt-4 flex flex-wrap gap-2"
                >
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={verifyCode}
                    onChange={(e) =>
                      setVerifyCode(e.target.value.replace(/\D/g, ""))
                    }
                    placeholder={t("auth.verify.codePlaceholder")}
                    className="glass-input px-3 py-2 text-sm text-[#1E262C]"
                  />
                  <button
                    type="submit"
                    disabled={verifyCode.length !== 6}
                    className="glass-pill-glow px-5 py-2 text-xs font-semibold disabled:opacity-50"
                  >
                    {t("auth.verify.verifyButton")}
                  </button>
                </form>
              )}

              {verifyStatus && (
                <p className="mt-2 text-xs font-medium text-[#1E262C]">
                  {verifyStatus}
                </p>
              )}
              {verifyError && (
                <p className="mt-2 text-xs font-medium text-red-700">
                  {verifyError}
                </p>
              )}

              {/* Safe Contact & Alert Preferences */}
              <div className="mt-6 border-t border-white/35 pt-5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#455A64]">
                  {t("profile.safeContactPrefsTitle", {
                    defaultValue: "Contact Safety Preferences",
                  })}
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="glass-subcard flex cursor-pointer items-center gap-2.5 px-3.5 py-2.5">
                    <input
                      type="checkbox"
                      disabled={prefSaving}
                      checked={confidentialProfile.safe_contact_preferences.do_not_contact}
                      onChange={(e) =>
                        void handleSaveSafeContactPrefs({
                          ...confidentialProfile.safe_contact_preferences,
                          do_not_contact: e.target.checked,
                          preferred_method: e.target.checked
                            ? "none"
                            : confidentialProfile.safe_contact_preferences.preferred_method,
                        })
                      }
                      className="h-4 w-4 accent-[#1E262C]"
                    />
                    <span className="text-xs font-semibold text-[#1E262C]">
                      {t("auth.confidential.doNotContact", {
                        defaultValue: "Do not contact me externally",
                      })}
                    </span>
                  </label>

                  <div>
                    <select
                      disabled={
                        prefSaving ||
                        confidentialProfile.safe_contact_preferences.do_not_contact
                      }
                      value={confidentialProfile.safe_contact_preferences.preferred_method}
                      onChange={(e) =>
                        void handleSaveSafeContactPrefs({
                          ...confidentialProfile.safe_contact_preferences,
                          preferred_method: e.target.value as SafeContactMethod,
                        })
                      }
                      aria-label={t("auth.confidential.preferredMethod", {
                        defaultValue: "Preferred contact method",
                      })}
                      className="glass-input w-full px-3 py-2 text-xs font-semibold text-[#1E262C]"
                    >
                      <option value="in_app_only">In-app updates only</option>
                      <option value="email">Email (verified)</option>
                      <option value="sms">SMS (verified)</option>
                      <option value="phone">Phone call</option>
                      <option value="none">None / Do not contact</option>
                    </select>
                  </div>
                </div>
                {prefStatus && (
                  <p className="mt-2 text-xs font-medium text-[#1E262C]">
                    {prefStatus}
                  </p>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Notification Preference (Mute / Notify) */}
        <section className="mt-10">
          <div className="mb-4">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#455A64]">
              {t("profile.notificationsSectionEyebrow", {
                defaultValue: "ALERTS & PRIVACY",
              })}
            </p>
            <h3 className="mt-1 text-lg font-semibold text-[#1E262C]">
              {t("profile.notificationsSectionTitle", {
                defaultValue: "Notification Preferences",
              })}
            </h3>
          </div>

          <div className="glass-card flex flex-col gap-4 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-[#1E262C]">
                {notificationsMuted
                  ? t("report.notifications.mutedLabel", {
                      defaultValue: "Notifications Muted",
                    })
                  : t("report.notifications.activeLabel", {
                      defaultValue: "Notifications On",
                    })}
              </p>
              <p className="mt-1 max-w-xl text-xs leading-5 text-[#455A64]">
                {t("profile.notificationsMuteDescription", {
                  defaultValue:
                    "Mute notifications to pause external alerts and keep report updates quiet inside your private report list.",
                })}
              </p>
              {notifFeedback && (
                <p className="mt-2 text-xs font-medium text-[#1E262C]">
                  {notifFeedback}
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={notifSaving}
              onClick={() => void handleToggleNotificationMute()}
              className={`shrink-0 px-5 py-2.5 text-xs font-semibold transition ${
                notificationsMuted
                  ? "rounded-full border border-amber-300/70 bg-amber-50/75 text-amber-900 backdrop-blur-sm hover:bg-amber-100/80"
                  : "glass-pill-glow"
              } disabled:opacity-60`}
            >
              {notificationsMuted
                ? t("profile.unmuteNotifications", {
                    defaultValue: "Enable Notifications",
                  })
                : t("profile.muteNotifications", {
                    defaultValue: "Mute Notifications",
                  })}
            </button>
          </div>
        </section>

        {/* Support */}
        <section className="mt-10">
          <div className="mb-4">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#455A64]">
              {t("profile.support")}
            </p>

            <h3 className="mt-1 text-lg font-semibold text-[#1E262C]">{t("profile.yourAdvisor")}</h3>
          </div>

          {selectedAdvisor ? (
            <div className="glass-card px-6 py-6">
              <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-4">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#7FFFD4]/60 bg-[#1E262C] text-lg font-semibold text-[#7FFFD4]">
                    {advisorInfo[selectedAdvisor].symbol}
                  </div>

                  <div>
                    <h4 className="font-semibold text-[#1E262C]">
                      {t(advisorInfo[selectedAdvisor].title)}
                    </h4>

                    <p className="mt-1 text-sm text-[#455A64]">
                      {t(advisorInfo[selectedAdvisor].description)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row">
                  <button
                    onClick={handleChangeAdvisor}
                    className="glass-pill-secondary px-4 py-2.5 text-sm font-medium text-[#1E262C]"
                  >
                    {t("profile.changeAdvisor")}
                  </button>

                  <button
                    onClick={handleOpenChat}
                    className="glass-pill-glow px-5 py-2.5 text-sm font-medium"
                  >
                    {t("profile.openChat")}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="glass-card px-6 py-6">
              <p className="text-sm text-[#455A64]">
                {t("profile.noAdvisor")}
              </p>

              <button
                onClick={() => navigate("/user/dashboard")}
                className="mt-4 text-sm font-semibold text-[#1E262C] underline decoration-[#5CE1E6] underline-offset-4"
              >
                {t("profile.findAdvisor")}
              </button>
            </div>
          )}
        </section>

        {/* Session security */}
        <section className="mt-10">
          <div className="mb-4">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#455A64]">
              {t("profile.security")}
            </p>

            <h3 className="mt-1 text-lg font-semibold text-[#1E262C]">{t("profile.sessionSecurity")}</h3>
          </div>

          <div className="glass-subcard flex items-start gap-4 px-6 py-5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#7FFFD4]/70 bg-[#1E262C] text-[#7FFFD4] shadow-sm">
              ✓
            </div>

            <div>
              <p className="text-sm font-semibold text-[#1E262C]">
                {t("profile.sessionActive")}
              </p>

              <p className="mt-1 max-w-2xl text-sm leading-6 text-[#455A64]">
                {t("profile.sessionActiveDescription")}
              </p>
            </div>
          </div>
        </section>

        {/* Privacy */}
        <section className="mt-10 border-t border-white/35 pt-8">
          <div className="flex items-start gap-4">
            <div>
              <h3 className="text-sm font-semibold text-[#1E262C]">
                {t("profile.keepIdPrivate")}
              </h3>

              <p className="mt-1 max-w-2xl text-sm leading-6 text-[#455A64]">
                {t("profile.idWarning")}
              </p>
            </div>
          </div>
        </section>

        {/* Logout */}
        <div className="mt-8 border-t border-white/35 pt-6">
          <button
            onClick={handleLogout}
            className="text-sm font-medium text-red-700 transition hover:text-red-800 hover:underline"
          >
            {t("common.logOut")}
          </button>
        </div>
      </main>
    </div>
  );
}

export default UserProfile;
