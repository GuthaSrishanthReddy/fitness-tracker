import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import GoogleSignInButton from "../../components/common/GoogleSignInButton";
import { login, resetPassword } from "../../services/auth.service";
import { getFirebaseErrorMessage } from "../../utils/firebaseError";
import "./Login.css";

const Login = () => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [params, setParams] = useSearchParams();
  const reset = params.get("reset") === "1";
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [googlePending, setGooglePending] = useState(false);
  const busy = loading || googlePending;

  const toggleReset = () => {
    setParams(reset ? {} : { reset: "1" }, { replace: true });
    setPassword("");
    setError("");
    setNotice("");
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setLoading(true);
    setError("");
    setNotice("");
    try {
      if (reset) {
        await resetPassword(email);
        setNotice("If an account exists for that email, check your inbox for a password reset link.");
      } else {
        const message = await login(email, password);
        if (message) {
          setPassword("");
          setNotice(message);
        }
      }
    } catch (error) {
      setError(getFirebaseErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="login" aria-labelledby="login-title">
      <h1 className="login__title" id="login-title">{reset ? "Set a password" : "Login"}</h1>
      {reset && (
        <p className="login__intro">
          Enter your account email to set your first password or replace a forgotten one.
        </p>
      )}
      {error && <p className="login__error" role="alert">{error}</p>}
      {notice && <p className="login__notice" role="status">{notice}</p>}
      {!reset && (
        <GoogleSignInButton
          disabled={loading}
          pending={googlePending}
          onPendingChange={setGooglePending}
          onError={(message) => {
            setNotice("");
            setError(message);
          }}
        />
      )}
      <form onSubmit={handleSubmit} className="login__form">
        <label>
          Email
          <input type="email" name="email" autoComplete="email" placeholder="you@example.com"
            value={email} onChange={(event) => setEmail(event.target.value)} required />
        </label>
        {!reset && (
          <label>
            Password
            <input type="password" name="password" autoComplete="current-password"
              placeholder="Your password" value={password}
              onChange={(event) => setPassword(event.target.value)} required />
          </label>
        )}
        <button className="login__reset" type="button" onClick={toggleReset} disabled={busy}>
          {reset ? "Back to login" : "Set or reset password"}
        </button>
        <button type="submit" disabled={busy}>
          {reset ? (loading ? "Sending…" : "Send reset link") : (loading ? "Signing in…" : "Login")}
        </button>
        {!reset && (
          <div className="login__footer">
            Don't have an account? <Link to="/register">Sign up</Link>
          </div>
        )}
      </form>
    </section>
  );
};

export default Login;
