import React from "react";
import { Link } from "react-router-dom";
import mysteryJugSky from "../assets/brand/borg-ai-mystery-jug.jpg";
import { useAuth } from "../context/AuthContext";
import { logGeneratorEvent } from "../lib/generatorExperiment";
import { useBorgAiBeta } from "./BorgAiLabel";

function SparkleIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 3c.6 4.2 2.8 6.4 7 7-4.2.6-6.4 2.8-7 7-.6-4.2-2.8-6.4-7-7 4.2-.6 6.4-2.8 7-7Z" />
      <path d="M19 15.5c.25 1.6 1 2.35 2.5 2.5-1.5.15-2.25.9-2.5 2.5-.25-1.6-1-2.35-2.5-2.5 1.5-.15 2.25-.9 2.5-2.5Z" />
    </svg>
  );
}

// Full-size editorial BORG AI membership feature section between "How to BORG" and
// "Build your BORG". Left-anchored copy + actions balance right-aligned CTAs on adjacent sections,
// while showcasing the mystery "???" gallon jug in the sky on the right.
export default function BorgAiCta() {
  const { online, ready, user } = useAuth();
  const beta = useBorgAiBeta();

  if (!online || !ready || user) return null;

  return (
    <section className="ai-cta-section" aria-labelledby="ai-cta-title">
      <div className="wrap">
        <div
          className="ai-cta-banner"
          style={{ backgroundImage: `url(${mysteryJugSky})` }}
        >
          <div className="ai-cta-scrim" aria-hidden="true" />

          <div className="ai-cta-content">
            <h2 id="ai-cta-title" className="ai-cta-title">
              Generate AI BORG names
            </h2>
            <p className="ai-cta-desc">
              Give BORG AI your city, your team, or your vibe and let it cook up something nobody&apos;s heard. Free members get 5 custom rolls a day.
            </p>
            <div className="ai-cta-actions">
              <Link
                to="/register"
                state={{ from: "/#borg" }}
                className="btn btn-white ai-cta-btn"
                onClick={() => logGeneratorEvent("signup_click")}
              >
                <SparkleIcon />
                Unlock BORG AI
              </Link>
              <Link
                to="/login"
                state={{ from: "/#borg" }}
                className="btn btn-glass"
              >
                Log in
              </Link>
            </div>
            <button
              type="button"
              className="ai-cta-more"
              aria-haspopup="dialog"
              onClick={beta.open}
            >
              Learn more about BORG AI
            </button>
          </div>

          <div className="ai-cta-visual-spacer" aria-hidden="true" />
        </div>
      </div>
      {beta.dialog}
    </section>
  );
}
