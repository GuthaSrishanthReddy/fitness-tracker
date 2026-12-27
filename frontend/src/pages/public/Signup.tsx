import { useState } from "react";
import { Link } from "react-router-dom";
import GoogleSignInButton from "../../components/common/GoogleSignInButton";
import { getFirebaseAuth } from "../../config/firebase";
import { useAuth } from "../../hooks/useAuth";
import { register } from "../../services/auth.service";
import type { UserRole } from "../../types/auth.types";
import { getFirebaseErrorMessage } from "../../utils/firebaseError";
import "./Signup.css";

const Signup = () => {
  const { registrationEmail, loadSession, logout } = useAuth();
  const [name, setName] = useState(() =>
    registrationEmail ? getFirebaseAuth().currentUser?.displayName?.slice(0, 100) ?? "" : ""
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("USER");
  const [loading, setLoading] = useState(false);
  const [googlePending, setGooglePending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (googlePending || loading) return;
    if (name.trim().length < 2) {
      setError("Enter a name with at least two characters.");
      return;
    }
    setLoading(true);
    setError("");
    const details = { name: name.trim(), role };
    try {
      if (registrationEmail) {
        await loadSession(details);
      } else {
        await register(email, password, details);
        setPassword("");
        setSent(true);
      }
    } catch (error) {
      setError(getFirebaseErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="signup" aria-labelledby="signup-title">
      <h1 className="signup__title" id="signup-title">
        {registrationEmail ? "Finish your profile" : sent ? "Check your email" : "Create account"}
      </h1>
      {error && <p className="signup__error" role="alert">{error}</p>}
      {!registrationEmail && !sent && (
        <GoogleSignInButton
          disabled={loading}
          pending={googlePending}
          onPendingChange={setGooglePending}
          onError={setError}
        />
      )}
      {sent ? (
        <div className="signup__success" role="status">
          <p>Open the verification link we sent to <strong>{email}</strong>, then log in.</p>
          <Link className="signup__success-link" to="/login">Continue to login</Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="signup__form">
          {registrationEmail && <p>Signed in as {registrationEmail}</p>}
          <label>
            Full name
            <input type="text" name="name" autoComplete="name" placeholder="Your name"
              value={name} onChange={(event) => setName(event.target.value)}
              minLength={2} maxLength={100} required />
          </label>
          {!registrationEmail && (
            <>
              <label>
                Email address
                <input type="email" name="email" autoComplete="email" placeholder="you@example.com"
                  value={email} onChange={(event) => setEmail(event.target.value)} required />
              </label>
              <label>
                Password
                <input type="password" name="new-password" autoComplete="new-password"
                  placeholder="At least 6 characters" value={password} minLength={6}
                  onChange={(event) => setPassword(event.target.value)} required />
              </label>
            </>
          )}
          <label>
            I want to join as
            <select value={role} onChange={(event) => setRole(event.target.value as UserRole)}>
              <option value="USER">User</option>
              <option value="TRAINER">Trainer</option>
            </select>
          </label>
          <button type="submit" disabled={loading || googlePending}>
            {loading ? "Creating…" : registrationEmail ? "Create profile" : "Sign up"}
          </button>
          {registrationEmail ? (
            <button type="button" onClick={logout}>Sign out</button>
          ) : (
            <div className="signup__footer">
              Already have an account? <Link to="/login">Login</Link>
            </div>
          )}
        </form>
      )}
    </section>
  );
};

export default Signup;
