import React, { useState } from "react";
import { Link } from "react-router-dom";
import heroSkyClouds from "../assets/brand/hero-sky-clouds.jpg";
import BackToTop from "../components/BackToTop";
import Footer from "../components/Footer";
import NavBar from "../components/Navbar";
import TroubleMark from "../components/TroubleMark";
import data from "../data.json";
import { RECIPE_FAQS } from "../lib/seo";
import "./RecipePage.css";

const STEPS = [
  {
    num: "01",
    ingredient: "Water",
    amount: "½ gallon",
    text: "Start with a 1-gallon plastic water jug and pour out half so it is filled halfway with cold water (64 oz).",
  },
  {
    num: "02",
    ingredient: "Vodka",
    amount: "750 mL (1 fifth)",
    text: "Pour in a 750 mL bottle of Tito's or your vodka of choice—or adjust lower if you prefer a lighter mix.",
  },
  {
    num: "03",
    ingredient: "MiO Flavor Enhancer",
    amount: "2 × 1.62 oz",
    text: "Squeeze in 2 full bottles of MiO liquid water enhancer (1.62 oz each) to flavor and color the gallon.",
  },
  {
    num: "04",
    ingredient: "Cap, Shake & Name",
    amount: "1 Sharpie",
    text: "Screw the cap on tight, shake until evenly mixed, and write your funny BORG pun name across the front.",
  },
];

const FLAVOR_NOTES = {
  Lemonade: "Crisp, bright, and the easiest all-day darty classic.",
  "Fruit Punch": "Bold red jug color with sweet nostalgia that hides vodka fast.",
  "Strawberry Watermelon": "Sweet, fruity, and one of the most popular college BORG flavors.",
  "Berry Grape": "Deep purple jug with a smooth grape-soda finish.",
  "Black Cherry": "Rich, tart cherry flavor that pairs cleanly with unflavored vodka.",
  "Green Thunder": "Bright neon green with a crisp, punchy kick for tailgates.",
  "Lemon Lime": "Light citrus refresher—great if you want less sweetness.",
};

