import React from "react";
import footerSkyClouds from "../assets/brand/footer-sky-clouds.jpg";
import useReveal from "../lib/useReveal";
import TroubleMark from "./TroubleMark";

const YEAR = new Date().getFullYear();

export default function Footer() {
  const [revealRef, visible] = useReveal({ rootMargin: "0px 0px -24px 0px" });

  return (
    <footer
      ref={revealRef}
      className={`footer-shell reveal-group${visible ? " is-visible" : ""}`}
    >
      <div
        className="footer-banner reveal-scale"
        style={{ backgroundImage: `url(${footerSkyClouds})` }}
      >
        <div className="footer-lockup reveal reveal-d2" aria-hidden="true">
          <TroubleMark className="footer-emblem" size={84} />
          <span className="footer-wordmark">BORGwithUS</span>
        </div>

        <div className="footer-bottom">
          <p className="footer-legal">Please drink responsibly. 21+ only. Never drink and drive.</p>
          <p className="footer-credit">
            © {YEAR}{" "}
            <a href="https://bohubbard.xyz" target="_blank" rel="noopener noreferrer">
              BUBBARD
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
