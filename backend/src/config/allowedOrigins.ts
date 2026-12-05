const DEFAULT_DEV_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
];

export const getAllowedFrontendOrigins = (): string[] => {
  const explicit = (process.env.FRONTEND_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => Boolean(origin) && origin !== "*");

  if (explicit.length > 0) {
    return explicit;
  }

  const configured = `${process.env.CORS_ORIGINS ?? ""},${process.env.FRONTEND_URL ?? ""}`
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => Boolean(origin) && origin !== "*");

  if (process.env.NODE_ENV !== "production") {
    return Array.from(new Set([...configured, ...DEFAULT_DEV_ORIGINS]));
  }

  return configured;
};

export const isAllowedFrontendOrigin = (origin: string): boolean =>
  getAllowedFrontendOrigins().includes(origin);
