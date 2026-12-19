import React from "react";
import { Link } from "react-router-dom";
import TroubleMark from "./TroubleMark";

// Shared top bar for standalone auth pages.
export default function SubpageHeader({ children }) {
  return (
    <header className="subpage-header-wrap">
      <div className="subpage-header">
        <Link to="/" className="subpage-brand" aria-label="BORGwithUS, home">
          <TroubleMark size={28} />
          <span>BORGwithUS</span>
        </Link>
        <nav className="header-auth" aria-label="Page">
          {children}
          <Link to="/" className="subpage-home-pill">
            Back to home
          </Link>
        </nav>
      </div>
    </header>
  );
}
