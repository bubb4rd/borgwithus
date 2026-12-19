import React, { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import AuthShell from "../components/AuthShell";
import { useAuth } from "../context/AuthContext";
import { authLinkError } from "../lib/supabase";

const MIN_PASSWORD_LENGTH = 8;

export default function ResetPasswordPage() {
  const { user, ready, updatePassword } = useAuth();
  const location = useLocation();
  const linkError = location.key === "default" ? authLinkError : null;
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const password = form.get("password");
    if (password !== form.get("confirm")) {
      setError("Those passwords don't match.");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await updatePassword(password);
      setDone(true);
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  if (done) {
    return (
      <AuthShell title="All set" lede="Your new password works from now on.">
        <div className="auth-actions">
          <Link to="/" className="btn btn-primary">
            Back to BORGwithUS
          </Link>
        </div>
      </AuthShell>
    );
  }

  if (linkError) {
    return (
      <AuthShell title="New password" lede="Reset links work once and expire after a while.">
        <p className="form-error" role="alert">
          {linkError}
        </p>
        <div className="auth-actions">
          <Link to="/forgot-password" className="btn btn-primary">
            Get a new link
          </Link>
        </div>
      </AuthShell>
    );
  }

  if (!ready) {
    return (
      <AuthShell title="New password" lede="Checking your link…">
        <div className="auth-loading" role="status" aria-live="polite">
          <p className="auth-loading-text">Verifying your reset link…</p>
          <div className="auth-loading-bar" aria-hidden="true" />
          <div className="auth-loading-bar is-short" aria-hidden="true" />
        </div>
      </AuthShell>
    );
  }

  if (!user) {
    return (
      <AuthShell title="New password" lede="Reset links work once and expire after a while.">
        <p className="form-error" role="alert">
          Open the reset link from your email to set a new password.
        </p>
        <div className="auth-actions">
          <Link to="/forgot-password" className="btn btn-primary">
            Get a new link
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="New password" lede={`Pick a new password for ${user.email}.`}>
      <form className="auth-form" onSubmit={submit}>
        <div className="field-pair">
          <label className="field-group">
            <span className="field-label">Password</span>
            <input
              className="field-input"
              type="password"
              name="password"
              autoComplete="new-password"
              minLength={MIN_PASSWORD_LENGTH}
              required
            />
          </label>
          <label className="field-group">
            <span className="field-label">Confirm</span>
            <input
              className="field-input"
              type="password"
              name="confirm"
              autoComplete="new-password"
              minLength={MIN_PASSWORD_LENGTH}
              required
            />
          </label>
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="auth-actions">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : "Save password"}
          </button>
        </div>
      </form>
    </AuthShell>
  );
}
