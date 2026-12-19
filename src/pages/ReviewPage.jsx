import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import AdminShell from "../components/AdminShell";
import TroubleMark from "../components/TroubleMark";
import { useAuth } from "../context/AuthContext";
import { supabase } from "../lib/supabase";
import { timeAgo } from "../lib/timeAgo";
import { AdminLoading, AdminPageState } from "./admin/AdminLoading";
import { SegmentedBar } from "./admin/charts";
import "./admin/AdminPage.css";

const STATUS_COPY = {
  loading: "Loading pending names…",
  empty: "Queue's clear. Nothing waiting for review.",
};

const displayAuthor = (author) => author?.trim() || "Anonymous";

function shortAccount(id) {
  if (!id) return "";
  const str = String(id);
  return str.length > 8 ? `…${str.slice(-4)}` : str;
}

export default function ReviewPage() {
  const { user, ready, online, isAdmin } = useAuth();
  const [queue, setQueue] = useState({ status: "loading", rows: [], error: null });
  const [wall, setWall] = useState({ status: "loading", rows: [], error: null });
  const [order, setOrder] = useState("oldest");
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState(null);
  const [sessionStats, setSessionStats] = useState({ approved: 0, rejected: 0 });
  const [confirmReject, setConfirmReject] = useState(null);
  const dialogRef = useRef(null);
  const queueSeq = useRef(0);
  const wallSeq = useRef(0);

  const loadQueue = useCallback(async () => {
    const id = ++queueSeq.current;
    setQueue((current) => ({ ...current, status: "loading", error: null }));
    try {
      const { data, error: rpcError } = await supabase.rpc("get_borg_review_queue");
      if (id !== queueSeq.current) return;
      if (rpcError) {
        setQueue((current) => ({
          ...current,
          status: "error",
          error: rpcError.message || "Couldn't load the review queue.",
        }));
      } else {
        setQueue({ status: "ready", rows: Array.isArray(data) ? data : [], error: null });
      }
    } catch (err) {
      if (id !== queueSeq.current) return;
      setQueue((current) => ({
        ...current,
        status: "error",
        error: err?.message || "Couldn't load the review queue.",
      }));
    }
  }, []);

  const loadWall = useCallback(async () => {
    const id = ++wallSeq.current;
    setWall((current) => ({ ...current, status: "loading", error: null }));
    try {
      const { data, error: wallErr } = await supabase.rpc("get_borg_wall");
      if (id !== wallSeq.current) return;
      if (wallErr) {
        setWall((current) => ({
          ...current,
          status: "error",
          error: wallErr.message || "Couldn't load recent approvals.",
        }));
      } else {
        const rows = Array.isArray(data) ? data.filter((row) => row.status === "approved").slice(0, 6) : [];
        setWall({ status: "ready", rows, error: null });
      }
    } catch (err) {
      if (id !== wallSeq.current) return;
      setWall((current) => ({
        ...current,
        status: "error",
        error: err?.message || "Couldn't load recent approvals.",
      }));
    }
  }, []);

  useEffect(() => {
    if (!isAdmin) return undefined;
    loadQueue();
    loadWall();
    return () => {
      queueSeq.current += 1;
      wallSeq.current += 1;
    };
  }, [isAdmin, loadQueue, loadWall]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (confirmReject && !dialog.open) dialog.showModal();
    else if (!confirmReject && dialog.open) dialog.close();
  }, [confirmReject]);

  const sortedRows = useMemo(() => {
    const list = [...queue.rows];
    list.sort((a, b) => {
      const diff = Date.parse(a.created_at) - Date.parse(b.created_at);
      return order === "oldest" ? diff : -diff;
    });
    return list;
  }, [queue.rows, order]);

  if (!online) return <Navigate to="/" replace />;
  if (!ready || isAdmin === null) return <AdminLoading label="Checking access…" />;
  if (!user) return <Navigate to="/login" state={{ from: "/review" }} replace />;
  if (!isAdmin) return <Navigate to="/" replace />;

  const review = async (row, approve) => {
    setBusyId(row.id);
    setError(null);
    try {
      const { error: rpcError } = await supabase.rpc("review_borg_submission", {
        p_id: row.id,
        p_approve: approve,
      });
      if (rpcError) {
        setError(rpcError.code === "P0001" ? rpcError.message : "Couldn't save that review. Try again.");
        return;
      }
      setQueue((current) => ({ ...current, rows: current.rows.filter((item) => item.id !== row.id) }));
      setSessionStats((current) => ({
        approved: current.approved + (approve ? 1 : 0),
        rejected: current.rejected + (approve ? 0 : 1),
      }));
      if (approve) {
        setWall((current) => ({
          ...current,
          status: current.status === "error" ? current.status : "ready",
          rows: [
            { id: row.id, name: row.name, author: displayAuthor(row.author), status: "approved", likes: 0 },
            ...current.rows.slice(0, 5),
          ],
        }));
      }
    } catch (err) {
      setError(err?.message || "Couldn't save that review. Try again.");
    } finally {
      setBusyId(null);
      setConfirmReject(null);
    }
  };

  const status = queue.status === "ready" && queue.rows.length === 0 ? "empty" : queue.status;
  const reviewedCount = sessionStats.approved + sessionStats.rejected;
  const totalSession = reviewedCount + queue.rows.length;
  const progressPct = totalSession > 0 ? Math.round((reviewedCount / totalSession) * 100) : 100;

  return (
    <AdminShell
      active="review"
      title="Review queue"
      subtitle="Approved names go straight to the community wall."
      pendingCount={queue.rows.length}
    >
      <div className="dash-section-bar">
        <div className="dash-section-title-group">
          <h2 className="dash-section-title">Pending names</h2>
          <span className="dash-count-pill">{queue.rows.length}</span>
        </div>
        <select
          className="dash-select"
          value={order}
          aria-label="Sort pending submissions"
          onChange={(event) => setOrder(event.target.value)}
        >
          <option value="oldest">Oldest first</option>
          <option value="newest">Newest first</option>
        </select>
      </div>

      {error && (
        <div className="dash-banner is-error" role="alert">
          <span>{error}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      )}

      <div className="review-layout">
        <section className="dash-panel review-card">
          {status === "ready" ? (
            <ol className="review-list">
              {sortedRows.map((row, index) => {
                const author = displayAuthor(row.author);
                return (
                  <li className={`review-row${index === 0 ? " is-first" : ""}`} key={row.id}>
                    <span className="dash-avatar" aria-hidden="true">
                      {author.charAt(0).toUpperCase()}
                    </span>
                    <div className="review-row-body">
                      <p className="review-row-name">{row.name}</p>
                      <p className="review-row-author">{author}</p>
                      <p className="review-row-account">Account {shortAccount(row.user_id)}</p>
                    </div>
                    <span className="review-row-time">{timeAgo(row.created_at)}</span>
                    <div className="review-row-actions">
                      <button
                        type="button"
                        className="btn btn-danger-outline btn-sm"
                        disabled={busyId !== null}
                        onClick={() => setConfirmReject(row)}
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={busyId !== null}
                        onClick={() => review(row, true)}
                      >
                        ✓ Approve
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : status === "loading" ? (
            <AdminLoading inline label={STATUS_COPY.loading} />
          ) : status === "error" ? (
            <AdminPageState page="review queue" status="error" error={queue.error} onRetry={loadQueue} />
          ) : (
            <p className="board-status" role="status">
              {STATUS_COPY.empty}
            </p>
          )}
        </section>

        <aside className="review-sidebar">
          <div className="dash-kpi-hero">
            <TroubleMark className="dash-kpi-watermark" size={120} />
            <div className="dash-kpi-top">
              <p className="dash-kpi-hero-label">Reviewed this session</p>
              <span className="dash-kpi-scrub-tag">{progressPct}%</span>
            </div>
            <p className="dash-kpi-hero-value">
              {reviewedCount} of {totalSession}
            </p>
            <div className="review-progress-led">
              <SegmentedBar
                variant="led"
                value={progressPct}
                max={100}
                segments={18}
                inverted
                label={`${progressPct}% of session reviewed`}
              />
            </div>
            <p className="dash-kpi-hero-sub">
              {sessionStats.approved} approved · {sessionStats.rejected} rejected · {queue.rows.length} left
            </p>
          </div>

          <section className="dash-panel">
            <header className="dash-panel-head">
              <div>
                <h3 className="dash-panel-title">Community wall</h3>
                <p className="dash-panel-sub">Most recent approvals</p>
              </div>
            </header>

            {wall.status === "error" ? (
              <div className="dash-banner is-error" role="alert">
                <span>Couldn&apos;t load recent approvals ({wall.error}).</span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={loadWall}>
                  Retry
                </button>
              </div>
            ) : wall.status === "loading" && wall.rows.length === 0 ? (
              <AdminLoading inline label="Loading recent approvals…" />
            ) : wall.rows.length > 0 ? (
              <ol className="review-wall-list">
                {wall.rows.map((row) => (
                  <li key={row.id} className="review-wall-item">
                    <div>
                      <p className="review-wall-name">{row.name}</p>
                      <p className="review-wall-by">{displayAuthor(row.author)}</p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="dash-empty">No recent approvals yet.</p>
            )}

            <Link to="/admin?tab=borgs" className="review-library-link">
              Open BORG library →
            </Link>
          </section>
        </aside>
      </div>

      {/* Reject confirmation modal matching Admin Redesign v2 */}
      <dialog
        ref={dialogRef}
        className="bwu-dialog"
        onCancel={(event) => {
          event.preventDefault();
          setConfirmReject(null);
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) setConfirmReject(null);
        }}
      >
        {confirmReject && (
          <div className="bwu-modal-card">
            <div className="bwu-modal-head">
              <div>
                <p className="bwu-modal-eyebrow is-danger">Review queue</p>
                <h2 className="bwu-modal-title">Reject this submission?</h2>
              </div>
              <button
                type="button"
                className="bwu-modal-close"
                aria-label="Close"
                onClick={() => setConfirmReject(null)}
              >
                ×
              </button>
            </div>
            <div className="bwu-modal-body">
              <p>This name will leave the queue without appearing on the wall.</p>
              <div className="bwu-modal-box">
                <div className="review-modal-row">
                  <span className="dash-avatar" aria-hidden="true">
                    {displayAuthor(confirmReject.author).charAt(0).toUpperCase()}
                  </span>
                  <div>
                    <p className="review-row-name">{confirmReject.name}</p>
                    <p className="review-row-account">
                      {displayAuthor(confirmReject.author)} · Account {shortAccount(confirmReject.user_id)}
                    </p>
                    <p className="review-row-account">Submitted {timeAgo(confirmReject.created_at)}</p>
                  </div>
                </div>
              </div>
            </div>
            <div className="bwu-modal-actions">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setConfirmReject(null)}
              >
                Keep pending
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={busyId !== null}
                onClick={() => review(confirmReject, false)}
              >
                Reject name
              </button>
            </div>
          </div>
        )}
      </dialog>
    </AdminShell>
  );
}
