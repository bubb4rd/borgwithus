import React from "react";
import { Link, useLocation } from "react-router-dom";
import footerSkyClouds from "../assets/brand/footer-sky-clouds.jpg";
import useReveal from "../lib/useReveal";
import TroubleMark from "./TroubleMark";

const YEAR = new Date().getFullYear();

function FooterSectionLink({ isHome, id, children }) {
  if (isHome) {
    return <a href={`#${id}`}>{children}</a>;
  }
  return <Link to={`/#${id}`}>{children}</Link>;
}

export default function Footer() {
  const { pathname } = useLocation();
  const isHome = pathname === "/";
  const [revealRef, visible] = useReveal();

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

        <nav className="footer-nav" aria-label="Footer">
          <FooterSectionLink isHome={isHome} id="what">
            What&apos;s a BORG
          </FooterSectionLink>
          <FooterSectionLink isHome={isHome} id="recipe">
            BORG Recipe
          </FooterSectionLink>
          <FooterSectionLink isHome={isHome} id="borg">
            BORG Name Generator
          </FooterSectionLink>
          <Link to="/names">Funny BORG Names</Link>
          <Link to="/borgai">BORG AI</Link>
          <FooterSectionLink isHome={isHome} id="leaderboard">
            Top BORGs
          </FooterSectionLink>
          <FooterSectionLink isHome={isHome} id="faq">
            FAQ
          </FooterSectionLink>
        </nav>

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
