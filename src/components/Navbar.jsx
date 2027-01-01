import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import TroubleMark from "./TroubleMark";

function SectionLink({ isHome, id, className, onClick, children }) {
  if (isHome) {
    return (
      <a href={`#${id}`} className={className} onClick={onClick}>
        {children}
      </a>
    );
  }
  return (
    <Link to={`/#${id}`} className={className} onClick={onClick}>
      {children}
    </Link>
  );
}

function AccountMenu({ isHome, open, onToggle, onClose }) {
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
          <SectionLink isHome={isHome} id={isHome ? "borg" : "ai"} className="account-item" onClick={onClose}>
            BORG AI credits
          </SectionLink>
          <SectionLink isHome={isHome} id="submit" className="account-item" onClick={onClose}>
            Submit a BORG
          </SectionLink>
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

function AuthControls({ isHome, isBorgAi, accountOpen, onToggleAccount, onCloseAccount }) {
  const { online, ready, user } = useAuth();

  if (!online) {
    return (
      <SectionLink isHome={isHome} id="borg" className="hero-signup-pill">
        Name your BORG
      </SectionLink>
    );
  }
  if (!ready) return <div className="header-auth" aria-hidden="true" />;
  if (user) {
    return (
      <AccountMenu
        isHome={isHome}
        open={accountOpen}
        onToggle={onToggleAccount}
        onClose={onCloseAccount}
      />
    );
  }

  const returnTo = isBorgAi ? "/#ai" : "/#borg";

  return (
    <div className="header-auth">
      <Link to="/login" state={{ from: returnTo }} className="hero-login-link">
        Log in
      </Link>
      <Link to="/register" state={{ from: returnTo }} className="hero-signup-pill">
        Sign up
      </Link>
    </div>
  );
}

export default function NavBar() {
  const { pathname } = useLocation();
  const isHome = pathname === "/";
  const isBorgAi = pathname === "/borgai" || pathname === "/borg-ai";
  const isNames = pathname === "/names" || pathname === "/borg-names";
  const isRecipe = pathname === "/recipe" || pathname === "/how-to-make-a-borg";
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
  const closeMenu = () => setMenuOpen(false);

  return (
    <>
      <header className="hero-navbar">
        {isHome ? (
          <a href="#home" className="hero-brand" aria-label="BORGwithUS, back to top">
            <TroubleMark size={32} />
          </a>
        ) : (
          <Link to="/" className="hero-brand" aria-label="BORGwithUS, home">
            <TroubleMark size={32} />
          </Link>
        )}

        <nav className="hero-nav-desktop" aria-label="Primary">
          <ul className="hero-nav-list">
            <li>
              <SectionLink isHome={isHome} id="what" className="hero-nav-link">
                What&apos;s a borg
              </SectionLink>
            </li>
            <li>
              <Link
                to="/recipe"
                className={`hero-nav-link${isRecipe ? " is-active" : ""}`}
                aria-current={isRecipe ? "page" : undefined}
              >
                Recipe
              </Link>
            </li>
            <li>
              <Link
                to="/names"
                className={`hero-nav-link${isNames ? " is-active" : ""}`}
                aria-current={isNames ? "page" : undefined}
              >
                BORG Names
              </Link>
            </li>
            <li>
              <Link
                to="/borgai"
                className={`hero-nav-link${isBorgAi ? " is-active" : ""}`}
                aria-current={isBorgAi ? "page" : undefined}
              >
                BORG AI
              </Link>
            </li>
            <li>
              <SectionLink isHome={isHome} id="borg" className="hero-nav-link">
                Generator
              </SectionLink>
            </li>
            <li>
              <SectionLink isHome={isHome} id="submit" className="hero-nav-link">
                Submit
              </SectionLink>
            </li>
          </ul>
        </nav>

        <div className="hero-nav-right">
          <AuthControls
            isHome={isHome}
            isBorgAi={isBorgAi}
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
        <SectionLink isHome={isHome} id="what" onClick={closeMenu}>
          What&apos;s a borg
        </SectionLink>
        <Link
          to="/recipe"
          className={isRecipe ? "is-active" : undefined}
          aria-current={isRecipe ? "page" : undefined}
          onClick={closeMenu}
        >
          Recipe
        </Link>
        <Link
          to="/names"
          className={isNames ? "is-active" : undefined}
          aria-current={isNames ? "page" : undefined}
          onClick={closeMenu}
        >
          BORG Names
        </Link>
        <Link
          to="/borgai"
          className={isBorgAi ? "is-active" : undefined}
          aria-current={isBorgAi ? "page" : undefined}
          onClick={closeMenu}
        >
          BORG AI
        </Link>
        <SectionLink isHome={isHome} id="borg" onClick={closeMenu}>
          Generator
        </SectionLink>
        <SectionLink isHome={isHome} id="submit" onClick={closeMenu}>
          Submit
        </SectionLink>
      </nav>
    </>
  );
}
