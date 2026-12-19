import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useBorgs } from "../context/BorgsContext";
import { supabase } from "../lib/supabase";
import { dailyResetTime } from "../lib/resetTime";
import { timeAgo } from "../lib/timeAgo";
import useReveal from "../lib/useReveal";
import LikeButton from "./LikeButton";
import TroubleMark from "./TroubleMark";

const MAX_NAME_LENGTH = 60;
const FUSED_BORG = /\w+borg|borg\w+/i;
const nameKey = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, "");
const tidy = (name) => name.replace(/\s+/g, " ").trim();

function problemWith(name, onBoard) {
  if (name.length < 3) return "Names need at least 3 characters.";
  if (!FUSED_BORG.test(name)) return 'Work "borg" into a word, like LeBorg James or Heisenborg.';
  if (onBoard.has(nameKey(name))) return "That one's already on the board. Try another.";
  return null;
}

function friendlySubmitError(error) {
  if (error?.code === "23505") return "Someone already sent that one in.";
  if (error?.code === "P0001") {
    if (/midnight utc/i.test(error.message)) {
      return `That's your three for today. More at ${dailyResetTime()}.`;
    }
    return error.message;
  }
  return "Couldn't post that. Try again.";
}

function QuotaPips({ quota }) {
  const resetAt = dailyResetTime();
  return (
    <div className="credits">
      <span className="credit-pips" aria-hidden="true">
        {Array.from({ length: quota.limit }, (_, i) => (
          <span key={i} className={`credit-pip${i < quota.remaining ? " is-full" : ""}`} />
        ))}
      </span>
      <span>
        {quota.remaining > 0
          ? `${quota.remaining} of ${quota.limit} left today · Resets at ${resetAt}`
          : `0 left today · Resets at ${resetAt}`}
      </span>
    </div>
  );
}

function LoadingCard() {
  return (
    <div className="submit-blue-card reveal-scale reveal-d1" aria-busy="true">
      <TroubleMark className="submit-watermark" size={120} />
      <div className="submit-blue-head">
        <h3 className="submit-blue-title">Add yours to the wall</h3>
        <p className="submit-blue-copy">Checking your account…</p>
      </div>
      <div className="submit-skeleton-bars" aria-hidden="true">
        <div className="submit-skeleton-bar" />
        <div className="submit-skeleton-bar" />
      </div>
      <div className="credits">
        <span>3 submissions a day for members</span>
      </div>
    </div>
  );
}

function LockedCard() {
  return (
    <div className="submit-blue-card reveal-scale reveal-d1">
      <TroubleMark className="submit-watermark" size={120} />
      <div className="submit-blue-head">
        <h3 className="submit-blue-title">Add yours to the wall</h3>
        <p className="submit-blue-copy">
          Think you got BORG taste? Sign in to submit up to three names a day.
        </p>
      </div>
      <div className="submit-auth-actions">
        <Link to="/login" state={{ from: "/#submit" }} className="submit-btn btn">
          Log in
        </Link>
        <Link to="/register" state={{ from: "/#submit" }} className="btn btn-glass submit-btn-secondary">
          Sign up free
        </Link>
      </div>
      <div className="credits">
        <span className="credit-pips" aria-hidden="true">
          <span className="credit-pip is-full" />
          <span className="credit-pip is-full" />
          <span className="credit-pip is-full" />
        </span>
        <span>3 submissions a day for members</span>
      </div>
    </div>
  );
}

function OfflineCard() {
  return (
    <div className="submit-blue-card reveal-scale reveal-d1">
      <TroubleMark className="submit-watermark" size={120} />
      <div className="submit-blue-head">
        <h3 className="submit-blue-title">Add yours to the wall</h3>
        <p className="submit-blue-copy">
          The community wall is offline right now. Roll a classic while we patch it up.
        </p>
      </div>
    </div>
  );
}

