import React from "react";
import SubpageHeader from "./SubpageHeader";
import TroubleMark from "./TroubleMark";

// Shared light sky-blue & white frame for account pages (Login, Register, Forgot/Reset Password).
export default function AuthShell({ title, lede, children }) {
  return (
    <div className="auth-page">
      <SubpageHeader />
      <main className="auth-main">
        <div className="wrap">
          <div className="auth-grid">
            <div className="auth-feature">
              <TroubleMark className="auth-feature-watermark" size={160} />
              <div className="auth-feature-body">
                <h1 className="auth-title">{title}</h1>
                <p className="auth-lede">{lede}</p>
              </div>
              <p className="auth-disclaimer">21+ only. Please drink responsibly.</p>
            </div>
            <div className="auth-card">{children}</div>
          </div>
        </div>
      </main>
    </div>
  );
}
