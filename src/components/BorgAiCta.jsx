import React from "react";
import { Link } from "react-router-dom";
import mysteryJugSky from "../assets/brand/borg-ai-mystery-jug.jpg";
import { useAuth } from "../context/AuthContext";
import { logGeneratorEvent } from "../lib/generatorExperiment";
import useReveal from "../lib/useReveal";
import { useBorgAiBeta } from "./BorgAiLabel";
import TroubleMark from "./TroubleMark";

function BorgAiInlineBrand({ as: Tag = "strong" }) {
  return (
    <Tag className="ai-cta-brand">
      <TroubleMark className="ai-cta-brand-mark" size={16} />
      BORG AI
    </Tag>
  );
}

// Full-size editorial BORG AI membership feature section between "How to BORG" and
// "Build your BORG". Left-anchored copy + actions balance right-aligned CTAs on adjacent sections,
// while showcasing the mystery "???" gallon jug in the sky on the right.
export default function BorgAiCta() {
  const { online, ready, user } = useAuth();
  const beta = useBorgAiBeta();
  const [revealRef, visible] = useReveal();

  if (!online || !ready || user) return null;

  return (
    <section
      ref={revealRef}
      className={`ai-cta-section reveal-group${visible ? " is-visible" : ""}`}
      aria-labelledby="ai-cta-title"
    >
      <div className="wrap">
        <div
          className="ai-cta-banner reveal-scale"
          style={{ backgroundImage: `url(${mysteryJugSky})` }}
        >
          <div className="ai-cta-scrim" aria-hidden="true" />

          <div className="ai-cta-content reveal reveal-d2">
            <h2 id="ai-cta-title" className="ai-cta-title">
              Unlock <BorgAiInlineBrand as="span" />
            </h2>
            <p className="ai-cta-desc">
              Give <BorgAiInlineBrand /> a vibe and let it cook up a name for
              your jug. Fine-tuned on an abliterated base, with guidelines
              around slurs and exploitation of minors. Free members get 5 custom
              rolls a day.
            </p>
            <button
              type="button"
              className="ai-cta-more"
              aria-haspopup="dialog"
              onClick={beta.open}
            >
              Learn more about BORG AI
            </button>
            <div className="ai-cta-actions">
              <Link
                to="/register"
                state={{ from: "/#borg" }}
                className="btn btn-white ai-cta-btn"
                onClick={() => logGeneratorEvent("signup_click")}
              >
                Register
              </Link>
              <Link
                to="/login"
                state={{ from: "/#borg" }}
                className="btn btn-glass"
              >
                Log in
              </Link>
            </div>
          </div>

          <div className="ai-cta-visual-spacer" aria-hidden="true" />
        </div>
      </div>
      {beta.dialog}
    </section>
  );
}
