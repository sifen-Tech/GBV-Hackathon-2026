export default function CalmGlassBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      style={{
        background:
          "linear-gradient(140deg, #B8C4CC 0%, #C7D3DB 46%, #DCE4E8 100%)",
      }}
    >
      {/* Soft ambient light pools */}
      <div
        className="absolute -left-32 -top-28 h-[34rem] w-[34rem] rounded-full opacity-60 blur-3xl"
        style={{
          background:
            "radial-gradient(circle, rgba(255,255,255,0.55) 0%, rgba(127,255,212,0.14) 48%, transparent 72%)",
        }}
      />
      <div
        className="absolute -bottom-36 -right-24 h-[38rem] w-[38rem] rounded-full opacity-55 blur-3xl"
        style={{
          background:
            "radial-gradient(circle, rgba(92,225,230,0.22) 0%, rgba(255,255,255,0.42) 45%, transparent 75%)",
        }}
      />
      <div
        className="absolute left-1/3 top-1/2 h-[28rem] w-[28rem] -translate-y-1/2 rounded-full opacity-40 blur-3xl"
        style={{
          background:
            "radial-gradient(circle, rgba(255,255,255,0.45) 0%, transparent 70%)",
        }}
      />

      {/* Organic curved glass waves */}
      <svg
        className="absolute inset-0 h-full w-full opacity-80"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
      >
        <defs>
          <linearGradient id="glassWaveA" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="rgba(255, 255, 255, 0.36)" />
            <stop offset="100%" stopColor="rgba(255, 255, 255, 0.06)" />
          </linearGradient>
          <linearGradient id="glassWaveB" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(92, 225, 230, 0.16)" />
            <stop offset="100%" stopColor="rgba(255, 255, 255, 0.08)" />
          </linearGradient>
        </defs>

        <path
          d="M-120,210 C220,90 480,340 840,210 C1140,100 1320,240 1560,150 L1560,0 L-120,0 Z"
          fill="url(#glassWaveA)"
        />
        <path
          d="M-100,760 C240,610 580,820 960,670 C1200,575 1370,660 1560,590 L1560,960 L-100,960 Z"
          fill="url(#glassWaveB)"
        />
        <path
          d="M-80,460 C260,340 520,560 900,430 C1180,335 1340,470 1540,390"
          stroke="rgba(255, 255, 255, 0.32)"
          strokeWidth="1.5"
        />

        {/* Muted botanical leaf & stem accents */}
        <g opacity="0.16" stroke="#3B4F5C" strokeWidth="1.4" fill="rgba(255,255,255,0.28)">
          <path d="M118,860 C128,740 175,650 245,565" fill="none" />
          <path d="M172,695 C120,675 95,632 108,590 C152,602 184,645 172,695 Z" />
          <path d="M196,640 C244,615 280,625 292,664 C252,684 212,674 196,640 Z" />
          <path d="M148,760 C96,742 74,705 88,668 C130,680 158,720 148,760 Z" />
        </g>

        <g opacity="0.14" stroke="#3B4F5C" strokeWidth="1.4" fill="rgba(255,255,255,0.24)">
          <path d="M1325,40 C1310,165 1265,255 1195,345" fill="none" />
          <path d="M1274,205 C1325,222 1352,262 1338,305 C1294,292 1262,250 1274,205 Z" />
          <path d="M1245,260 C1198,284 1164,274 1152,235 C1192,216 1230,226 1245,260 Z" />
          <path d="M1298,135 C1346,154 1368,190 1354,228 C1314,216 1286,176 1298,135 Z" />
        </g>
      </svg>
    </div>
  );
}
