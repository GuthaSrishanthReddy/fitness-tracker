import { createContext, useContext } from "react";
import type { AuthUser, Registration } from "../types/auth.types";

export interface AuthCtx {
  user: AuthUser | null;
  profiles: AuthUser[];
  isLoading: boolean;
  sessionError: string;
  registrationEmail: string | null;
  loadSession: (registration?: Registration) => Promise<void>;
  selectProfile: (profile: AuthUser | null) => void;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthCtx | undefined>(undefined);

export const useAuth = (): AuthCtx => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
};
