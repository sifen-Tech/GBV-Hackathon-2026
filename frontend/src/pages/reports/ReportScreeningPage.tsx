import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  HelpCircle,
  Loader2,
  MessageCircle,
  ShieldAlert,
} from "lucide-react";
import {
  evaluateScreening,
  type IncidentCategory,
  type ScreeningAnswers,
  type ScreeningEvaluationResponse,
  type YesNoNotSure,
} from "../../api/reportApi";

const Q1_OPTIONS: Array<{ value: IncidentCategory; labelKey: string }> = [
  { value: "physical_violence", labelKey: "report.screening.q1Options.physical" },
  { value: "sexual_violence", labelKey: "report.screening.q1Options.sexual" },
  { value: "emotional_abuse", labelKey: "report.screening.q1Options.emotional" },
  { value: "economic_abuse", labelKey: "report.screening.q1Options.economic" },
  {
    value: "gender_discrimination",
    labelKey: "report.screening.q1Options.discrimination",
  },
  { value: "something_else", labelKey: "report.screening.q1Options.other" },
];

const YES_NO_OPTIONS: Array<{ value: YesNoNotSure; labelKey: string }> = [
  { value: "yes", labelKey: "report.screening.yes" },
  { value: "no", labelKey: "report.screening.no" },
  { value: "not_sure", labelKey: "report.screening.notSure" },
];