function SubmitCard({ quota, wallRows, onPosted }) {
  const { names } = useBorgs();
  const onBoard = useMemo(() => new Set(names.map(nameKey)), [names]);
  const [draft, setDraft] = useState("");
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState(null);
  const [posted, setPosted] = useState(null);
  const submittingRef = useRef(false);

  const safeRows = Array.isArray(wallRows) ? wallRows : [];
  const shown = posted && safeRows.some((row) => row.id === posted.id) ? posted.name : null;
  const name = tidy(draft);
  const outOfQuota = quota?.remaining === 0;

  const submit = async (event) => {
    event.preventDefault();
    if (submittingRef.current || posting || outOfQuota || !supabase) return;

    const problem = problemWith(name, onBoard);
    if (problem) {
      setError(problem);
      return;
    }

    submittingRef.current = true;
    setPosting(true);
    setError(null);
    try {
      const { data: row, error: rpcError } = await supabase.rpc("submit_borg_name", { p_name: name });
      if (rpcError || !row) {
        setError(friendlySubmitError(rpcError));
        return;
      }
      setDraft("");
      setPosted(row);
      onPosted(row);
    } catch {
      setError("Couldn't post that. Try again.");
    } finally {
      submittingRef.current = false;
      setPosting(false);
    }
  };

  return (
    <div className="submit-blue-card reveal-scale reveal-d1">
      <TroubleMark className="submit-watermark" size={120} />
      <div className="submit-blue-head">
        <h3 className="submit-blue-title">Add yours to the wall</h3>
        <p className="submit-blue-copy">Think you got BORG taste? Show us what you got.</p>
      </div>

      <form className="submit-form" onSubmit={submit}>
        <input
          className="submit-input"
          type="text"
          value={draft}
          maxLength={MAX_NAME_LENGTH}
          placeholder="Type a borg name"
          aria-label="Your BORG name"
          onChange={(event) => {
            setDraft(event.target.value);
            setError(null);
            setPosted(null);
          }}
        />
        <button type="submit" className="submit-btn" disabled={posting || outOfQuota || !name}>
          {posting ? "Submitting…" : "Submit name"}
        </button>
        {shown && (
          <p className="submit-feedback-pill" role="status">
            Sent “{shown}” for review!
          </p>
        )}
        {error && (
          <p className="submit-error" role="alert">
            {error}
          </p>
        )}
      </form>

      {quota ? (
        <QuotaPips quota={quota} />
      ) : (
        <div className="credits">
          <span>3 submissions a day · Resets at {dailyResetTime()}</span>
        </div>
      )}
    </div>
  );
}

const WALL_COPY = {
  loading: "Reading the community wall…",
  error: "Couldn't load the community wall right now.",
  empty: "Nothing on the wall yet. Be the first.",
};

const STATUS_TAG = { pending: "Waiting on review", rejected: "Not approved" };

function byline(row) {
  if (row.mine) return "You";
  return row.author ?? `Account ${row.account}`;
}