function ChevronIcon({ open }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`faq-chevron${open ? " is-open" : ""}`}
      aria-hidden="true"
    >
      <path
        d="M5 7.5L10 12.5L15 7.5"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function RecipePage() {
  const [openFaq, setOpenFaq] = useState(0);

  return (
    <div className="recipe-page">
      <main>
        <section className="hero-shell" aria-labelledby="recipe-hero-title">
          <div
            className="recipe-hero"
            style={{ backgroundImage: `url(${heroSkyClouds})` }}
          >
            <div className="recipe-hero-scrim" aria-hidden="true" />
            <NavBar />

            <div className="recipe-hero-copy">
              <h1 id="recipe-hero-title" className="recipe-hero-title">
                <TroubleMark className="recipe-hero-mark" size={44} />
                <span>How to Make a BORG</span>
              </h1>
              <p className="recipe-hero-lede">
                The classic Blackout Rage Gallon (BORG) drink recipe: three ingredients, exact ratios, best MiO flavors, and how to name your jug in under 3 minutes.
              </p>
              <div className="recipe-hero-actions">
                <Link to="/#borg" className="btn btn-white">
                  Build &amp; preview your jug
                </Link>
                <Link to="/names" className="btn btn-glass">
                  Browse funny BORG names
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section className="recipe-guide-section" aria-labelledby="recipe-steps-heading">
          <div className="wrap">
            <div className="recipe-facts-strip" aria-label="Recipe quick facts">
              <div className="recipe-fact">
                <span className="recipe-fact-label">Prep time</span>
                <strong className="recipe-fact-value">3 minutes</strong>
              </div>
              <div className="recipe-fact">
                <span className="recipe-fact-label">Yield</span>
                <strong className="recipe-fact-value">1 gallon jug</strong>
              </div>
              <div className="recipe-fact">
                <span className="recipe-fact-label">Ingredients</span>
                <strong className="recipe-fact-value">Water · Vodka · MiO</strong>
              </div>
              <div className="recipe-fact">
                <span className="recipe-fact-label">Age limit</span>
                <strong className="recipe-fact-value">21+ only</strong>
              </div>
            </div>

            <div className="recipe-guide-head">
              <h2 id="recipe-steps-heading" className="section-heading">
                Classic BORG Drink Recipe &amp; Ratios
              </h2>
              <p className="section-subtitle">
                Simple, repeatable, and ready to label with your Sharpie.
              </p>
            </div>

            <ol className="recipe-ledger">
              {STEPS.map((step) => (
                <li className="recipe-row" key={step.num}>
                  <div className="recipe-row-left">
                    <span className="recipe-num">{step.num}</span>
                    <div className="recipe-copy">
                      <h3 className="recipe-ingredient">{step.ingredient}</h3>
                      <p className="recipe-text">{step.text}</p>
                    </div>
                  </div>
                  <span className="recipe-pill">{step.amount}</span>
                </li>
              ))}
            </ol>

            <p className="recipe-safety-note">
              <strong>Pace yourself (21+ only):</strong> A full 750 mL fifth of 80-proof vodka equals about 17 standard drinks. Many people use a half-fifth (375 mL) or add an electrolyte packet (Liquid I.V. or Pedialyte) and plenty of ice water so the jug lasts all day safely. Never drink and drive.
            </p>
          </div>
        </section>

        <section className="recipe-flavors-section" aria-labelledby="recipe-flavors-heading">
          <div className="wrap">
            <div className="recipe-guide-head">
              <h2 id="recipe-flavors-heading" className="section-heading">
                Best MiO Flavors for a BORG
              </h2>
              <p className="section-subtitle">
                Preview any of these 7 classic flavors on a virtual gallon jug in the{" "}
                <Link to="/#borg" className="recipe-inline-link">
                  BORG jug customizer
                </Link>
                .
              </p>
            </div>

            <ul className="recipe-flavors-grid">
              {data.mio.map((flavor) => (
                <li key={flavor.name} className="recipe-flavor-card">
                  <span
                    className="recipe-flavor-swatch"
                    style={{ backgroundColor: flavor.color }}
                    aria-hidden="true"
                  />
                  <div>
                    <h3 className="recipe-flavor-name">{flavor.name}</h3>
                    <p className="recipe-flavor-note">
                      {FLAVOR_NOTES[flavor.name] || "Classic MiO water enhancer flavor for your gallon jug."}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="faq-section" aria-labelledby="recipe-faq-heading">
          <div className="wrap">
            <div className="faq-header">
              <h2 id="recipe-faq-heading" className="section-heading">
                BORG Recipe FAQ
              </h2>
              <p className="section-subtitle">
                Common questions about Blackout Rage Gallon ingredients, vodka ratios, and flavors.
              </p>
            </div>

            <div className="faq-card">
              {RECIPE_FAQS.map((item, index) => {
                const isOpen = openFaq === index;
                const buttonId = `recipe-faq-btn-${item.id}`;
                const panelId = `recipe-faq-panel-${item.id}`;
                return (
                  <div key={item.id} className={`faq-item${isOpen ? " is-open" : ""}`}>
                    <h3 className="faq-question-heading">
                      <button
                        type="button"
                        id={buttonId}
                        className="faq-trigger"
                        aria-expanded={isOpen}
                        aria-controls={panelId}
                        onClick={() => setOpenFaq((cur) => (cur === index ? null : index))}
                      >
                        <span>{item.question}</span>
                        <ChevronIcon open={isOpen} />
                      </button>
                    </h3>
                    <div
                      id={panelId}
                      role="region"
                      aria-labelledby={buttonId}
                      className="faq-panel"
                      aria-hidden={!isOpen}
                    >
                      <div className="faq-answer-wrap">
                        <p className="faq-answer">{item.answer}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>
      <Footer />
      <BackToTop />
    </div>
  );
}
