import { Pool } from "pg";
import { env } from "./env";

let pool: Pool | undefined;

export const logRealtimePostgresError = (source: string, error: Error) => {
  const describe = (candidate: Error) => {
    const code =
      "code" in candidate && typeof candidate.code === "string" ? candidate.code : candidate.name;
    const message = candidate.message
      .replace(/\bpostgres(?:ql)?:\/\/[^\s]+/gi, "[connection string]")
      .replace(/\b(password)\s*[=:]\s*[^&\s,;]+/gi, "$1=[redacted]")
      .replace(/\b(user)\s+["'][^"']+["']/gi, '$1 "[redacted]"')
      .slice(0, 160);
    return `${code}: ${message || "No error message"}`;
  };
  const cause = "cause" in error && error.cause instanceof Error ? error.cause : undefined;
  console.error(`${source}:`, describe(error), cause ? `Cause: ${describe(cause)}` : "");
};

export const useRealtimePostgres = () =>
  !env.REDIS_URL && Boolean(process.env.VERCEL || process.env.REALTIME_DATABASE_URL);

export const getRealtimePostgres = (): Pool => {
  if (!env.REALTIME_DATABASE_URL) {
    throw new Error("A direct or session-pooled PostgreSQL URL is required for realtime.");
  }

  if (!pool) {
    const connection = new URL(env.REALTIME_DATABASE_URL);
    if (connection.port === "6543") {
      throw new Error("Realtime PostgreSQL requires a direct or session-pooled connection.");
    }
    const sslMode = connection.searchParams.get("sslmode");
    const ca = env.REALTIME_DATABASE_CA?.replace(/\\n/g, "\n");
    let ssl: { ca: string; rejectUnauthorized: true } | { rejectUnauthorized: false } | undefined;
    if (ca) {
      connection.searchParams.delete("sslmode");
      connection.searchParams.delete("sslrootcert");
      ssl = { ca, rejectUnauthorized: true };
    } else if (sslMode === "require") {
      // node-postgres treats sslmode=require as certificate-verified TLS; libpq's
      // require mode only guarantees encryption, which is what Supabase URLs use.
      connection.searchParams.delete("sslmode");
      ssl = { rejectUnauthorized: false };
    }
    pool = new Pool({
      connectionString: connection.toString(),
      ...(ssl ? { ssl } : {}),
      max: 4,
      connectionTimeoutMillis: 8000,
      idleTimeoutMillis: 30000,
    });
    pool.on("error", (error) =>
      logRealtimePostgresError("Realtime PostgreSQL connection error", error)
    );
  }
  return pool;
};

export const ensureRealtimePostgresReady = async () => {
  await getRealtimePostgres().query("SELECT 1");
};