function WallCard({ wall, onRemove, onRetry }) {
  const rows = Array.isArray(wall?.rows) ? wall.rows : [];
  const status = wall.status === "ready" && rows.length === 0 ? "empty" : wall.status;

  return (
    <div className="submit-wall-card reveal-scale reveal-d2">
      <div className="wall-head">
        <h3 className="wall-title">Community wall</h3>
        <span className="wall-sub">Newest approved</span>
      </div>

      {status === "ready" ? (
        <ol className="wall">
          {rows.map((row) => {
            const live = row.status === "approved";
            return (
              <li className={`wall-item${live ? "" : ` is-${row.status}`}`} key={row.id}>
                <div className="wall-item-body">
                  {!live && <span className="wall-tag">{STATUS_TAG[row.status]}</span>}
                  <p className="wall-name">{row.name}</p>
                  <p className="wall-by">
                    {byline(row)} · {timeAgo(row.at)}
                  </p>
                </div>
                <div className="wall-right">
                  {row.mine && (
                    <button
                      type="button"
                      className="wall-remove"
                      aria-label={`Remove ${row.name}`}
                      onClick={() => onRemove(row.id)}
                    >
                      Remove
                    </button>
                  )}
                  {live && <LikeButton name={row.name} from="/#submit" compact />}
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <div className={`board-status${status === "loading" ? " is-loading" : ""}`} role="status">
          <p>{WALL_COPY[status]}</p>
          {status === "error" && onRetry && (
            <div className="board-status-actions">
              <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
                Try again
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function SubmitBorg() {
  const { user, ready, online } = useAuth();
  const [revealRef, visible] = useReveal();
  const userId = user?.id ?? null;
  const [loaded, setLoaded] = useState({ owner: undefined, status: "loading", rows: [] });
  const wall = loaded.owner === userId ? loaded : { status: "loading", rows: [] };
  const [quota, setQuota] = useState(null);
  const wallRequestId = useRef(0);

  const loadWall = useCallback(() => {
    if (!supabase) return;
    const reqId = ++wallRequestId.current;
    setLoaded((current) => ({ ...current, owner: userId, status: "loading" }));
    supabase
      .rpc("get_borg_wall")
      .then(({ data: rows, error }) => {
        if (reqId !== wallRequestId.current) return;
        setLoaded(
          error
            ? { owner: userId, status: "error", rows: [] }
            : { owner: userId, status: "ready", rows: Array.isArray(rows) ? rows : [] }
        );
      })
      .catch(() => {
        if (reqId !== wallRequestId.current) return;
        setLoaded({ owner: userId, status: "error", rows: [] });
      });
  }, [userId]);

  useEffect(() => {
    loadWall();
  }, [loadWall]);

  useEffect(() => {
    setQuota(null);
    if (!supabase || !userId) return undefined;
    let active = true;
    supabase
      .rpc("get_borg_submission_quota")
      .then(({ data: next }) => {
        if (active && next) setQuota(next);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [userId]);

  const posted = useCallback((result) => {
    if (!result || typeof result !== "object") return;
    const { remaining, ...row } = result;
    if (typeof remaining === "number") {
      setQuota((current) => (current ? { ...current, remaining } : current));
    }
    setLoaded((current) => ({
      ...current,
      status: "ready",
      rows: [row, ...(Array.isArray(current.rows) ? current.rows : [])],
    }));
  }, []);

  const remove = useCallback(async (id) => {
    if (!supabase) return;
    try {
      const { data: remaining, error } = await supabase.rpc("remove_borg_submission", { p_id: id });
      if (error) return;
      if (typeof remaining === "number") {
        setQuota((current) => (current ? { ...current, remaining } : current));
      }
      setLoaded((current) => ({
        ...current,
        rows: (Array.isArray(current.rows) ? current.rows : []).filter((row) => row.id !== id),
      }));
    } catch {
      // Leave row visible if request fails
    }
  }, []);

  let leftCard = <LoadingCard />;
  if (!online) leftCard = <OfflineCard />;
  else if (ready) {
    leftCard = user ? (
      <SubmitCard quota={quota} wallRows={wall.rows} onPosted={posted} />
    ) : (
      <LockedCard />
    );
  }

  return (
    <section
      ref={revealRef}
      id="submit"
      className={`submit reveal-group${visible ? " is-visible" : ""}`}
    >
      <div className="wrap">
        <div className="submit-header reveal">
          <h2 className="section-heading">Submit a BORG</h2>
        </div>

        <div className="submit-grid">
          {leftCard}
          {online ? (
            <WallCard wall={wall} onRemove={remove} onRetry={loadWall} />
          ) : (
            <div className="submit-wall-card reveal-scale reveal-d2">
              <div className="wall-head">
                <h3 className="wall-title">Community wall</h3>
                <span className="wall-sub">Newest approved</span>
              </div>
              <p className="board-status" role="status">
                The community wall is offline right now. Check back soon.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
