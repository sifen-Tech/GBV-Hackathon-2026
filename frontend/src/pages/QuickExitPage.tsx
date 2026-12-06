import { useTranslation } from "react-i18next";

function QuickExitPage() {
  const { t } = useTranslation();

  return (
    <main className="min-h-screen bg-transparent text-[#1E262C]">
      {/* Header */}
      <header className="border-b border-white/40 bg-white/25 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-6 py-6 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-3">
              <span className="h-2.5 w-2.5 rounded-full bg-[#5CE1E6]" />

              <h1 className="text-xl font-semibold tracking-tight text-[#1E262C]">
                {t("quickExit.communityUpdates")}
              </h1>
            </div>

            <p className="text-xs text-[#455A64] mt-2 ml-5.5">
              {t("quickExit.news")} <span className="mx-2">•</span>{" "}
              {t("quickExit.community")} <span className="mx-2">•</span>{" "}
              {t("quickExit.dailyInformation")}
            </p>
          </div>

          <div className="hidden sm:flex items-center gap-3 text-sm text-[#455A64]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#5CE1E6]" />
            <span>{t("quickExit.today")}</span>
          </div>
        </div>
      </header>

      {/* Main */}
      <section className="max-w-6xl mx-auto px-6 py-14 md:py-20">
        {/* Intro */}
        <div className="max-w-3xl">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#455A64]">
            {t("quickExit.dailyUpdates")}
          </p>

          <h2 className="text-3xl md:text-5xl font-semibold tracking-tight text-[#1E262C] mt-4 leading-tight">
            {t("quickExit.whatsHappening")}
          </h2>

          <p className="text-[#455A64] mt-5 text-base md:text-lg leading-7 max-w-2xl">
            {t("quickExit.intro")}
          </p>
        </div>

        {/* Updates */}
        <div className="glass-card mt-14 px-6 divide-y divide-white/35">
          {/* Weather */}
          <div className="group grid md:grid-cols-[90px_1fr_auto] gap-6 md:gap-10 py-8">
            <div className="text-4xl">☀️</div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#455A64]">
                {t("quickExit.weather")}
              </p>

              <h3 className="text-xl font-semibold text-[#1E262C] mt-2">
                {t("quickExit.todaysWeather")}
              </h3>

              <p className="text-sm text-[#455A64] mt-2 leading-6 max-w-2xl">
                {t("quickExit.weatherDescription")}
              </p>
            </div>

            <div className="hidden md:flex items-center">
              <span className="text-sm font-medium text-[#1E262C] group-hover:translate-x-1 transition-transform">
                {t("quickExit.view")}
              </span>
            </div>
          </div>

          {/* Community */}
          <div className="group grid md:grid-cols-[90px_1fr_auto] gap-6 md:gap-10 py-8">
            <div className="text-4xl">📰</div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#455A64]">
                {t("quickExit.community")}
              </p>

              <h3 className="text-xl font-semibold text-[#1E262C] mt-2">
                {t("quickExit.localUpdates")}
              </h3>

              <p className="text-sm text-[#455A64] mt-2 leading-6 max-w-2xl">
                {t("quickExit.communityDescription")}
              </p>
            </div>

            <div className="hidden md:flex items-center">
              <span className="text-sm font-medium text-[#1E262C] group-hover:translate-x-1 transition-transform">
                {t("quickExit.view")}
              </span>
            </div>
          </div>

          {/* Events */}
          <div className="group grid md:grid-cols-[90px_1fr_auto] gap-6 md:gap-10 py-8">
            <div className="text-4xl">📅</div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#455A64]">
                {t("quickExit.events")}
              </p>

              <h3 className="text-xl font-semibold text-[#1E262C] mt-2">
                {t("quickExit.upcoming")}
              </h3>

              <p className="text-sm text-[#455A64] mt-2 leading-6 max-w-2xl">
                {t("quickExit.eventsDescription")}
              </p>
            </div>

            <div className="hidden md:flex items-center">
              <span className="text-sm font-medium text-[#1E262C] group-hover:translate-x-1 transition-transform">
                {t("quickExit.view")}
              </span>
            </div>
          </div>
        </div>

        {/* Information note */}
        <div className="mt-12 flex flex-col md:flex-row md:items-center md:justify-between gap-5 border-t border-white/35 pt-6">
          <p className="text-xs text-[#455A64]">
            {t("quickExit.informationNote")}
          </p>

          <div className="inline-flex items-center gap-2 text-xs text-[#1E262C]">
            <span className="w-7 h-px bg-[#1E262C]" />
            <span>{t("quickExit.brand")}</span>
          </div>
        </div>

        {/* Small accent section */}
        <div className="glass-subcard mt-14 px-6 py-5 md:px-8 md:py-6 border-l-4 border-[#5CE1E6]">
          <p className="text-sm text-[#1E262C] leading-6 max-w-3xl">
            {t("quickExit.reminder")}
          </p>
        </div>
      </section>
    </main>
  );
}

export default QuickExitPage;