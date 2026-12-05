import { BookOpen, ArrowLeft, ArrowRight, HeartHandshake, Lock, ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { getAuthRole, getAuthToken } from "../services/auth";
import { getSafelinkId } from "../services/session";

export default function SafeLinkWelcomePage() {
  const { t } = useTranslation();

  const hasActiveSurvivorSession =
    Boolean(getAuthToken()) &&
    getAuthRole() === "survivor" &&
    Boolean(getSafelinkId());

  const supportDestination = hasActiveSurvivorSession
    ? "/user/dashboard"
    : "/support";

  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-[#FAFBF7] px-4 pt-8 pb-24 text-[#173B28] sm:px-6 sm:py-12">
      <section
        aria-labelledby="safelink-welcome-title"
        className="w-full max-w-lg rounded-3xl border border-[#DCE8D9] bg-white p-6 shadow-sm sm:p-9"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#E7F1E3] text-[#2F8F4E]">
            <ShieldCheck size={22} aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#2F8F4E]">
              {t("safelinkWelcome.eyebrow", {
                defaultValue: "Private Support Space",
              })}
            </p>
            <h1
              id="safelink-welcome-title"
              className="text-2xl font-semibold tracking-tight text-[#173B28]"
            >
              {t("safelinkWelcome.title", {
                defaultValue: "Welcome to SafeLink",
              })}
            </h1>
          </div>
        </div>

        <p className="mt-4 text-sm leading-6 text-[#607568] sm:text-base sm:leading-7">
          {t("safelinkWelcome.description", {
            defaultValue:
              "SafeLink offers a private space to read trusted awareness resources or access confidential support services at your own pace.",
          })}
        </p>

        <ul className="mt-5 space-y-2.5 rounded-2xl border border-[#E7F1E3] bg-[#FAFBF7] p-4 text-xs leading-5 text-[#496253] sm:text-sm">
          <li className="flex items-start gap-2.5">
            <BookOpen
              size={16}
              className="mt-0.5 shrink-0 text-[#2F8F4E]"
              aria-hidden="true"
            />
            <span>
              {t("safelinkWelcome.pointResources", {
                defaultValue:
                  "Explore public awareness information without creating an account.",
              })}
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <HeartHandshake
              size={16}
              className="mt-0.5 shrink-0 text-[#2F8F4E]"
              aria-hidden="true"
            />
            <span>
              {t("safelinkWelcome.pointSupport", {
                defaultValue:
                  "Continue to support services only if and when you choose.",
              })}
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <Lock
              size={16}
              className="mt-0.5 shrink-0 text-[#2F8F4E]"
              aria-hidden="true"
            />
            <span>
              {t("safelinkWelcome.pointPrivacy", {
                defaultValue:
                  "Nothing is submitted, shared, or sent to an advisor automatically.",
              })}
            </span>
          </li>
        </ul>

        <div className="mt-6 flex flex-col gap-3">
          <Link
            to="/awareness"
            className="group flex min-h-12 items-center justify-between gap-3 rounded-2xl border border-[#DCE8D9] bg-[#E7F1E3] px-5 py-3.5 text-left transition hover:bg-[#DCEBD7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F8F4E] focus-visible:ring-offset-2"
          >
            <div>
              <span className="block text-sm font-semibold text-[#173B28]">
                {t("safelinkWelcome.exploreAwareness", {
                  defaultValue: "Explore awareness resources",
                })}
              </span>
              <span className="mt-0.5 block text-xs text-[#496253]">
                {t("safelinkWelcome.exploreAwarenessHint", {
                  defaultValue: "Read helpful guides and safety information",
                })}
              </span>
            </div>
            <ArrowRight
              size={18}
              className="shrink-0 text-[#176B3A] transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </Link>

          <Link
            to={supportDestination}
            className="group flex min-h-12 items-center justify-between gap-3 rounded-2xl bg-[#2F8F4E] px-5 py-3.5 text-left text-white transition hover:bg-[#176B3A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F8F4E] focus-visible:ring-offset-2"
          >
            <div>
              <span className="block text-sm font-semibold">
                {t("safelinkWelcome.continueSupport", {
                  defaultValue: "Continue to support services",
                })}
              </span>
              <span className="mt-0.5 block text-xs text-white/85">
                {hasActiveSurvivorSession
                  ? t("safelinkWelcome.continueSupportActiveHint", {
                      defaultValue: "Open your private SafeLink support space",
                    })
                  : t("safelinkWelcome.continueSupportHint", {
                      defaultValue:
                        "Learn about private sessions and support options",
                    })}
              </span>
            </div>
            <ArrowRight
              size={18}
              className="shrink-0 transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </Link>

          <Link
            to="/"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-[#DCE8D9] px-5 py-3 text-sm font-medium text-[#607568] transition hover:bg-[#F5F8F3] hover:text-[#173B28] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F8F4E] focus-visible:ring-offset-2"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            <span>
              {t("safelinkWelcome.returnToKora", {
                defaultValue: "Return to Kora",
              })}
            </span>
          </Link>
        </div>
      </section>
    </main>
  );
}
