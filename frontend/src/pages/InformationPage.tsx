import { ArrowLeft, BookOpen, EyeOff, HeartHandshake, Lock, ShieldCheck } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { getAuthRole, getAuthToken } from "../services/auth";
import { getSafelinkId } from "../services/session";

export default function InformationPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();

  const isSurvivor =
    Boolean(getAuthToken()) &&
    getAuthRole() === "survivor" &&
    Boolean(getSafelinkId());

  const handleBack = () => {
    const idx =
      typeof window !== "undefined" &&
      window.history.state &&
      typeof window.history.state.idx === "number"
        ? window.history.state.idx
        : 0;
    if (idx > 0) {
      navigate(-1);
    } else {
      navigate(isSurvivor ? "/user/dashboard" : "/support");
    }
  };

  const pillars = [
    {
      icon: EyeOff,
      title: t("infoPage.anonymousTitle", {
        defaultValue: "Anonymous & Confidential Choices",
      }),
      body: t("infoPage.anonymousBody", {
        defaultValue:
          "Use SafeLink completely anonymously with a generated SafeLink ID, or create a confidential account with encrypted optional contact preferences that you control at all times.",
      }),
    },
    {
      icon: Lock,
      title: t("infoPage.isolationTitle", {
        defaultValue: "Strict Role & Data Isolation",
      }),
      body: t("infoPage.isolationBody", {
        defaultValue:
          "Advisors, administrators, and public visitors cannot inspect confidential contact details or private GBV report submissions. Only authorized caseworkers review reports.",
      }),
    },
    {
      icon: HeartHandshake,
      title: t("infoPage.supportTitle", {
        defaultValue: "Guided Support, AI Assistance & Human Advisors",
      }),
      body: t("infoPage.supportBody", {
        defaultValue:
          "Ask questions in the SafeLink Knowledge Assistant grounded in verified resources, or connect directly to medical, legal, and psychological human advisors.",
      }),
    },
    {
      icon: ShieldCheck,
      title: t("infoPage.quickExitTitle", {
        defaultValue: "Rapid Exit & Safe Preferences",
      }),
      body: t("infoPage.quickExitBody", {
        defaultValue:
          "Use Quick Exit at any time to leave SafeLink immediately, and mute notifications or restrict external contact whenever safety requires silence.",
      }),
    },
  ];

  return (
    <main className="min-h-screen bg-transparent text-[#1E262C]">
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-7 sm:py-10 lg:px-9">
        <button
          type="button"
          onClick={handleBack}
          className="glass-pill-secondary mb-6 gap-2 px-4 py-2 text-xs"
        >
          <ArrowLeft size={16} />
          <span>{t("back")}</span>
        </button>

        <header className="glass-card p-6 sm:p-8">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#3D4B56]">
            {t("dashboard.infoLabel", { defaultValue: "INFORMATION & SAFETY" })}
          </p>
          <h1 className="mt-2 text-2xl font-bold text-[#1E262C] sm:text-3xl">
            {t("dashboard.info", { defaultValue: "How SafeLink protects your privacy" })}
          </h1>
          <p className="mt-2.5 max-w-2xl text-sm leading-6 text-[#3D4B56]">
            {t("dashboard.infoDescription", {
              defaultValue:
                "Understand anonymous accounts, encryption, notifications, and how confidential reports work.",
            })}
          </p>
        </header>

        <section className="mt-7 grid gap-5 sm:grid-cols-2">
          {pillars.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="glass-card p-6"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#7FFFD4]/60 bg-white/45 text-[#1E262C]">
                  <Icon size={20} />
                </div>
                <h2 className="mt-4 text-base font-bold text-[#1E262C]">
                  {item.title}
                </h2>
                <p className="mt-2 text-sm leading-6 text-[#3D4B56]">
                  {item.body}
                </p>
              </div>
            );
          })}
        </section>

        <section className="glass-card mt-8 flex flex-wrap gap-3 p-5">
          <button
            type="button"
            onClick={() => navigate("/awareness")}
            className="glass-pill-glow gap-2 px-5 py-2.5 text-sm"
          >
            <BookOpen size={16} className="text-[#7FFFD4]" />
            <span>{t("dashboard.awareness", { defaultValue: "Awareness Resources" })}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              navigate(isSurvivor ? "/user/report/urgent" : "/report/urgent", {
                state: { from: "/information" },
              })
            }
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-red-300/70 bg-red-50/80 px-5 py-2.5 text-sm font-semibold text-red-900 transition hover:bg-red-100"
          >
            <span>{t("report.dashboard.urgentButton", { defaultValue: "Urgent Help" })}</span>
          </button>
        </section>
      </div>
    </main>
  );
}
