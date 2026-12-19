import React from "react";
import footerSkyClouds from "../assets/brand/footer-sky-clouds.jpg";
import TroubleMark from "./TroubleMark";

const YEAR = new Date().getFullYear();

export default function Footer() {
  return (
    <footer className="footer-shell">
      <div className="footer-banner" style={{ backgroundImage: `url(${footerSkyClouds})` }}>
        <div className="footer-top">
          <div className="footer-legal">
            <p>Please drink responsibly. 21+ only. Never drink and drive.</p>
            <p className="footer-credit">
              © {YEAR}{" "}
              <a href="https://bohubbard.xyz" target="_blank" rel="noopener noreferrer">
                BUBBARD
              </a>
            </p>
          </div>
          <a href="#home" className="footer-top-pill">
            Back to top ↑
          </a>
        </div>

        <div className="footer-lockup" aria-hidden="true">
          <TroubleMark className="footer-emblem" size={84} />
          <span className="footer-wordmark">BORGwithUS</span>
        </div>
      </div>
    </footer>
  );
}
