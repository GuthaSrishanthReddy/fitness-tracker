import { signOut } from "firebase/auth";
import { getFirebaseAuth } from "../config/firebase";

const configuredBase = import.meta.env.VITE_API_BASE_URL as string | undefined;
const BASE = configuredBase ? configuredBase.replace(/\/$/, "") : "/api";
export const activeProfileKey = "fitness.activeProfile";

export async function api<T>(url: string, options?: RequestInit): Promise<T> {
  const headers = new Headers(options?.headers);
  if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const auth = getFirebaseAuth();
  const identity = auth.currentUser;
  const sessionRequest = url === "/auth/firebase" || url === "/auth/providers/google";

  if (!sessionRequest) {
    const profileId = sessionStorage.getItem(activeProfileKey);
    if (!identity || !profileId) throw new Error("Sign in and choose a profile to continue.");
    headers.set("Authorization", `Bearer ${await identity.getIdToken()}`);
    headers.set("X-Profile-Id", profileId);
  }

  const res = await fetch(BASE + url, { ...options, headers });
  if (!res.ok) {
    if (res.status === 401 && !sessionRequest && identity === auth.currentUser) {
      await signOut(auth);
    }
    const data = await res.json().catch(() => null);
    throw new Error(data?.message || "The request failed. Please try again.");
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}
