import React from "react";
import { Link } from "react-router-dom";
import SubpageHeader from "../components/SubpageHeader";
import TroubleMark from "../components/TroubleMark";

export default function NotFoundPage() {
  return (
    <div className="auth-page">
      <SubpageHeader />
      <main className="auth-main">
        <div className="wrap">
          <div className="error-card not-found-card">
            <div className="error-hero">
              <TroubleMark className="error-watermark" size={170} />
              <span className="not-found-code">404</span>
              <h1 className="error-title">Empty jug</h1>
              <p className="error-lede">
                That page doesn&apos;t exist—or somebody already finished it. Head back home to roll a
                fresh BORG.
              </p>
            </div>
            <div className="error-actions">
              <Link to="/" className="btn btn-primary">
                Back to BORGwithUS
              </Link>
              <Link to="/#borg" className="btn btn-secondary">
                Build a BORG
              </Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
