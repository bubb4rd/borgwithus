import React from "react";
import { Link } from "react-router-dom";
import BackToTop from "./BackToTop";
import TroubleMark from "./TroubleMark";

// Shared sky-blue header banner and subtle footer across all Admin Redesign v2 views:
// Dashboard, BORG library, AI BORG Studio, and Review queue.
const ADMIN_NAV = [
  { key: "dashboard", label: "Dashboard", to: "/admin" },
  { key: "borgs", label: "BORG library", to: "/admin?tab=borgs" },
  { key: "studio", label: "AI BORG Studio", to: "/admin?tab=studio" },
  { key: "review", label: "Review queue", to: "/review" },
];

export default function AdminShell({
  active,
  title,
  subtitle,
  pendingCount = 0,
  onSelectTab,
  children,
}) {
  return (
    <div className="dash-page">
      <div className="admin-shell-wrap">
        <header className="admin-banner">
          <TroubleMark className="admin-banner-watermark" size={220} />

          <div className="admin-topbar">
            <Link to="/" className="admin-brand" aria-label="BORGwithUS, back to home">
              <TroubleMark size={28} />
              <span>BORGwithUS</span>
            </Link>

            <nav className="admin-nav" aria-label="Admin sections">
              {ADMIN_NAV.map((item) => {
                const isActive = item.key === active;
                const badge =
                  item.key === "review" && pendingCount > 0 ? (
                    <span className="admin-nav-badge">{pendingCount}</span>
                  ) : null;

                if (onSelectTab && item.key !== "review") {
                  return (
                    <button
                      key={item.key}
                      type="button"
                      className={`admin-nav-item${isActive ? " is-active" : ""}`}
                      aria-current={isActive ? "page" : undefined}
                      onClick={() => onSelectTab(item.key)}
                    >
                      {item.label}
                      {badge}
                    </button>
                  );
                }

                return (
                  <Link
                    key={item.key}
                    to={item.to}
                    className={`admin-nav-item${isActive ? " is-active" : ""}`}
                    aria-current={isActive ? "page" : undefined}
                  >
                    {item.label}
                    {badge}
                  </Link>
                );
              })}
            </nav>

            <Link to="/" className="admin-home-pill">
              Home
            </Link>
          </div>

          <div className="admin-banner-copy">
            <h1 className="admin-banner-title">{title}</h1>
            {subtitle && <p className="admin-banner-sub">{subtitle}</p>}
          </div>
        </header>

        <main className="admin-main">{children}</main>

        <footer className="admin-footer">
          <div className="admin-footer-brand">
            <TroubleMark size={26} className="admin-footer-mark" />
            <span className="admin-footer-wordmark">BORGwithUS</span>
            <span className="admin-footer-role">Admin</span>
          </div>
          <Link to="/" className="admin-footer-link">
            Back to home
          </Link>
        </footer>
      </div>
      <BackToTop />
    </div>
  );
}
