import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from "firebase/auth";
import { getFirebaseAuth } from "../config/firebase";
import type { FirebaseSessionResponse, Registration } from "../types/auth.types";
import { api } from "./api";

const actionSettings = () => ({ url: new URL("/login", window.location.origin).href });
const draftKey = (uid: string) => `fitness.signupRole.${uid}`;

export const googleProviderEnabled = async () => {
  try {
    const { enabled } = await api<{ enabled: boolean | null }>("/auth/providers/google", {
      signal: AbortSignal.timeout(4500),
    });
    return enabled;
  } catch {
    return null;
  }
};

export async function signInWithGoogle() {
  const auth = getFirebaseAuth();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const { user } = await signInWithPopup(auth, provider);
  if (!user.email || !user.emailVerified) {
    if (auth.currentUser === user) await signOut(auth);
    throw new Error("Choose a Google account with a verified email address.");
  }
  // AuthProvider loads profiles from the Firebase ID token for both sign-in methods.
}

export async function register(email: string, password: string, details: Registration) {
  const auth = getFirebaseAuth();
  const { user } = await createUserWithEmailAndPassword(auth, email.trim(), password);
  try {
    // The profile is created after verification. A different device can finish setup too.
    localStorage.setItem(draftKey(user.uid), details.role);
    await updateProfile(user, { displayName: details.name });
    await sendEmailVerification(user, actionSettings());
  } catch {
    throw new Error("Your login was created. Sign in to finish setup and request a verification link.");
  } finally {
    if (auth.currentUser === user) await signOut(auth);
  }
}

export async function login(email: string, password: string) {
  const auth = getFirebaseAuth();
  const { user } = await signInWithEmailAndPassword(auth, email.trim(), password);
  if (user.emailVerified) return;
  try {
    await sendEmailVerification(user, actionSettings());
    return "We sent you a verification link. Open it, then sign in again.";
  } finally {
    if (auth.currentUser === user) await signOut(auth);
  }
}

export const resetPassword = (email: string) =>
  sendPasswordResetEmail(getFirebaseAuth(), email.trim(), actionSettings());

export async function loadProfiles(user: User, details?: Registration) {
  const role = localStorage.getItem(draftKey(user.uid));
  const draft = user.displayName && (role === "USER" || role === "TRAINER")
    ? { role, name: user.displayName }
    : undefined;
  const response = await api<FirebaseSessionResponse>("/auth/firebase", {
    method: "POST",
    body: JSON.stringify({ idToken: await user.getIdToken(), ...(details ?? draft) }),
  });
  if ("profiles" in response) localStorage.removeItem(draftKey(user.uid));
  return response;
}
