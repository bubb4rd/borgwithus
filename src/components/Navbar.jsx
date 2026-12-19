import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import TroubleMark from "./TroubleMark";

function AccountMenu({ open, onToggle, onClose }) {
  const { user, displayName, isAdmin, logOut } = useAuth();
  const menuRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutside = (event) => {
      if (!menuRef.current?.contains(event.target)) onClose();
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open, onClose]);

  const label = displayName || "Member";

  return (
    <div className="account" ref={menuRef}>
      <button
        type="button"
        className="account-btn"
        aria-expanded={open}
        aria-label={`Account: ${label}`}
        onClick={onToggle}
      >
        <span className="account-avatar" aria-hidden="true">
          {label.charAt(0)}
        </span>
        <span className="account-name">{label}</span>
      </button>
      {open && (
        <div className="account-menu">
          {user?.email && <p className="account-email">{user.email}</p>}
          <a href="#borg" className="account-item" onClick={onClose}>
            BORG AI credits
          </a>
          <a href="#submit" className="account-item" onClick={onClose}>
            Submit a BORG
          </a>
          {isAdmin && (
            <>
              <Link to="/admin" className="account-item" onClick={onClose}>
                Dashboard
              </Link>
              <Link to="/review" className="account-item" onClick={onClose}>
                Review queue
              </Link>
            </>
          )}
          <button
            type="button"
            className="account-item"
            onClick={() => {
              onClose();
              logOut();
            }}
          >
            Log out
          </button>
        </div>
      )}
    </div>
  );
}

function AuthControls({ accountOpen, onToggleAccount, onCloseAccount }) {
  const { online, ready, user } = useAuth();

  if (!online) {
    return (
      <a href="#borg" className="hero-signup-pill">
        Name your BORG
      </a>
    );
  }
  if (!ready) return <div className="header-auth" aria-hidden="true" />;
  if (user) {
    return (
      <AccountMenu open={accountOpen} onToggle={onToggleAccount} onClose={onCloseAccount} />
    );
  }

  return (
    <div className="header-auth">
      <Link to="/login" state={{ from: "/#borg" }} className="hero-login-link">
        Log in
      </Link>
      <Link to="/register" state={{ from: "/#borg" }} className="hero-signup-pill">
        Sign up
      </Link>
    </div>
  );
}

export default function NavBar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const drawerRef = useRef(null);
  const menuBtnRef = useRef(null);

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

  const toggleMenu = () => {
    setMenuOpen((open) => {
      const next = !open;
      if (next) setAccountOpen(false);
      return next;
    });
  };

  const toggleAccount = () => {
    setAccountOpen((open) => {
      const next = !open;
      if (next) setMenuOpen(false);
      return next;
    });
  };

  const closeAccount = useCallback(() => setAccountOpen(false), []);

  return (
    <>
      <header className="hero-navbar">
        <a href="#home" className="hero-brand" aria-label="BORGwithUS, back to top">
          <TroubleMark size={32} />
        </a>

        <nav className="hero-nav-desktop" aria-label="Primary">
          <ul className="hero-nav-list">
            <li><a href="#what" className="hero-nav-link">What&apos;s a borg</a></li>
            <li><a href="#recipe" className="hero-nav-link">Recipe</a></li>
            <li><a href="#borg" className="hero-nav-link">Generator</a></li>
            <li><a href="#submit" className="hero-nav-link">Submit</a></li>
          </ul>
        </nav>

        <div className="hero-nav-right">
          <AuthControls
            accountOpen={accountOpen}
            onToggleAccount={toggleAccount}
            onCloseAccount={closeAccount}
          />
          <button
            ref={menuBtnRef}
            type="button"
            className="hero-menu-btn"
            aria-expanded={menuOpen}
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            onClick={toggleMenu}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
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
          </button>
        </div>
      </header>

      <nav
        ref={drawerRef}
        className={`hero-mobile-drawer${menuOpen ? " is-open" : ""}`}
        aria-label="Mobile navigation"
      >
        <a href="#what" onClick={() => setMenuOpen(false)}>What&apos;s a borg</a>
        <a href="#recipe" onClick={() => setMenuOpen(false)}>Recipe</a>
        <a href="#borg" onClick={() => setMenuOpen(false)}>Generator</a>
        <a href="#submit" onClick={() => setMenuOpen(false)}>Submit</a>
      </nav>
    </>
  );
}
