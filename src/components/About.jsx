import React from "react";
import useReveal from "../lib/useReveal";
import TroubleMark from "./TroubleMark";

const ACRONYM = ["Black", "Out", "Rage", "Gallon"];

export default function About() {
  const [revealRef, visible] = useReveal();

  return (
    <section
      ref={revealRef}
      id="what"
      className={`what reveal-group${visible ? " is-visible" : ""}`}
    >
      <div className="wrap">
        <div className="what-grid">
          <div className="acronym-card reveal-scale">
            <TroubleMark className="acronym-watermark" size={116} />
            <h2 className="acronym" aria-label="Black Out Rage Gallon">
              {ACRONYM.map((word, i) => (
                <span
                  className="acronym-word reveal-line"
                  style={{ "--reveal-delay": `${140 + i * 75}ms` }}
                  key={word}
                  aria-hidden="true"
                >
                  <span className="acronym-initial">{word[0]}</span>
                  {word.slice(1)}
                </span>
              ))}
            </h2>
          </div>

          <div className="what-copy reveal reveal-d2">
            <p className="what-lede">
              BORG is no ordinary concoction. It is the elixir of the gods, meticulously crafted to
              transcend the boundaries of taste and sensation.
            </p>
            <p>
              To partake in this sacred ritual, one wields a half-filled gallon jug, symbolizing
              purity and vitality through water. This vessel becomes the crucible for an alchemical
              transformation. With each measured pour, BORG becomes an experience that invigorates
              the body and nourishes the soul. It is a communion with the divine, an invocation of
              primal energies, and a testament to the mastery of the craft.
            </p>
            <p className="what-sign">
              Join us in raising our jugs to the heavens, celebrating BORG, the cocktail of the gods.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
