import { cert, getApps, initializeApp } from "firebase-admin/app";
import { DecodedIdToken, getAuth } from "firebase-admin/auth";

import { env } from "../config/env";

const APP_NAME = "fitness-tracker-auth";

const invalidToken = () =>
  Object.assign(new Error("Your sign-in has expired or is invalid. Please sign in again."), {
    statusCode: 401,
  });

const unavailable = (reason: string) => {
  console.error("Firebase Authentication unavailable:", reason);
  return Object.assign(new Error("Sign-in is currently unavailable. Please try again later."), {
    statusCode: 503,
  });
};

// Firebase accepts PEM surrounded by quotes or spaces, but Node's signer does not.
// Keep only the PEM block when it is present and normalize escaped newlines.
const normalizePrivateKey = (value: string): string => {
  const normalized = value.replace(/\\n/g, "\n").trim();
  const pem = normalized.match(/-----BEGIN (RSA )?PRIVATE KEY-----[\s\S]*?-----END \1PRIVATE KEY-----/);
  return pem ? pem[0] : normalized;
};

// Log only fixed categories. Credential error messages can contain sensitive data.
const credentialFailureCategory = (error: unknown): string => {
  const record = error && typeof error === "object" ? error as Record<string, any> : {};
  const message = [
    typeof error === "string" ? error : "",
    record.message, record.code, record.cause?.message, record.cause?.code,
    record.response?.data?.error, record.response?.data?.error_description,
  ].filter(value => typeof value === "string").join(" ").toLowerCase();
  if (/invalid.grant|invalid.jwt|invalid.signature|account not found|invalid email/.test(message)) return "google_rejected_signed_grant";
  if (/invalid.client|unauthorized.client|unauthorized_client/.test(message)) return "google_rejected_client";
  if (/could not load the default credentials|enoent|no such file/.test(message)) return "credentials_file_unavailable";
  if (/permission.denied|insufficient.permission|access.denied/.test(message)) return "permission_denied";
  if (/self.signed.cert|self signed certificate/.test(message)) return "tls_self_signed_certificate";
  if (/unable.to.get.issuer.cert|unable.to.verify.leaf.signature|unable to verify the first certificate/.test(message)) return "tls_untrusted_certificate_chain";
  if (/cert.has.expired|certificate has expired/.test(message)) return "tls_certificate_expired";
  if (/tls.cert.altname.invalid|hostname.*does not match/.test(message)) return "tls_certificate_hostname_mismatch";
  if (/invalid jwt.*certificate|invalid.certificate|certificate.*invalid/.test(message)) return "google_invalid_certificate";
  if (/certificate|\bssl\b|\btls\b/.test(message)) return "certificate_other";
  if (/enotfound|eai_again|econn|etimedout|network|timed.out|timeout|fetch failed/.test(message)) return "network_error";
  if (/invalid.argument|invalid.value|invalid input|invalid_request/.test(message)) return "invalid_request";
  if (typeof record.response?.status === "number") return `google_http_${record.response.status}`;
  if (typeof record.status === "number") return `http_${record.status}`;
  if (record.name === "GaxiosError" || record.name === "GoogleAuthError") return record.name;
  // The allowlist cannot include credentials, email addresses, URLs or tokens.
  const safeWords = [
    "invalid", "grant", "signature", "signed", "sign", "key", "private", "public",
    "decode", "decoder", "unsupported", "expired", "token", "client", "account",
    "disabled", "permission", "denied", "access", "unauthorized", "unauthenticated",
    "network", "socket", "certificate", "ssl", "tls", "error", "timed", "timeout",
    "jwt", "json", "parse", "pem", "asn1", "bad", "file", "not", "found",
    "google", "authentication", "missing", "issuer", "malformed", "format", "scope",
    "limit", "rate", "quota", "exceeded", "reject", "metadata", "response", "request",
  ];
  const words = new Set(message.match(/[a-z]+/g) ?? []);
  const matches = safeWords.filter(word => words.has(word));
  return matches.length ? `other_${matches.join("_")}` : "unclassified";
};

export const getFirebaseAuth = () => {
  if (!env.FIREBASE_PROJECT_ID) throw unavailable("Missing FIREBASE_PROJECT_ID");

  try {
    if (Boolean(env.FIREBASE_CLIENT_EMAIL) !== Boolean(env.FIREBASE_PRIVATE_KEY)) {
      throw unavailable("FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY must be set together");
    }

    const credential =
      env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY
        ? cert({
            projectId: env.FIREBASE_PROJECT_ID,
            clientEmail: env.FIREBASE_CLIENT_EMAIL,
            privateKey: normalizePrivateKey(env.FIREBASE_PRIVATE_KEY),
          })
        : undefined;
    const app =
      getApps().find((candidate) => candidate.name === APP_NAME) ??
      initializeApp(
        {
          projectId: env.FIREBASE_PROJECT_ID,
          ...(credential ? { credential } : {}),
        },
        APP_NAME
      );

    return getAuth(app);
  } catch {
    throw unavailable("Failed to initialize Firebase Admin");
  }
};

// The Admin SDK's provider-config methods only support OIDC and SAML.
// Never expose the OAuth client configuration to the browser.
const readGoogleProvider = async (): Promise<boolean | null> => {
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST) return null;
  try {
    const { credential, projectId } = getFirebaseAuth().app.options;
    if (!credential || !projectId) return null;
    const token = await credential.getAccessToken().catch((error: unknown) => {
      console.error(
        "Firebase credential failure category:",
        credentialFailureCategory(error),
        env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY ? "service_account" : "default_credentials"
      );
      return null;
    });
    if (!token) return null;
    const response = await fetch(
      `https://identitytoolkit.googleapis.com/admin/v2/projects/${encodeURIComponent(projectId)}/defaultSupportedIdpConfigs/google.com?fields=enabled`,
      {
        headers: { Authorization: `Bearer ${token.access_token}` },
        signal: AbortSignal.timeout(3500),
      }
    );
    if (response.status === 404) {
      const { error } = await response.json() as { error?: { status?: string } };
      return error?.status === "NOT_FOUND" ? false : null;
    }
    if (!response.ok) return null;
    const config = await response.json() as { enabled?: boolean };
    return config.enabled === true;
  } catch {
    // A credentials or network issue must not prevent a real sign-in attempt.
    return null;
  }
};

let googleStatus: { until: number; result: Promise<boolean | null> } | undefined;

export const googleProviderEnabled = () => {
  if (!googleStatus || Date.now() >= googleStatus.until) {
    googleStatus = { until: Date.now() + 5000, result: readGoogleProvider() };
  }
  return googleStatus.result;
};

export const verifyFirebaseIdToken = async (
  idToken: string
): Promise<DecodedIdToken> => {
  const auth = getFirebaseAuth();
  try {
    return await auth.verifyIdToken(idToken, true);
  } catch (error) {
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? error.code
        : undefined;

    if (
      code === "auth/argument-error" ||
      code === "auth/invalid-id-token" ||
      code === "auth/id-token-expired" ||
      code === "auth/id-token-revoked" ||
      code === "auth/user-not-found" ||
      code === "auth/user-disabled"
    ) {
      throw invalidToken();
    }
    if (code === "app/invalid-credential") {
      console.error(
        "Firebase credential failure category:",
        credentialFailureCategory(error),
        env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY ? "service_account" : "default_credentials"
      );
    }
    throw unavailable(typeof code === "string" ? code : "Token verification failed");
  }
};
