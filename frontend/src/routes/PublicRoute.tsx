import { Navigate } from "react-router-dom";
import type { ReactNode } from "react";
import { useAuth } from "../hooks/useAuth";
import PublicLayout from "../layouts/PublicLayout";
import ProfilePicker from "../pages/public/ProfilePicker";
import Signup from "../pages/public/Signup";

const PublicRoute = ({ children }: { children: ReactNode }) => {
  const {
    user, profiles, isLoading, selectProfile, logout, sessionError, registrationEmail, loadSession,
  } = useAuth();

  if (isLoading) return <p className="login__intro" role="status">Loading your account…</p>;
  if (user) {
    return <Navigate to={user.role === "USER" ? "/user/plan" : "/trainer/dashboard"} replace />;
  }

  if (sessionError) {
    return (
      <PublicLayout>
        <section className="login">
          <p className="login__error" role="alert">{sessionError}</p>
          <div className="login__form">
            <button onClick={() => loadSession()}>Try again</button>
            <button className="login__reset" onClick={logout}>Sign out</button>
          </div>
        </section>
      </PublicLayout>
    );
  }

  if (registrationEmail) return <PublicLayout><Signup /></PublicLayout>;
  if (profiles.length > 1) {
    return (
      <PublicLayout>
        <ProfilePicker profiles={profiles} onSelect={selectProfile} onLogout={logout} />
      </PublicLayout>
    );
  }
  return <>{children}</>;
};

export default PublicRoute;
