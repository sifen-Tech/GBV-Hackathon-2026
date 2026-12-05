export const getAllowedFrontendOrigins = (): string[] =>
  (process.env.FRONTEND_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => Boolean(origin) && origin !== "*");

export const isAllowedFrontendOrigin = (origin: string): boolean =>
  getAllowedFrontendOrigins().includes(origin);
