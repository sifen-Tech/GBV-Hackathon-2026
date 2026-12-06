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
    <main className="flex min-h-[100dvh] items-center justify-center bg-transparent px-4 pt-10 pb-24 text-[#1E262C] sm:px-6 sm:py-12">
      <section
        aria-labelledby="safelink-welcome-title"
        className="glass-card-elevated w-full max-w-lg p-7 sm:p-10"
      >
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#7FFFD4]/60 bg-white/45 text-[#1E262C]">
            <ShieldCheck size={22} aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#3D4B56]">
              {t("safelinkWelcome.eyebrow", {
                defaultValue: "Private Support Space",
              })}
            </p>
            <h1
              id="safelink-welcome-title"
              className="text-2xl font-bold tracking-tight text-[#1E262C]"
            >
              {t("safelinkWelcome.title", {
                defaultValue: "Welcome to SafeLink",
              })}
            </h1>
          </div>
        </div>

        <p className="mt-5 text-sm leading-7 text-[#3D4B56] sm:text-base sm:leading-7">
          {t("safelinkWelcome.description", {
            defaultValue:
              "SafeLink offers a private space to read trusted awareness resources or access confidential support services at your own pace.",
          })}
        </p>

        <ul className="glass-subcard mt-6 space-y-3 p-4.5 text-xs leading-5 text-[#2D3942] sm:text-sm">
          <li className="flex items-start gap-2.5">
            <BookOpen
              size={16}
              className="mt-0.5 shrink-0 text-[#1E262C]"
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
              className="mt-0.5 shrink-0 text-[#1E262C]"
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
              className="mt-0.5 shrink-0 text-[#1E262C]"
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

        <div className="mt-7 flex flex-col gap-3.5">
          <Link
            to="/awareness"
            className="group flex min-h-12 items-center justify-between gap-3 rounded-2xl border border-white/50 bg-white/35 px-5 py-3.5 text-left transition hover:border-[#5CE1E6]/80 hover:bg-white/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5CE1E6] focus-visible:ring-offset-2"
          >
            <div>
              <span className="block text-sm font-semibold text-[#1E262C]">
                {t("safelinkWelcome.exploreAwareness", {
                  defaultValue: "Explore awareness resources",
                })}
              </span>
              <span className="mt-0.5 block text-xs text-[#495863]">
                {t("safelinkWelcome.exploreAwarenessHint", {
                  defaultValue: "Read helpful guides and safety information",
                })}
              </span>
            </div>
            <ArrowRight
              size={18}
              className="shrink-0 text-[#1E262C] transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </Link>

          <Link
            to={supportDestination}
            className="glass-pill-glow group flex min-h-12 w-full items-center justify-between gap-3 rounded-full px-6 py-3.5 text-left"
          >
            <div>
              <span className="block text-sm font-semibold">
                {t("safelinkWelcome.continueSupport", {
                  defaultValue: "Continue to support services",
                })}
              </span>
              <span className="mt-0.5 block text-xs text-white/80">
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
              className="shrink-0 text-[#7FFFD4] transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </Link>

          <Link
            to="/"
            className="glass-pill-secondary inline-flex min-h-11 items-center justify-center gap-2 px-5 py-3 text-sm"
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
