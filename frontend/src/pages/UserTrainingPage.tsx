import { useEffect, useState } from "react";
import { GraduationCap, HeartHandshake, Lock, Sparkles } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  fetchMySurvivorEntitlements,
  recordSurvivorOrgEvent,
  type SurvivorEntitlementsResponse,
} from "../api/organizationApi";

export default function UserTrainingPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [entitlements, setEntitlements] =
    useState<SurvivorEntitlementsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void fetchMySurvivorEntitlements()
      .then((res) => {
        setEntitlements(res);
        if (res.status === "active" && res.entitlements.includes("training")) {
          void recordSurvivorOrgEvent({
            event_type: "training_view",
            content_id: "workplace-training-hub",
            topic: "training",
          });
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-5 py-10 text-sm text-[#607568]">
        {t("common.loading")}
      </div>
    );
  }

  const hasTraining =
    entitlements?.status === "active" &&
    entitlements.entitlements.includes("training");
  const hasAdditional =
    entitlements?.status === "active" &&
    entitlements.entitlements.includes("additional_training");

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-5 py-8 text-[#173B28]">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#2F8F4E]">
          {t("org.userTraining.eyebrow")}
        </p>
        <h1 className="mt-1 text-2xl font-bold">{t("org.userTraining.title")}</h1>
        <p className="mt-1 text-sm text-[#607568]">{t("org.userTraining.subtitle")}</p>
      </header>

      {!hasTraining ? (
        <section className="rounded-2xl border border-[#DCE8D9] bg-white p-6 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E7F1E3] text-[#176B3A]">
              <Lock size={19} />
            </div>
            <div>
              <h2 className="text-base font-bold">
                {entitlements?.status === "lapsed"
                  ? t("org.userTraining.lapsedTitle")
                  : t("org.userTraining.notIncludedTitle")}
              </h2>
              <p className="mt-1 text-sm leading-6 text-[#607568]">
                {t("org.userTraining.notIncludedBody")}
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => navigate("/join-organization")}
                  className="rounded-xl bg-[#2F8F4E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#176B3A]"
                >
                  {t("org.join.joinExistingButton")}
                </button>
                <button
                  type="button"
                  onClick={() => navigate("/user/dashboard")}
                  className="rounded-xl border border-[#BFD5C2] px-4 py-2 text-xs font-semibold text-[#176B3A]"
                >
                  {t("common.dashboard")}
                </button>
              </div>
            </div>
          </div>
        </section>
      ) : (
        <section className="space-y-4">
          <div className="rounded-2xl border border-[#DCE8D9] bg-white p-6 shadow-sm">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#E7F1E3] text-[#176B3A]">
                <GraduationCap size={24} />
              </div>
              <div>
                <span className="inline-flex rounded-full bg-[#E7F1E3] px-3 py-1 text-xs font-semibold text-[#176B3A]">
                  {t("comingSoon")}
                </span>
                <h2 className="mt-2 text-lg font-bold">
                  {t("org.training.placeholderTitle")}
                </h2>
                <p className="mt-1 text-sm leading-6 text-[#607568]">
                  {t("org.training.placeholderBody")}
                </p>
              </div>
            </div>
          </div>

          {hasAdditional && (
            <div className="rounded-2xl border border-[#2F8F4E]/25 bg-[#E7F1E3]/70 p-5">
              <div className="flex items-start gap-3">
                <Sparkles size={18} className="mt-0.5 shrink-0 text-[#176B3A]" />
                <div>
                  <h3 className="text-sm font-bold">{t("org.training.additionalTitle")}</h3>
                  <p className="mt-1 text-xs leading-5 text-[#365844]">
                    {t("org.training.additionalBody")}
                  </p>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Safety is never paywalled */}
      <section className="rounded-2xl border border-[#CFE2D1] bg-[#E7F1E3]/60 p-5">
        <div className="flex items-start gap-3">
          <HeartHandshake size={19} className="mt-0.5 shrink-0 text-[#176B3A]" />
          <p className="text-xs leading-5 text-[#365844]">
            {t("org.userTraining.safetyNeverPaywalled")}
          </p>
        </div>
      </section>
    </main>
  );
}
