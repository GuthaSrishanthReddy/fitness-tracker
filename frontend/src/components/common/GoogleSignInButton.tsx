import { useEffect, useState } from "react";
import { FirebaseError } from "firebase/app";
import googleLogo from "../../assets/google.svg";
import { googleProviderEnabled, signInWithGoogle } from "../../services/auth.service";
import { getFirebaseErrorMessage } from "../../utils/firebaseError";
import "./GoogleSignInButton.css";

type Props = {
  disabled: boolean;
  pending: boolean;
  onPendingChange: (pending: boolean) => void;
  onError: (message: string) => void;
};

const localDev = import.meta.env.DEV &&
  ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
const project = import.meta.env.VITE_FIREBASE_PROJECT_ID;
const providerSettings = `https://console.firebase.google.com/project/${encodeURIComponent(project)}/authentication/providers`;

export default function GoogleSignInButton({ disabled, pending, onPendingChange, onError }: Props) {
  const [status, setStatus] = useState<"checking" | "ready" | "off">("checking");

  useEffect(() => {
    if (status === "ready") return;
    if (status === "off") {
      const recheck = () => setStatus("checking");
      window.addEventListener("focus", recheck);
      return () => window.removeEventListener("focus", recheck);
    }

    let active = true;
    void googleProviderEnabled().then((enabled) => {
      if (active) setStatus(enabled === false ? "off" : "ready");
    });
    return () => { active = false; };
  }, [status]);

  const handleClick = async () => {
    onError("");
    onPendingChange(true);
    try {
      await signInWithGoogle();
    } catch (error) {
      if (error instanceof FirebaseError && (
        error.code === "auth/operation-not-allowed" ||
        (error.code === "auth/popup-closed-by-user" && await googleProviderEnabled() === false)
      )) {
        setStatus("off");
        return;
      }
      onError(getFirebaseErrorMessage(error));
    } finally {
      onPendingChange(false);
    }
  };

  return (
    <>
      <button type="button" className="google-sign-in" onClick={handleClick}
        disabled={disabled || pending || status !== "ready"} aria-busy={pending || status === "checking"}>
        <img src={googleLogo} width="20" height="20" alt="" />
        {pending ? "Connecting to Google…" : "Continue with Google"}
      </button>
      {status === "off" && (
        <div className="google-sign-in__status" role="status">
          {localDev ? (
            <p>
              Google sign-in is off. In{" "}
              <a href={providerSettings} target="_blank" rel="noopener noreferrer">Firebase Authentication</a>,
              add Google, enable it, choose a support email and save.
            </p>
          ) : (
            <p>Google sign-in is unavailable. You can continue with email.</p>
          )}
          <button type="button" onClick={() => setStatus("checking")}>Check again</button>
        </div>
      )}
      <div className="google-sign-in__separator">or use email</div>
    </>
  );
}
