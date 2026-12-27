import { useCallback, useEffect, useRef, useState } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { getFirebaseAuth } from "../config/firebase";
import { activeProfileKey } from "../services/api";
import { loadProfiles } from "../services/auth.service";
import type { AuthUser, Registration } from "../types/auth.types";
import { getFirebaseErrorMessage } from "../utils/firebaseError";
import { AuthContext } from "./authContextState";

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profiles, setProfiles] = useState<AuthUser[]>([]);
  const [registrationEmail, setRegistrationEmail] = useState<string | null>(null);
  const [sessionError, setSessionError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const request = useRef(0);

  const selectProfile = useCallback((profile: AuthUser | null) => {
    if (profile) sessionStorage.setItem(activeProfileKey, profile.id);
    else sessionStorage.removeItem(activeProfileKey);
    setUser(profile);
  }, []);

  const loadSession = useCallback(async (registration?: Registration) => {
    const current = ++request.current;
    const identity = getFirebaseAuth().currentUser;
    setSessionError("");
    setRegistrationEmail(null);
    setProfiles([]);
    setUser(null);
    if (!identity?.emailVerified) {
      selectProfile(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      const result = await loadProfiles(identity, registration);
      if (current !== request.current) return;
      if ("requiresRegistration" in result) {
        selectProfile(null);
        setRegistrationEmail(identity.email);
        return;
      }
      if (!result.profiles.length) throw new Error("This account has no available profiles.");
      setProfiles(result.profiles);
      const savedId = sessionStorage.getItem(activeProfileKey);
      selectProfile(result.profiles.length === 1
        ? result.profiles[0]
        : result.profiles.find((profile) => profile.id === savedId) ?? null);
    } catch (error) {
      if (current !== request.current) return;
      selectProfile(null);
      setSessionError(getFirebaseErrorMessage(error));
    } finally {
      if (current === request.current) setIsLoading(false);
    }
  }, [selectProfile]);

  useEffect(() => {
    localStorage.removeItem("token");
    let unsubscribe: () => void;
    try {
      unsubscribe = onAuthStateChanged(getFirebaseAuth(), () => loadSession());
    } catch (error) {
      console.error("Could not initialize Firebase Authentication.", error);
      setIsLoading(false);
      return;
    }
    return () => {
      request.current++;
      unsubscribe();
    };
  }, [loadSession]);

  const logout = () => signOut(getFirebaseAuth());

  return (
    <AuthContext.Provider value={{
      user, profiles, isLoading, sessionError, registrationEmail, loadSession, selectProfile, logout,
    }}>
      {children}
    </AuthContext.Provider>
  );
};
