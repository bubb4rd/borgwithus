import React, { useState } from "react";
import { HOME_FAQS } from "../lib/seo";
import useReveal from "../lib/useReveal";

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

export default function Faq() {
  const [revealRef, visible] = useReveal();
  const [openIndex, setOpenIndex] = useState(0);

  const toggle = (index) => {
    setOpenIndex((current) => (current === index ? null : index));
  };

  return (
    <section
      ref={revealRef}
      id="faq"
      className={`faq-section reveal-group${visible ? " is-visible" : ""}`}
      aria-labelledby="faq-heading"
    >
      <div className="wrap">
        <div className="faq-header reveal">
          <h2 id="faq-heading" className="section-heading">
            BORG FAQ
          </h2>
          <p className="section-subtitle">
            Quick answers on Black Out Rage Gallons, the classic recipe, and BORG names.
          </p>
        </div>

        <div className="faq-card reveal-scale reveal-d1">
          {HOME_FAQS.map((item, index) => {
            const isOpen = openIndex === index;
            const buttonId = `home-faq-btn-${item.id}`;
            const panelId = `home-faq-panel-${item.id}`;

            return (
              <div
                key={item.id}
                className={`faq-item${isOpen ? " is-open" : ""}`}
              >
                <h3 className="faq-question-heading">
                  <button
                    type="button"
                    id={buttonId}
                    className="faq-trigger"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => toggle(index)}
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
  );
}
