import React from "react";
import useReveal from "../lib/useReveal";

const STEPS = [
  {
    ingredient: "Water",
    amount: "½ gallon",
    text: "Fill a gallon plastic jug halfway.",
  },
  {
    ingredient: "Vodka",
    amount: "750 mL",
    text: "Pour in a small handle of Tito's or a vodka of your choice.",
  },
  {
    ingredient: "Mio",
    amount: "2 × 1.62 oz",
    text: "Pour in 2 packets of Mio (1.62 oz each).",
  },
];

export default function Recipe() {
  const [revealRef, visible] = useReveal();

  return (
    <section
      ref={revealRef}
      id="recipe"
      className={`recipe reveal-group${visible ? " is-visible" : ""}`}
    >
      <div className="wrap">
        <div className="recipe-header reveal">
          <h2 className="section-heading">How to BORG</h2>
          <p className="section-subtitle">Simple, repeatable, and ready to label.</p>
        </div>

        <ol className="recipe-ledger reveal-scale reveal-d1">
          {STEPS.map((step, i) => (
            <li
              className="recipe-row reveal-line"
              style={{ "--reveal-delay": `${160 + i * 85}ms` }}
              key={step.ingredient}
            >
              <div className="recipe-row-left">
                <span className="recipe-num">{String(i + 1).padStart(2, "0")}</span>
                <div className="recipe-copy">
                  <h3 className="recipe-ingredient">{step.ingredient}</h3>
                  <p className="recipe-text">{step.text}</p>
                </div>
              </div>
              <span className="recipe-pill">{step.amount}</span>
            </li>
          ))}
        </ol>

        <div className="recipe-cta-bar reveal-scale reveal-d3">
          <div className="recipe-cta-left">
            <span className="recipe-cta-num">04</span>
            <span className="recipe-cta-text">Cap it. Shake it. Name it.</span>
          </div>
          <a className="recipe-cta-btn" href="#borg">
            Generate BORG
          </a>
        </div>
      </div>
    </section>
  );
}