export default function ReportScreeningPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();

  const [q1, setQ1] = useState<IncidentCategory | "">("");
  const [q2, setQ2] = useState<YesNoNotSure | "">("");
  const [q3, setQ3] = useState<YesNoNotSure | "">("");
  const [q4, setQ4] = useState<YesNoNotSure | "">("");
  const [q5, setQ5] = useState<YesNoNotSure | "">("");
  const [q6, setQ6] = useState("");

  const [evaluating, setEvaluating] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<ScreeningEvaluationResponse | null>(
    null,
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!q1 || !q2 || !q3 || !q4 || !q5) {
      setError(t("report.screening.validationMissing"));
      return;
    }

    setEvaluating(true);
    setError("");
    try {
      const answers: ScreeningAnswers = {
        q1_category: q1,
        q2_unwanted_or_harmful: q2,
        q3_force_or_power_abuse: q3,
        q4_gender_connected: q4,
        q5_safety_dignity_impact: q5,
        q6_brief_description: q6.trim(),
      };
      const evalRes = await evaluateScreening(answers);
      setResult(evalRes);
    } catch {
      setError(t("report.errors.screeningFailed"));
    } finally {
      setEvaluating(false);
    }
  };

  const handleContinue = () => {
    if (!result || !result.can_continue) return;
    navigate("/user/report/new", {
      state: {
        screeningAnswers: result.answers,
        screeningOutcome: result.outcome,
        needsHumanReview: result.needs_human_review,
      },
    });
  };

  if (result) {
    if (result.outcome === "not_within_scope") {
      return (
        <main className="min-h-screen bg-[#FAFBF7] text-[#173B28]">
          <div className="mx-auto max-w-2xl px-4 py-8 sm:px-7">
            <div className="rounded-3xl border border-[#DCE8D9] bg-white p-6 shadow-sm sm:p-8">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E7F1E3] text-[#176B3A]">
                <HelpCircle size={24} />
              </div>

              <h1 className="mt-4 text-2xl font-bold text-[#173B28]">
                {t("report.screening.outOfScopeTitle")}
              </h1>

              <p className="mt-3 text-sm leading-6 text-[#607568]">
                {t("report.screening.outOfScopeBody")}
              </p>

              <p className="mt-3 rounded-2xl border border-[#DCE8D9] bg-[#FAFBF7] p-4 text-xs leading-5 text-[#607568]">
                {t("report.screening.gentleDisclaimer")}
              </p>

              <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                <button
                  type="button"
                  onClick={() => setResult(null)}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#DCE8D9] bg-white px-5 py-3 text-sm font-semibold text-[#173B28] hover:bg-[#E7F1E3]"
                >
                  <ArrowLeft size={16} />
                  <span>{t("report.screening.editAnswers")}</span>
                </button>

                <button
                  type="button"
                  onClick={() => navigate("/user/dashboard/chat")}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#176B3A] px-5 py-3 text-sm font-semibold text-white hover:bg-[#2F8F4E]"
                >
                  <MessageCircle size={16} />
                  <span>{t("report.screening.talkToAdvisor")}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    navigate("/user/report/urgent", {
                      state: { from: "/user/report/screen" },
                    })
                  }
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-5 py-3 text-sm font-semibold text-red-800 hover:bg-red-100"
                >
                  <ShieldAlert size={16} />
                  <span>{t("report.screening.goToUrgent")}</span>
                </button>
              </div>
            </div>
          </div>
        </main>
      );
    }

    const isUnclear = result.outcome === "unclear";

    return (
      <main className="min-h-screen bg-[#FAFBF7] text-[#173B28]">
        <div className="mx-auto max-w-2xl px-4 py-8 sm:px-7">
          <div className="rounded-3xl border border-[#D5E5D1] bg-white p-6 shadow-sm sm:p-8">
            <div
              className={`flex h-12 w-12 items-center justify-center rounded-2xl ${
                isUnclear
                  ? "bg-amber-50 text-amber-700"
                  : "bg-[#E7F1E3] text-[#176B3A]"
              }`}
            >
              {isUnclear ? <HelpCircle size={24} /> : <CheckCircle2 size={24} />}
            </div>

            <h1 className="mt-4 text-2xl font-bold text-[#173B28]">
              {isUnclear
                ? t("report.screening.unclearTitle")
                : t("report.screening.potentialTitle")}
            </h1>

            <p className="mt-3 text-sm leading-6 text-[#607568]">
              {isUnclear
                ? t("report.screening.unclearBody")
                : t("report.screening.potentialBody")}
            </p>

            <p className="mt-3 rounded-2xl border border-[#DCE8D9] bg-[#FAFBF7] p-4 text-xs leading-5 text-[#607568]">
              {t("report.screening.gentleDisclaimer")}
            </p>

            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setResult(null)}
                className="inline-flex items-center gap-2 rounded-xl border border-[#DCE8D9] bg-white px-5 py-3 text-sm font-semibold text-[#173B28] hover:bg-[#E7F1E3]"
              >
                <ArrowLeft size={16} />
                <span>{t("report.screening.editAnswers")}</span>
              </button>

              <button
                type="button"
                onClick={handleContinue}
                className="inline-flex items-center gap-2 rounded-xl bg-[#176B3A] px-5 py-3 text-sm font-semibold text-white hover:bg-[#2F8F4E]"
              >
                <span>{t("report.screening.continueToReport")}</span>
                <ArrowRight size={16} />
              </button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#FAFBF7] text-[#173B28]">
      <div className="mx-auto max-w-3xl px-4 py-7 sm:px-7 sm:py-9">
        <button
          type="button"
          onClick={() => navigate("/user/report")}
          className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-[#176B3A] hover:underline"
        >
          <ArrowLeft size={16} />
          <span>{t("back")}</span>
        </button>

        <header className="mb-6">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#2F8F4E]">
            {t("report.screening.eyebrow")}
          </p>
          <h1 className="mt-2 text-2xl font-bold text-[#173B28] sm:text-3xl">
            {t("report.screening.title")}
          </h1>
          <p className="mt-2 text-sm leading-6 text-[#607568]">
            {t("report.screening.subtitle")}
          </p>
        </header>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Q1 */}
          <fieldset className="rounded-2xl border border-[#DCE8D9] bg-white p-5 sm:p-6">
            <legend className="text-base font-semibold text-[#173B28]">
              1. {t("report.screening.q1")}
            </legend>
            <div className="mt-4 space-y-2.5">
              {Q1_OPTIONS.map((opt) => (
                <label
                  key={opt.value}
                  className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm transition ${
                    q1 === opt.value
                      ? "border-[#2F8F4E] bg-[#E7F1E3]/70 font-semibold text-[#173B28]"
                      : "border-[#DCE8D9] bg-[#FAFBF7] text-[#173B28] hover:bg-[#F4F7F2]"
                  }`}
                >
                  <input
                    type="radio"
                    name="q1"
                    value={opt.value}
                    checked={q1 === opt.value}
                    onChange={() => setQ1(opt.value)}
                    className="accent-[#176B3A]"
                  />
                  <span>{t(opt.labelKey)}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {/* Q2 - Q5 */}
          {(
            [
              { key: "q2", label: t("report.screening.q2"), val: q2, set: setQ2 },
              { key: "q3", label: t("report.screening.q3"), val: q3, set: setQ3 },
              { key: "q4", label: t("report.screening.q4"), val: q4, set: setQ4 },
              { key: "q5", label: t("report.screening.q5"), val: q5, set: setQ5 },
            ] as const
          ).map((item, idx) => (
            <fieldset
              key={item.key}
              className="rounded-2xl border border-[#DCE8D9] bg-white p-5 sm:p-6"
            >
              <legend className="text-base font-semibold text-[#173B28]">
                {idx + 2}. {item.label}
              </legend>
              <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
                {YES_NO_OPTIONS.map((opt) => (
                  <label
                    key={opt.value}
                    className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-4 py-3 text-sm transition ${
                      item.val === opt.value
                        ? "border-[#2F8F4E] bg-[#E7F1E3]/70 font-semibold text-[#173B28]"
                        : "border-[#DCE8D9] bg-[#FAFBF7] text-[#173B28] hover:bg-[#F4F7F2]"
                    }`}
                  >
                    <input
                      type="radio"
                      name={item.key}
                      value={opt.value}
                      checked={item.val === opt.value}
                      onChange={() => item.set(opt.value)}
                      className="accent-[#176B3A]"
                    />
                    <span>{t(opt.labelKey)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}

          {/* Q6 */}
          <div className="rounded-2xl border border-[#DCE8D9] bg-white p-5 sm:p-6">
            <label
              htmlFor="q6-brief"
              className="block text-base font-semibold text-[#173B28]"
            >
              6. {t("report.screening.q6")}
            </label>
            <textarea
              id="q6-brief"
              rows={3}
              value={q6}
              onChange={(e) => setQ6(e.target.value)}
              placeholder={t("report.screening.q6Placeholder")}
              className="mt-3 w-full rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-4 py-3 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E] focus:bg-white"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4">
            <button
              type="button"
              onClick={() =>
                navigate("/user/report/urgent", {
                  state: { from: "/user/report/screen" },
                })
              }
              className="text-xs font-semibold text-red-700 hover:underline"
            >
              {t("report.screening.needUrgentInstead")}
            </button>

            <button
              type="submit"
              disabled={evaluating}
              className="inline-flex items-center gap-2 rounded-xl bg-[#176B3A] px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-[#2F8F4E] disabled:opacity-60"
            >
              {evaluating && <Loader2 size={16} className="animate-spin" />}
              <span>
                {evaluating
                  ? t("report.screening.evaluating")
                  : t("report.screening.submitButton")}
              </span>
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
