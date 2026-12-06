


import { useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import QuickExit from "../components/QuickExit";

/*
  Palette (Calm Slate-Blue & Mist-Grey Glassmorphism)
  #B8C4CC -> #DCE4E8  slate-mist canvas
  rgba(255,255,255,0.22)  frosted glass surfaces
  #7FFFD4 / #5CE1E6       glowing mint/cyan accents
  #1E262C                 charcoal ink & dark pill buttons
*/

interface LandingPageProps {
  onNeedHelp: () => void;
  // onHelping: () => void;
  hasSavedSession: boolean;
  onContinueSession: () => void;
}

const navLinks = [
  { id: "home", key: "landing.home" },
  { id: "about", key: "landing.about" },
  { id: "faq", key: "landing.faq" },
  { id: "footer", key: "landing.contact" },
];

const faqs = [
  { question: "landing.faqWhat", answer: "landing.faqWhatAnswer" },
  { question: "landing.faqWho", answer: "landing.faqWhoAnswer" },
  { question: "landing.faqPrivacy", answer: "landing.faqPrivacyAnswer" },
  { question: "landing.faqAnonymous", answer: "landing.faqAnonymousAnswer" },
  { question: "landing.faqSupport", answer: "landing.faqSupportAnswer" },
];

/* ---------- LOGO ----------
   Leaf + face profile + cupped hands, drawn as SVG.
   To use your exact logo file instead, replace the <svg> with:
   <img src="/safelink-logo.png" alt="SafeLink" className={className} />
*/
function LogoMark({ className = "h-10 w-10" }: { className?: string }) {
  const { t } = useTranslation();

  return (
    <img
      src="/safelink-logo.png"
      alt={t("common.logoAlt")}
      className={`${className} object-contain`}
      draggable={false}
    />
  );
}

/* ---------- SMALL ICONS ---------- */
type IconName = "lock" | "mic" | "pin" | "shield" | "heart" | "users";

function Icon({ name, className = "h-5 w-5" }: { name: IconName; className?: string }) {
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className,
    "aria-hidden": true,
  };

  switch (name) {
    case "lock":
      return (
        <svg {...common}>
          <rect x="5" y="11" width="14" height="9" rx="2" />
          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </svg>
      );
    case "mic":
      return (
        <svg {...common}>
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
        </svg>
      );
    case "pin":
      return (
        <svg {...common}>
          <path d="M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11Z" />
          <circle cx="12" cy="10" r="2.5" />
        </svg>
      );
    case "shield":
      return (
        <svg {...common}>
          <path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6l-7-3Z" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      );
    case "heart":
      return (
        <svg {...common}>
          <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" />
        </svg>
      );
    case "users":
      return (
        <svg {...common}>
          <circle cx="9" cy="8" r="3" />
          <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" />
          <circle cx="17" cy="9" r="2.3" />
          <path d="M16.5 14.2c2.6.2 4.5 2.3 4.5 5" />
        </svg>
      );
  }
}

function LandingPage({
  onNeedHelp,
  // onHelping,
  hasSavedSession,
  onContinueSession,
}: LandingPageProps) {
  const { language, setLanguage } = useLanguage();
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activePolicyModal, setActivePolicyModal] = useState<
    "privacy" | "terms" | "safety" | "accessibility" | null
  >(null);

  const handleLogin = () => navigate("/login");

  const scrollToSection = (id: string) => {
    setMenuOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <main className="min-h-screen bg-transparent text-[#1E262C]">
      {/* NAVBAR: clean single-row glass bar */}
      <header className="fixed left-0 right-0 top-0 z-50">
        <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 lg:px-8">
          <nav className="glass-nav px-4 py-2.5 sm:px-6">
            <div className="flex items-center justify-between gap-3">
              {/* Left: Logo */}
              <button
                type="button"
                onClick={() => scrollToSection("home")}
                className="flex items-center gap-3 rounded-full pr-2"
              >
                <LogoMark className="h-9 w-9" />
                <div className="text-left">
                  <p className="text-lg font-extrabold leading-none tracking-tight text-[#1E262C]">
                    SafeLink
                  </p>
                  <p className="mt-0.5 text-[9px] font-semibold tracking-[0.22em] text-[#495863]">
                    ETHIOPIA
                  </p>
                </div>
              </button>

              {/* Center: Minimal centered navigation links */}
              <div className="hidden items-center gap-2 lg:flex">
                {navLinks.map((link) => (
                  <button
                    key={link.id}
                    type="button"
                    onClick={() => scrollToSection(link.id)}
                    className="rounded-full px-4 py-2 text-sm font-medium text-[#2D3942] transition hover:bg-white/40 hover:text-[#1E262C]"
                  >
                    {t(link.key)}
                  </button>
                ))}
              </div>

              {/* Right: Language switcher, Urgent Help, Login, Quick Exit (#1E262C) */}
              <div className="hidden items-center gap-2.5 md:flex">
                <select
                  value={language}
                  onChange={(e) =>
                    setLanguage(e.target.value as "en" | "am" | "om" | "ti")
                  }
                  aria-label={t("language.select")}
                  className="rounded-full border border-white/50 bg-white/35 px-3.5 py-2 text-xs font-semibold text-[#1E262C] outline-none transition hover:bg-white/55"
                >
                  <option value="en">{t("language.en")}</option>
                  <option value="am">{t("language.am")}</option>
                  <option value="om">{t("language.om")}</option>
                  <option value="ti">{t("language.ti")}</option>
                </select>

                <button
                  type="button"
                  onClick={() =>
                    navigate("/report/urgent", { state: { from: "/support" } })
                  }
                  className="rounded-full border border-red-300/70 bg-red-50/75 px-4 py-2 text-xs font-semibold text-red-900 backdrop-blur-sm transition hover:bg-red-100/90"
                >
                  {t("report.dashboard.urgentButton")}
                </button>

                <button
                  type="button"
                  onClick={handleLogin}
                  className="glass-pill-secondary min-h-[40px] px-4 py-2 text-xs font-semibold"
                >
                  {t("landing.login")}
                </button>

                <QuickExit inline />
              </div>

              <div className="flex items-center gap-2 md:hidden">
                <QuickExit inline className="px-3.5 py-2 text-xs" />
                <button
                  type="button"
                  onClick={() => setMenuOpen(!menuOpen)}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/30 text-[#1E262C]"
                  aria-label={t("landing.toggleMenu")}
                >
                  <div className="space-y-1.5">
                    <span className="block h-0.5 w-5 bg-[#1E262C]" />
                    <span className="block h-0.5 w-5 bg-[#1E262C]" />
                    <span className="block h-0.5 w-5 bg-[#1E262C]" />
                  </div>
                </button>
              </div>
            </div>

            {menuOpen && (
              <div className="mt-3 border-t border-white/35 pt-4 pb-2 md:hidden">
                <div className="flex flex-col gap-2">
                  {navLinks.map((link) => (
                    <button
                      key={link.id}
                      type="button"
                      onClick={() => scrollToSection(link.id)}
                      className="rounded-2xl px-4 py-3 text-left text-sm font-medium text-[#1E262C] hover:bg-white/40"
                    >
                      {t(link.key)}
                    </button>
                  ))}

                  <select
                    value={language}
                    onChange={(e) =>
                      setLanguage(e.target.value as "en" | "am" | "om" | "ti")
                    }
                    aria-label={t("language.select")}
                    className="glass-input px-4 py-3 text-sm font-medium"
                  >
                    <option value="en">{t("language.en")}</option>
                    <option value="am">{t("language.am")}</option>
                    <option value="om">{t("language.om")}</option>
                    <option value="ti">{t("language.ti")}</option>
                  </select>

                  <button
                    type="button"
                    onClick={() =>
                      navigate("/report/urgent", { state: { from: "/support" } })
                    }
                    className="mt-1 rounded-full border border-red-300/70 bg-red-50/80 px-4 py-3 text-sm font-semibold text-red-900"
                  >
                    {t("report.dashboard.urgentButton")}
                  </button>

                  <button
                    type="button"
                    onClick={handleLogin}
                    className="glass-pill-glow mt-1 w-full px-4 py-3 text-sm"
                  >
                    {t("landing.login")}
                  </button>
                </div>
              </div>
            )}
          </nav>
        </div>
      </header>

      {/* HERO */}
      <section
        id="home"
        className="relative min-h-screen scroll-mt-24 overflow-hidden bg-transparent"
      >
        {/* hero photo blended softly on the right */}
        <div
          className="pointer-events-none absolute inset-y-0 right-0 w-full bg-cover bg-center opacity-35 mix-blend-luminosity md:w-3/5"
          style={{ backgroundImage: "url('/hero.png')" }}
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#B8C4CC]/85 via-[#CAD5DD]/70 to-transparent" />

        <div className="relative z-10 mx-auto flex min-h-screen max-w-7xl items-center px-5 pb-28 pt-32 sm:px-6 lg:px-8">
          <div className="glass-card max-w-2xl p-8 sm:p-11">
            <h1 className="text-4xl font-bold leading-[1.12] tracking-tight text-[#1E262C] sm:text-5xl lg:text-6xl">
              {t("landing.heroTitle")}
              <span className="mt-1 block text-white drop-shadow-[0_2px_10px_rgba(30,38,44,0.22)]">
                {t("landing.heroSubtitle")}
              </span>
            </h1>

            <div className="mt-6 h-1 w-20 rounded-full bg-gradient-to-r from-[#7FFFD4] to-[#5CE1E6]" />

            <p className="mt-6 max-w-xl text-lg leading-relaxed text-[#1E262C]/90">
              {t("landing.heroDescription")}
            </p>

            <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#3D4B56] sm:text-base">
              {t("landing.gbvNote")}
            </p>

            {/* Primary glowing action */}
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={onNeedHelp}
                className="glass-pill-glow group gap-3 px-7 py-3.5 text-sm sm:text-base"
              >
                <span>{t("iNeedHelp")}</span>
                <span className="text-[#7FFFD4] transition-transform duration-200 group-hover:translate-x-1">
                  →
                </span>
              </button>

              {hasSavedSession && (
                <button
                  type="button"
                  onClick={onContinueSession}
                  className="glass-pill-secondary gap-2.5 px-6 py-3.5 text-sm"
                >
                  <Icon name="lock" className="h-4 w-4" />
                  <span>{t("continueExistingSession")}</span>
                  <span>→</span>
                </button>
              )}
            </div>

            <div className="mt-6 flex items-center gap-2 text-sm text-[#3D4B56]">
              <Icon name="lock" className="h-4 w-4 text-[#1E262C]" />
              <span>{t("landing.privacyPromise")}</span>
            </div>
          </div>
        </div>
      </section>

      {/* ABOUT */}
      <section
        id="about"
        className="scroll-mt-24 bg-transparent px-5 py-16 sm:px-6 lg:px-8 lg:py-24"
      >
        <div className="glass-card mx-auto max-w-6xl p-8 sm:p-12 lg:p-14">
          <div className="grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
            {/* Left: About */}
            <div>
              <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#3D4B56]">
                {t("landing.aboutTitle")}
              </span>

              <h2 className="mt-4 max-w-xl text-3xl font-semibold leading-tight text-[#1E262C] sm:text-4xl lg:text-5xl">
                {t("landing.aboutHeadline")}
              </h2>

              <p className="mt-6 max-w-xl text-base leading-7 text-[#2D3942] sm:text-lg">
                {t("landing.aboutDescription")}
              </p>

              <p className="mt-4 max-w-xl text-base leading-7 text-[#495863]">
                {t("landing.aboutReassurance")}
              </p>

              <button
                type="button"
                onClick={onNeedHelp}
                className="glass-pill-glow group mt-7 gap-3 px-7 py-3.5 text-sm"
              >
                <span>{t("landing.findSupport")}</span>
                <span className="text-[#7FFFD4] transition-transform duration-200 group-hover:translate-x-1">
                  →
                </span>
              </button>
            </div>

            {/* Right: Simple statement */}
            <div className="border-l-2 border-[#5CE1E6] pl-7 lg:pl-10">
              <p className="text-2xl font-medium leading-relaxed text-[#1E262C] sm:text-3xl">
                “{t("landing.quote")}”
              </p>

              <div className="mt-8 space-y-5">
                <div className="glass-subcard p-4">
                  <h3 className="text-base font-semibold text-[#1E262C]">
                    {t("landing.privacyMatters")}
                  </h3>
                  <p className="mt-1 text-sm leading-6 text-[#3D4B56]">
                    {t("landing.privacyDescription")}
                  </p>
                </div>

                <div className="glass-subcard p-4">
                  <h3 className="text-base font-semibold text-[#1E262C]">
                    {t("landing.supportEveryone")}
                  </h3>
                  <p className="mt-1 text-sm leading-6 text-[#3D4B56]">
                    {t("landing.supportEveryoneDescription")}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="bg-transparent px-5 py-16 sm:px-6 lg:px-8 lg:py-20">
        <div className="glass-card mx-auto max-w-6xl p-8 sm:p-12">
          <div className="max-w-2xl">
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#3D4B56]">
              {t("landing.howItWorks")}
            </span>

            <h2 className="mt-4 text-3xl font-semibold text-[#1E262C] sm:text-4xl">
              {t("landing.supportTitle")}
            </h2>

            <p className="mt-4 text-base leading-7 text-[#3D4B56]">
              {t("landing.supportDescription")}
            </p>
          </div>

          <div className="mt-12 grid gap-6 lg:grid-cols-3">
            {[
              {
                num: "01",
                title: t("landing.stepOneTitle"),
                desc: t("landing.stepOneDescription"),
              },
              {
                num: "02",
                title: t("landing.stepTwoTitle"),
                desc: t("landing.stepTwoDescription"),
              },
              {
                num: "03",
                title: t("landing.stepThreeTitle"),
                desc: t("landing.stepThreeDescription"),
              },
            ].map((step) => (
              <div key={step.num} className="glass-subcard flex items-start gap-4 p-6">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#7FFFD4] bg-[#1E262C] text-sm font-semibold text-[#7FFFD4] shadow-[0_0_12px_rgba(92,225,230,0.3)]">
                  {step.num}
                </span>
                <div>
                  <h3 className="text-lg font-semibold text-[#1E262C]">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-[#3D4B56]">
                    {step.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section
        id="faq"
        className="scroll-mt-24 bg-transparent px-5 py-16 sm:px-6 lg:px-8 lg:py-24"
      >
        <div className="mx-auto max-w-6xl">
          <div className="mx-auto max-w-2xl text-center">
            <span className="inline-flex rounded-full border border-white/50 bg-white/30 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.18em] text-[#1E262C] backdrop-blur-md">
              FAQ
            </span>

            <h2 className="mt-5 text-3xl font-semibold tracking-tight text-[#1E262C] sm:text-4xl lg:text-5xl">
              {t("landing.questionsTitle")}
            </h2>

            <p className="mx-auto mt-5 max-w-xl text-base leading-7 text-[#3D4B56]">
              {t("landing.questionsDescription")}
            </p>
          </div>

          <div className="mx-auto mt-12 grid max-w-4xl gap-4">
            {faqs.map((faq, index) => {
              const isOpen = openFaq === index;

              return (
                <div
                  key={faq.question}
                  className={`overflow-hidden rounded-[24px] border backdrop-blur-[18px] transition-all duration-300 ${
                    isOpen
                      ? "border-[#5CE1E6]/80 bg-white/38 shadow-[0_14px_34px_rgba(24,38,48,0.1)]"
                      : "border-white/40 bg-white/22 hover:border-white/65 hover:bg-white/30"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : index)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center justify-between gap-6 px-6 py-5 text-left sm:px-7 sm:py-6"
                  >
                    <div className="flex items-start gap-4">
                      <span
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-colors ${
                          isOpen
                            ? "bg-[#1E262C] text-[#7FFFD4]"
                            : "border border-white/50 bg-white/40 text-[#1E262C]"
                        }`}
                      >
                        {String(index + 1).padStart(2, "0")}
                      </span>

                      <span className="pt-1 text-base font-semibold text-[#1E262C] sm:text-lg">
                        {t(faq.question)}
                      </span>
                    </div>

                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-lg transition-all duration-300 ${
                        isOpen
                          ? "rotate-45 border-[#7FFFD4] bg-[#1E262C] text-white"
                          : "border-white/55 bg-white/35 text-[#1E262C]"
                      }`}
                      aria-hidden="true"
                    >
                      +
                    </span>
                  </button>

                  <div
                    className={`grid transition-[grid-template-rows] duration-300 ${
                      isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div className="px-6 pb-6 pl-[4.5rem] pr-8 sm:px-7 sm:pb-7 sm:pl-[4.75rem]">
                        <p className="max-w-3xl text-sm leading-7 text-[#2D3942] sm:text-base">
                          {t(faq.answer)}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* FINAL CTA */}
      <section className="px-5 py-16 sm:px-6 lg:px-8 lg:py-24">
        <div className="mx-auto max-w-6xl">
          <div className="glass-card-elevated relative overflow-hidden px-8 py-12 sm:px-12 sm:py-16 lg:px-16 lg:py-20">
            <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-[#5CE1E6]/20 blur-2xl" />
            <div className="pointer-events-none absolute -bottom-24 right-24 h-48 w-48 rounded-full bg-[#7FFFD4]/20 blur-2xl" />

            <div className="relative grid items-center gap-10 lg:grid-cols-[1fr_auto]">
              <div className="max-w-2xl">
                <span className="text-xs font-bold uppercase tracking-[0.18em] text-[#3D4B56]">
                  {t("landing.hereForYou")}
                </span>

                <h2 className="mt-4 max-w-xl text-3xl font-semibold leading-tight tracking-tight text-[#1E262C] sm:text-4xl lg:text-[2.75rem]">
                  {t("landing.ctaTitle")}
                </h2>

                <p className="mt-5 max-w-xl text-base leading-7 text-[#2D3942] sm:text-lg">
                  {t("landing.ctaDescription")}
                </p>
              </div>

              <div className="relative lg:pr-2">
                <button
                  type="button"
                  onClick={onNeedHelp}
                  className="glass-pill-glow group gap-3 px-7 py-4 text-sm"
                >
                  {t("landing.getSupport")}
                  <span className="text-lg leading-none text-[#7FFFD4] transition-transform duration-200 group-hover:translate-x-1">
                    →
                  </span>
                </button>

                <p className="mt-3 text-center text-xs text-[#495863] lg:text-left">
                  {t("landing.readyNote")}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer
        id="footer"
        className="scroll-mt-24 border-t border-white/25 bg-[#1E262C] text-white"
      >
        <div className="mx-auto max-w-7xl px-6 py-10 lg:px-8">
          <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <button
                type="button"
                onClick={() => scrollToSection("home")}
                className="group flex items-center gap-3"
              >
                <div className="flex h-11 w-11 items-center justify-center">
                  <LogoMark className="h-10 w-10" />
                </div>
                <div className="text-left">
                  <h3 className="text-xl font-bold tracking-tight text-white">
                    SafeLink
                  </h3>
                  <p className="mt-0.5 text-[9px] font-semibold tracking-[0.25em] text-[#7FFFD4]">
                    ETHIOPIA
                  </p>
                </div>
              </button>
            </div>

            <div className="lg:col-span-3">
              <h4 className="text-sm font-semibold uppercase tracking-wide text-[#7FFFD4]">
                {t("landing.contact")}
              </h4>
              <div className="mt-4 space-y-3">
                <a
                  href="mailto:support@safelink.org"
                  className="block text-sm text-white/75 transition hover:text-[#7FFFD4]"
                >
                  support@safelink.org
                </a>
                <p className="text-sm text-white/75">+251912345678</p>
              </div>
            </div>

            <div className="lg:col-span-4">
              <h4 className="text-sm font-semibold uppercase tracking-wide text-[#7FFFD4]">
                {t("landing.safetyLegal")}
              </h4>
              <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3">
                <button
                  type="button"
                  onClick={() => setActivePolicyModal("privacy")}
                  className="text-left text-sm text-white/70 transition hover:text-[#7FFFD4]"
                >
                  {t("landing.privacyPolicy")}
                </button>
                <button
                  type="button"
                  onClick={() => setActivePolicyModal("terms")}
                  className="text-left text-sm text-white/70 transition hover:text-[#7FFFD4]"
                >
                  {t("landing.terms")}
                </button>
                <button
                  type="button"
                  onClick={() => setActivePolicyModal("safety")}
                  className="text-left text-sm text-white/70 transition hover:text-[#7FFFD4]"
                >
                  {t("landing.safetySecurity")}
                </button>
                <button
                  type="button"
                  onClick={() => setActivePolicyModal("accessibility")}
                  className="text-left text-sm text-white/70 transition hover:text-[#7FFFD4]"
                >
                  {t("landing.accessibility")}
                </button>
              </div>
            </div>
          </div>

          {activePolicyModal && (
            <div
              role="dialog"
              aria-modal="true"
              className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E262C]/55 p-4 backdrop-blur-md"
              onClick={() => setActivePolicyModal(null)}
            >
              <div
                className="glass-card-elevated w-full max-w-lg bg-white/75 p-6 text-[#1E262C]"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between border-b border-white/50 pb-3">
                  <h3 className="text-lg font-bold text-[#1E262C]">
                    {activePolicyModal === "privacy"
                      ? t("landing.privacyPolicy")
                      : activePolicyModal === "terms"
                        ? t("landing.terms")
                        : activePolicyModal === "safety"
                          ? t("landing.safetySecurity")
                          : t("landing.accessibility")}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActivePolicyModal(null)}
                    className="rounded-full px-2.5 py-1 text-sm font-semibold text-[#1E262C] hover:bg-white/60"
                  >
                    ✕
                  </button>
                </div>
                <p className="mt-4 text-sm leading-7 text-[#2D3942]">
                  {activePolicyModal === "privacy"
                    ? t("landing.privacyModalBody", {
                        defaultValue:
                          "SafeLink supports anonymous participation without collecting personal names or contact details. Confidential accounts encrypt sensitive contact records and allow external contact only with explicit permission.",
                      })
                    : activePolicyModal === "terms"
                      ? t("landing.termsModalBody", {
                          defaultValue:
                            "SafeLink provides survivor-centered information, AI-assisted guidance from verified resources, and referral pathways. It does not replace emergency services during active danger.",
                        })
                      : activePolicyModal === "safety"
                        ? t("landing.safetyModalBody", {
                            defaultValue:
                              "Use Quick Exit at any time to leave immediately. You may also mute notifications or mark external contact unsafe inside your profile settings.",
                          })
                        : t("landing.accessibilityModalBody", {
                            defaultValue:
                              "SafeLink supports English, Amharic, Afaan Oromo, and Tigrigna, high-contrast readable typography, keyboard navigation, and optional voice notes.",
                          })}
                </p>
                <div className="mt-6 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setActivePolicyModal(null)}
                    className="glass-pill-glow min-h-[40px] px-5 py-2 text-xs"
                  >
                    {t("common.close", { defaultValue: "Close" })}
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="my-7 h-px bg-white/10" />

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-white/60">
              {t("landing.copyright", { year: new Date().getFullYear() })}
            </p>
            <p className="text-xs text-white/40">{t("landing.footerNote")}</p>
          </div>
        </div>
      </footer>
    </main>
  );
}

export default LandingPage;
