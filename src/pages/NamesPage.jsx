import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import heroSkyClouds from "../assets/brand/hero-sky-clouds.jpg";
import BackToTop from "../components/BackToTop";
import Footer from "../components/Footer";
import LikeButton from "../components/LikeButton";
import NavBar from "../components/Navbar";
import TroubleMark from "../components/TroubleMark";
import { useBorgs } from "../context/BorgsContext";
import { useLikes } from "../context/LikesContext";
import NAME_CATEGORIES from "../data/nameCategories.json";
import "./NamesPage.css";

const SOURCE_FILTERS = [
  { id: "all", label: "All" },
  { id: "classic", label: "Classic" },
  { id: "member", label: "Community" },
  { id: "ai", label: "BORG AI" },
];

const SOURCE_LABELS = {
  classic: "Classic",
  member: "Community",
  ai: "BORG AI",
};

const SORT_OPTIONS = [
  { id: "popular", label: "Featured & liked" },
  { id: "az", label: "A–Z" },
  { id: "za", label: "Z–A" },
];

function CopyIcon({ copied }) {
  return copied ? (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 13l4 4L19 7" />
    </svg>
  ) : (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

export default function NamesPage() {
  const { rows } = useBorgs();
  const { leaderboard } = useLikes();
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("all");
  const [sort, setSort] = useState("popular");
  const [copiedName, setCopiedName] = useState(null);

  const likesByName = useMemo(() => {
    const map = new Map();
    const lbRows = Array.isArray(leaderboard?.rows) ? leaderboard.rows : [];
    for (const row of lbRows) {
      map.set(row.name, row.likes ?? 0);
    }
    return map;
  }, [leaderboard]);

  // Deduplicate case-insensitively while preserving the primary row
  const catalog = useMemo(() => {
    const seen = new Set();
    const list = [];
    for (const row of Array.isArray(rows) ? rows : []) {
      const key = row.name.toLowerCase().trim();
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        ...row,
        likes: likesByName.get(row.name) ?? 0,
      });
    }
    return list;
  }, [rows, likesByName]);

  const counts = useMemo(() => {
    const tally = { all: catalog.length, classic: 0, member: 0, ai: 0 };
    for (const item of catalog) {
      if (tally[item.source] !== undefined) tally[item.source] += 1;
    }
    return tally;
  }, [catalog]);

  const visibleRows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = catalog.filter((item) => {
      if (source !== "all" && item.source !== source) return false;
      if (!needle) return true;
      const inName = item.name.toLowerCase().includes(needle);
      const inOriginal = item.original ? item.original.toLowerCase().includes(needle) : false;
      return inName || inOriginal;
    });

    const sorted = [...filtered];
    if (sort === "az") {
      sorted.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sort === "za") {
      sorted.sort((a, b) => b.name.localeCompare(a.name));
    } else {
      sorted.sort((a, b) => {
        if (b.likes !== a.likes) return b.likes - a.likes;
        if (a.featured !== b.featured) return a.featured ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
    }
    return sorted;
  }, [catalog, query, source, sort]);

  const handleCopy = async (name) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(name);
      }
      setCopiedName(name);
      window.setTimeout(() => {
        setCopiedName((cur) => (cur === name ? null : cur));
      }, 1500);
    } catch {
      // Ignore clipboard failures in restricted environments
    }
  };

  return (
    <div className="names-page">
      <main>
        <section className="hero-shell" aria-labelledby="names-hero-title">
          <div
            className="names-hero"
            style={{ backgroundImage: `url(${heroSkyClouds})` }}
          >
            <div className="names-hero-scrim" aria-hidden="true" />
            <NavBar />

            <div className="names-hero-copy">
              <h1 id="names-hero-title" className="names-hero-title">
                <TroubleMark className="names-hero-mark" size={44} />
                <span>Funny College BORG Names</span>
              </h1>
              <p className="names-hero-lede">
                Browse {catalog.length} funny Blackout Rage Gallon (BORG) drink name ideas for college darties, tailgates, and parties. Filter classics, community picks, and BORG AI originals—then customize your jug.
              </p>
              <div className="names-hero-actions">
                <Link to="/#borg" className="btn btn-white">
                  Customize a jug
                </Link>
                <Link to="/borgai" className="btn btn-glass">
                  Generate with BORG AI
                </Link>
                <Link to="/recipe" className="btn btn-glass">
                  BORG recipe
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section className="names-directory-section" aria-label="BORG names directory">
          <div className="wrap">
            <div className="names-toolbar">
              <div className="names-search-wrap">
                <label htmlFor="borg-names-search" className="sr-only">
                  Search BORG names
                </label>
                <input
                  id="borg-names-search"
                  type="search"
                  className="names-search-input"
                  placeholder="Search BORG names (e.g. Ron, James, Borgzilla)…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>

              <div className="names-controls-row">
                <div className="names-filter-pills" role="group" aria-label="Filter by source">
                  {SOURCE_FILTERS.map((f) => {
                    const count = counts[f.id] ?? 0;
                    if (f.id !== "all" && count === 0) return null;
                    const active = source === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        className={`names-pill${active ? " is-active" : ""}`}
                        aria-pressed={active}
                        onClick={() => setSource(f.id)}
                      >
                        <span>{f.label}</span>
                        <span className="names-pill-count">{count}</span>
                      </button>
                    );
                  })}
                </div>

                <label className="names-sort-wrap">
                  <span className="sr-only">Sort BORG names</span>
                  <select
                    className="names-sort-select"
                    value={sort}
                    onChange={(e) => setSort(e.target.value)}
                    aria-label="Sort BORG names"
                  >
                    {SORT_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            <p className="names-results-meta" role="status" aria-live="polite">
              Showing {visibleRows.length} of {catalog.length} BORG names
            </p>

            {visibleRows.length > 0 ? (
              <ul className="names-grid">
                {visibleRows.map((item) => {
                  const isCopied = copiedName === item.name;
                  return (
                    <li key={item.name} className="name-card">
                      <div className="name-card-top">
                        <span className={`name-source-badge is-${item.source}`}>
                          {SOURCE_LABELS[item.source] || "Classic"}
                        </span>
                        <div className="name-card-actions">
                          <button
                            type="button"
                            className={`name-copy-btn${isCopied ? " is-copied" : ""}`}
                            aria-label={isCopied ? `Copied ${item.name}` : `Copy ${item.name}`}
                            title={isCopied ? "Copied!" : "Copy name"}
                            onClick={() => handleCopy(item.name)}
                          >
                            <CopyIcon copied={isCopied} />
                            <span>{isCopied ? "Copied" : "Copy"}</span>
                          </button>
                          <LikeButton
                            name={item.name}
                            count={item.likes > 0 ? item.likes : undefined}
                            from="/names"
                            compact={item.likes === 0}
                          />
                        </div>
                      </div>
                      <h2 className="name-card-title">{item.name}</h2>
                      {item.original && (
                        <p className="name-card-original">Riff on {item.original}</p>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="names-empty">
                <p>No BORG names match &ldquo;{query}&rdquo;.</p>
                <div className="names-empty-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setQuery("");
                      setSource("all");
                    }}
                  >
                    Reset filters
                  </button>
                  <Link to="/borgai" className="btn btn-primary btn-sm">
                    Ask BORG AI to invent one
                  </Link>
                </div>
              </div>
            )}

            <div className="names-bottom-cta">
              <div className="names-bottom-cta-copy">
                <h2>Want a BORG name nobody else has?</h2>
                <p>
                  Spin up an original pun tailored to your theme with BORG AI, or submit your own masterpiece to the community wall.
                </p>
              </div>
              <div className="names-bottom-cta-actions">
                <Link to="/borgai" className="btn btn-primary">
                  Try BORG AI
                </Link>
                <Link to="/#submit" className="btn btn-secondary">
                  Submit a BORG
                </Link>
              </div>
            </div>

            <div className="names-categories" aria-label="BORG names by category">
              <div className="names-categories-head">
                <h2 className="section-heading">BORG Name Ideas by Category</h2>
                <p className="section-subtitle">
                  Curated college, pop culture, sports, and party Blackout Rage Gallon puns ready for your Sharpie.
                </p>
              </div>

              <div className="names-categories-grid">
                {NAME_CATEGORIES.map((cat) => (
                  <section key={cat.id} id={cat.id} className="names-category-card" aria-labelledby={`cat-${cat.id}`}>
                    <h3 id={`cat-${cat.id}`} className="names-category-title">
                      {cat.title}
                    </h3>
                    <p className="names-category-desc">{cat.description}</p>
                    <ul className="names-category-chips">
                      {cat.names.map((name) => {
                        const isCopied = copiedName === name;
                        return (
                          <li key={name}>
                            <button
                              type="button"
                              className={`names-category-chip${isCopied ? " is-copied" : ""}`}
                              onClick={() => handleCopy(name)}
                              title="Click to copy BORG name"
                            >
                              <span>{name}</span>
                              {isCopied && <span className="names-chip-copied">Copied</span>}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
      <BackToTop />
    </div>
  );
}
