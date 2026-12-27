export type UserRole = "USER" | "TRAINER";

export interface Registration {
  name: string;
  role: UserRole;
}

export interface AuthUser extends Registration {
  id: string;
  email: string;
}

export type FirebaseSessionResponse =
  | { profiles: AuthUser[] }
  | { requiresRegistration: true };
