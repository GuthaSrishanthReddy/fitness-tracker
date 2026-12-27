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

// Log only fixed categories. Credential error messages can contain sensitive data.
const credentialFailureCategory = (error: unknown): string => {
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  if (message.includes("invalid_grant") || message.includes("invalid jwt")) return "google_rejected_signed_grant";
  if (message.includes("invalid_client") || message.includes("unauthorized_client")) return "google_rejected_client";
  if (message.includes("could not load the default credentials") || message.includes("enoent")) return "credentials_file_unavailable";
  if (message.includes("permission_denied") || message.includes("insufficient permission")) return "permission_denied";
  if (message.includes("self signed certificate") || message.includes("certificate_verify_failed")) return "tls_certificate_error";
  if (message.includes("enotfound") || message.includes("econnrefused") || message.includes("timeout")) return "network_error";
  return "unclassified";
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
            privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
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
