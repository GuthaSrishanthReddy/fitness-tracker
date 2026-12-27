import { Navigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import type { ReactNode } from "react";

type Role = "USER" | "TRAINER";

interface ProtectedRouteProps {
  children: ReactNode;
  role?: Role;
}

const ProtectedRoute = ({ children, role }: ProtectedRouteProps) => {
  const { user, isLoading } = useAuth();

  // ⏳ While checking auth, show NOTHING BUT BLOCK ROUTING
  if (isLoading) {
    return <p className="login__intro" role="status">Loading your account…</p>;
  }

  // 🔐 Not logged in
  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // 🚫 Role mismatch
  // 🚫 Role mismatch → redirect to correct dashboard
  if (role && user.role !== role) {
    return user.role === "USER" ? (
      <Navigate to="/user/plan" replace />
    ) : (
      <Navigate to="/trainer/dashboard" replace />
    );
  }


  // ✅ Allowed
  return <>{children}</>;
};

export default ProtectedRoute;
