import { FirebaseError } from "firebase/app";

const messages: Record<string, string> = {
  "auth/configuration-not-found": "Sign-in is unavailable. Please contact support.",
  "auth/email-already-in-use": "This email already has an account. Log in or choose Set or reset password.",
  "auth/unauthorized-continue-uri": "Email links are unavailable on this domain. Contact support.",
  "auth/operation-not-allowed": "This sign-in method is currently unavailable.",
  "auth/unauthorized-domain": "Google sign-in isn't available on this domain.",
  "auth/popup-blocked": "Allow pop-ups for this site and try Google sign-in again.",
  "auth/popup-closed-by-user": "The Google window closed before sign-in finished. Please try again.",
  "auth/cancelled-popup-request": "Another sign-in window opened. Continue there.",
  "auth/account-exists-with-different-credential":
    "This email uses a different sign-in method. Log in with your existing method or reset your password.",
  "auth/operation-not-supported-in-this-environment":
    "Open this page in a browser that supports Google sign-in.",
  "auth/password-does-not-meet-requirements": "Choose a stronger password.",
  "auth/invalid-credential": "The email or password is incorrect.",
  "auth/invalid-email": "Enter a valid email address.",
  "auth/network-request-failed": "Could not reach Firebase. Check your connection and try again.",
  "auth/too-many-requests": "Too many attempts. Wait a little and try again.",
  "auth/user-disabled": "This Firebase account has been disabled.",
  "auth/user-not-found": "No Firebase account uses this email. Sign up first.",
  "auth/weak-password": "Choose a stronger password with at least 6 characters.",
  "auth/wrong-password": "The email or password is incorrect.",
};

export const getFirebaseErrorMessage = (error: unknown) => {
  if (error instanceof FirebaseError) {
    return messages[error.code] ?? "Sign-in failed. Please try again.";
  }

  if (error instanceof TypeError) return "Could not reach the server. Please try again.";
  return error instanceof Error ? error.message : "Authentication failed.";
};
