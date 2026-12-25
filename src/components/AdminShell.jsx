import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useStudioPlayground } from "../context/StudioPlaygroundContext";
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
  const studioPlayground = useStudioPlayground();
  const studioRunning = Boolean(studioPlayground?.hasActiveRun);
  const [menuOpen, setMenuOpen] = useState(false);
  const drawerRef = useRef(null);
  const menuBtnRef = useRef(null);

  useEffect(() => {
    setMenuOpen(false);
  }, [active]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const closeOnOutside = (event) => {
      if (
        !drawerRef.current?.contains(event.target) &&
        !menuBtnRef.current?.contains(event.target)
      ) {
        setMenuOpen(false);
      }
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [menuOpen]);

  const renderNavItems = (itemClass, onItemSelect) =>
    ADMIN_NAV.map((item) => {
      const isActive = item.key === active;
      const badge =
        item.key === "review" && pendingCount > 0 ? (
          <span className="admin-nav-badge">{pendingCount}</span>
        ) : item.key === "studio" && studioRunning ? (
          <span
            className="admin-nav-live-dot"
            title="Studio batch generating"
            aria-label="generating"
          />
        ) : null;

      if (onSelectTab && item.key !== "review") {
        return (
          <button
            key={item.key}
            type="button"
            className={`${itemClass}${isActive ? " is-active" : ""}`}
            aria-current={isActive ? "page" : undefined}
            onClick={() => {
              onSelectTab(item.key);
              if (onItemSelect) onItemSelect();
            }}
          >
            <span>{item.label}</span>
            {badge}
          </button>
        );
      }

      return (
        <Link
          key={item.key}
          to={item.to}
          className={`${itemClass}${isActive ? " is-active" : ""}`}
          aria-current={isActive ? "page" : undefined}
          onClick={onItemSelect}
        >
          <span>{item.label}</span>
          {badge}
        </Link>
      );
    });

  return (
    <div className="dash-page">
      <div className="admin-shell-wrap">
        <header className="admin-banner">
          <div className="admin-banner-bg" aria-hidden="true">
            <TroubleMark className="admin-banner-watermark" size={220} />
          </div>

          <div className="admin-topbar">
            <Link to="/" className="admin-brand" aria-label="BORGwithUS, back to home">
              <TroubleMark size={28} />
              <span>BORGwithUS</span>
            </Link>

            <nav className="admin-nav" aria-label="Admin sections">
              {renderNavItems("admin-nav-item")}
            </nav>

            <div className="admin-topbar-actions">
              <Link to="/" className="admin-home-pill">
                Home
              </Link>
              <button
                ref={menuBtnRef}
                type="button"
                className="admin-menu-btn"
                aria-expanded={menuOpen}
                aria-controls="admin-mobile-drawer"
                aria-label={menuOpen ? "Close admin menu" : "Open admin menu"}
                onClick={() => setMenuOpen((open) => !open)}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  {menuOpen ? (
                    <>
                      <path d="M6 6l12 12" />
                      <path d="M18 6l-12 12" />
                    </>
                  ) : (
                    <>
                      <path d="M4 7h16" />
                      <path d="M4 12h16" />
                      <path d="M4 17h16" />
                    </>
                  )}
                </svg>
                {(pendingCount > 0 || studioRunning) && !menuOpen && (
                  <span className="admin-menu-dot" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <nav
            ref={drawerRef}
            id="admin-mobile-drawer"
            className={`admin-mobile-drawer${menuOpen ? " is-open" : ""}`}
            aria-label="Admin navigation"
          >
            {renderNavItems("admin-mobile-item", () => setMenuOpen(false))}
          </nav>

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
