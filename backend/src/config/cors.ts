import { CorsOptions } from "cors";

const asOrigin = (value: string): string => new URL(value).origin;

const vercelOrigins = [
  process.env.VERCEL_URL,
  process.env.VERCEL_BRANCH_URL,
  process.env.VERCEL_PROJECT_PRODUCTION_URL,
]
  .filter((origin): origin is string => Boolean(origin))
  .map((origin) => asOrigin(`https://${origin}`));

const configuredOrigins = (process.env.CORS_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean)
  .map(asOrigin);

const allowedOrigins = new Set([
  "https://srishanthreddy.xyz",
  "https://www.srishanthreddy.xyz",
  ...(process.env.FRONTEND_URL ? [asOrigin(process.env.FRONTEND_URL)] : []),
  ...configuredOrigins,
  ...vercelOrigins,
]);

export const isAllowedOrigin = (origin: string): boolean => {
  if (allowedOrigins.has(origin)) return true;
  if (process.env.NODE_ENV === "production" || process.env.VERCEL) return false;

  try {
    const parsedOrigin = new URL(origin);
    return (
      parsedOrigin.protocol === "http:" &&
      (parsedOrigin.hostname === "localhost" || parsedOrigin.hostname === "127.0.0.1")
    );
  } catch {
    return false;
  }
};

export const corsConfig: CorsOptions = {
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);

    if (isAllowedOrigin(origin)) return callback(null, true);

    callback(new Error("Not allowed by CORS"));
  },
  credentials: true
};
