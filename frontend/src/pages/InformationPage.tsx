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
    <main className="min-h-screen bg-[#FAFBF7] text-[#173B28]">
      <div className="mx-auto max-w-4xl px-4 py-7 sm:px-7 sm:py-9 lg:px-9">
        <button
          type="button"
          onClick={handleBack}
          className="mb-6 inline-flex items-center gap-2 rounded-xl border border-[#DCE8D9] bg-white px-3.5 py-2 text-sm font-semibold text-[#176B3A] shadow-xs transition hover:bg-[#E7F1E3]"
        >
          <ArrowLeft size={16} />
          <span>{t("back")}</span>
        </button>

        <header className="rounded-3xl border border-[#D5E5D1] bg-white p-6 shadow-xs sm:p-8">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#2F8F4E]">
            {t("dashboard.infoLabel", { defaultValue: "INFORMATION & SAFETY" })}
          </p>
          <h1 className="mt-2 text-2xl font-bold text-[#173B28] sm:text-3xl">
            {t("dashboard.info", { defaultValue: "How SafeLink protects your privacy" })}
          </h1>
          <p className="mt-2.5 max-w-2xl text-sm leading-6 text-[#607568]">
            {t("dashboard.infoDescription", {
              defaultValue:
                "Understand anonymous accounts, encryption, notifications, and how confidential reports work.",
            })}
          </p>
        </header>

        <section className="mt-7 grid gap-4 sm:grid-cols-2">
          {pillars.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="rounded-2xl border border-[#DCE8D9] bg-white p-5 shadow-xs"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E7F1E3] text-[#176B3A]">
                  <Icon size={20} />
                </div>
                <h2 className="mt-4 text-base font-bold text-[#173B28]">
                  {item.title}
                </h2>
                <p className="mt-2 text-sm leading-6 text-[#607568]">
                  {item.body}
                </p>
              </div>
            );
          })}
        </section>

        <section className="mt-8 flex flex-wrap gap-3 rounded-2xl border border-[#DCE8D9] bg-[#E7F1E3]/60 p-5">
          <button
            type="button"
            onClick={() => navigate("/awareness")}
            className="inline-flex items-center gap-2 rounded-xl bg-[#176B3A] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#2F8F4E]"
          >
            <BookOpen size={16} />
            <span>{t("dashboard.awareness", { defaultValue: "Awareness Resources" })}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              navigate(isSurvivor ? "/user/report/urgent" : "/report/urgent", {
                state: { from: "/information" },
              })
            }
            className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-800 transition hover:bg-red-100"
          >
            <span>{t("report.dashboard.urgentButton", { defaultValue: "Urgent Help" })}</span>
          </button>
        </section>
      </div>
    </main>
  );
}
