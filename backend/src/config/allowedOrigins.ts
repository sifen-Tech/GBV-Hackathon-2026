const DEFAULT_DEV_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
];

function parseOriginList(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter((origin) => Boolean(origin) && origin !== "*");
}

export const getAllowedFrontendOrigins = (): string[] => {
  const configured = Array.from(
    new Set([
      ...parseOriginList(process.env.FRONTEND_ORIGINS),
      ...parseOriginList(process.env.CORS_ORIGINS),
      ...parseOriginList(process.env.FRONTEND_URL),
    ]),
  );

  if (configured.length > 0) {
    return configured;
  }

  return process.env.NODE_ENV !== "production" ? [...DEFAULT_DEV_ORIGINS] : [];
};

export const isAllowedFrontendOrigin = (origin: string): boolean => {
  const normalized = origin.trim().replace(/\/+$/, "");
  return getAllowedFrontendOrigins().includes(normalized);
};
