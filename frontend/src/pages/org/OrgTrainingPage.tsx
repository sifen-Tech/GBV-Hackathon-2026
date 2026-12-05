import { useEffect, useState } from "react";
import { GraduationCap, Headset, Lock, Sparkles } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  fetchOrgOverview,
  type OrganizationOverviewResponse,
} from "../../api/organizationApi";

export default function OrgTrainingPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [overview, setOverview] = useState<OrganizationOverviewResponse | null>(
    null,
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void fetchOrgOverview()
      .then(setOverview)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10 text-sm text-[#5B6F62] sm:px-8">
        {t("common.loading")}
      </div>
    );
  }

  const sub = overview?.subscription;
  const isActive = sub?.status === "active";
  const entitlements = sub?.entitlements || [];
  const hasTraining = isActive && entitlements.includes("training");
  const hasAdditionalTraining =
    isActive && entitlements.includes("additional_training");
  const hasDedicatedSupport =
    isActive && entitlements.includes("dedicated_org_support");

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-7 sm:px-8">
      <header>
        <h1 className="text-2xl font-bold text-[#173B28]">
          {t("org.training.title")}
        </h1>
        <p className="mt-1 text-sm text-[#5B6F62]">{t("org.training.subtitle")}</p>
      </header>

      {!hasTraining ? (
        <div className="rounded-2xl border border-[#DCE9D8] bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E7F1E3] text-[#176B3A]">
            <Lock size={22} />
          </div>
          <h2 className="mt-4 text-lg font-bold text-[#173B28]">
            {t("org.training.lockedTitle")}
          </h2>
          <p className="mt-2 text-sm text-[#5B6F62]">
            {t("org.training.lockedBody")}
          </p>
          <button
            type="button"
            onClick={() => navigate("/org/dashboard/billing")}
            className="mt-5 rounded-xl bg-[#2F8F4E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#176B3A]"
          >
            {t("org.overview.manageBilling")}
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          <section className="rounded-2xl border border-[#DCE9D8] bg-white p-6 shadow-sm">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#E7F1E3] text-[#176B3A]">
                <GraduationCap size={24} />
              </div>
              <div>
                <span className="inline-flex rounded-full bg-[#E7F1E3] px-3 py-1 text-xs font-semibold text-[#176B3A]">
                  {t("comingSoon")}
                </span>
                <h2 className="mt-3 text-lg font-bold text-[#173B28]">
                  {t("org.training.placeholderTitle")}
                </h2>
                <p className="mt-1 text-sm leading-6 text-[#5B6F62]">
                  {t("org.training.placeholderBody")}
                </p>
              </div>
            </div>
          </section>

          {hasAdditionalTraining && (
            <section className="rounded-2xl border border-[#2F8F4E]/30 bg-[#E7F1E3]/60 p-6">
              <div className="flex items-start gap-3">
                <Sparkles size={20} className="mt-0.5 shrink-0 text-[#176B3A]" />
                <div>
                  <h3 className="text-sm font-bold text-[#173B28]">
                    {t("org.training.additionalTitle")}
                  </h3>
                  <p className="mt-1 text-xs leading-5 text-[#365844]">
                    {t("org.training.additionalBody")}
                  </p>
                </div>
              </div>
            </section>
          )}

          {hasDedicatedSupport && overview?.dedicated_support_contact.available && (
            <section className="rounded-2xl border border-[#DCE9D8] bg-white p-6 shadow-sm">
              <div className="flex items-start gap-3">
                <Headset size={20} className="mt-0.5 shrink-0 text-[#176B3A]" />
                <div>
                  <h3 className="text-sm font-bold text-[#173B28]">
                    {t("org.overview.dedicatedSupportTitle")}
                  </h3>
                  <p className="mt-1 text-xs leading-5 text-[#5B6F62]">
                    {t("org.overview.dedicatedSupportBody", {
                      email: overview.dedicated_support_contact.contact_email,
                    })}
                  </p>
                </div>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
