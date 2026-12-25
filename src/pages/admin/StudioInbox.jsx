import React, { useEffect, useMemo, useRef, useState } from "react";
import ThumbIcon from "../../components/ThumbIcon";
import { timeAgo } from "../../lib/timeAgo";
import { fmt, fmtDateTime } from "./metrics";
import * as api from "./studioApi";

const QUICK_BAD_REASONS = [
  "Weak swap",
  "Not funny",
  "Obscure",
  "Off-brand",
  "Too close to existing",
];

const ORIGIN_META = {
  harvest: {
    label: "Member harvest",
    title: "Unused clean swap captured from a member's BORG AI roll (0 extra GPU)",
  },
  slipstream: {
    label: "Warm slipstream",
    title: "Generated on the already-warm GPU right after a member's roll while idle",
  },
  nightly: {
    label: "Scheduled burst",
    title: "Generated during a passive scheduled burst or manual top-up while no members were rolling",
  },
};

const TOPIC_MODES = [
  { key: "roam", label: "Roam" },
  { key: "mix", label: "Mix (50/50)" },
  { key: "focus", label: "Focus only" },
];

const STALE_FOCUS_DAYS = 14;

function focusAgeDays(iso) {
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return 0;
  return Math.floor((Date.now() - parsed) / (24 * 60 * 60 * 1000));
}

function CandidateBadges({ item }) {
  const origin = ORIGIN_META[item.origin] ?? { label: item.origin, title: "" };
  const sourceLabel = item.source === "code" ? "Code swap" : "AI swap";
  const contextLabel = item.theme
    ? item.origin === "harvest"
      ? `Member theme: ${item.theme}`
      : `Focus: ${item.theme}`
    : item.topic
      ? `Topic: ${item.topic}`
      : null;

  return (
    <div className="inbox-badges">
      <span className={`studio-source is-${item.source}`}>{sourceLabel}</span>
      <span className={`inbox-pill is-origin-${item.origin}`} title={origin.title}>
        {origin.label}
      </span>
      {contextLabel && <span className="inbox-pill is-context">{contextLabel}</span>}
      {item.prompt_version != null && (
        <span className="inbox-pill is-meta">v{item.prompt_version}</span>
      )}
      {item.swap_score > 0 && (
        <span className="inbox-pill is-meta" title="Phonetic swap quality score (out of 8)">
          Score {item.swap_score}/8
        </span>
      )}
    </div>
  );
}

function PassiveSettingsDrawer({
  config,
  stats,
  pendingCount,
  onSave,
  onClearInbox,
  onTriggerBurst,
  bursting,
  onClose,
}) {
  const [draft, setDraft] = useState(() => ({
    slipstream_enabled: config?.slipstream_enabled ?? true,
    nightly_enabled: config?.nightly_enabled ?? true,
    inbox_cap: config?.inbox_cap ?? 40,
    min_swap_score: config?.min_swap_score ?? 4,
    slipstream_cooldown_min: config?.slipstream_cooldown_min ?? 3,
    nightly_max_batches: config?.nightly_max_batches ?? 5,
    topic_mode: config?.topic_mode ?? "roam",
    focus_themes: Array.isArray(config?.focus_themes) ? config.focus_themes : [],
  }));
  const [themeInput, setThemeInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [error, setError] = useState(null);
  const [savedMsg, setSavedMsg] = useState(null);

  useEffect(() => {
    if (!config) return;
    setDraft({
      slipstream_enabled: config.slipstream_enabled,
      nightly_enabled: config.nightly_enabled,
      inbox_cap: config.inbox_cap,
      min_swap_score: config.min_swap_score,
      slipstream_cooldown_min: config.slipstream_cooldown_min,
      nightly_max_batches: config.nightly_max_batches,
      topic_mode: config.topic_mode,
      focus_themes: Array.isArray(config.focus_themes) ? config.focus_themes : [],
    });
  }, [config]);

  const addFocusTheme = () => {
    const clean = themeInput.trim().replace(/\s+/g, " ").slice(0, 60);
    if (!clean) return;
    if (draft.focus_themes.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setThemeInput("");
      return;
    }
    if (draft.focus_themes.length >= 10) return;
    const nextThemes = [...draft.focus_themes, clean];
    setDraft((cur) => ({
      ...cur,
      focus_themes: nextThemes,
      topic_mode: cur.topic_mode === "roam" ? "mix" : cur.topic_mode,
    }));
    setThemeInput("");
    setSavedMsg(null);
  };

  const removeFocusTheme = (target) => {
    setDraft((cur) => {
      const nextThemes = cur.focus_themes.filter((t) => t !== target);
      return {
        ...cur,
        focus_themes: nextThemes,
        topic_mode: nextThemes.length === 0 && cur.topic_mode !== "roam" ? "roam" : cur.topic_mode,
      };
    });
    setSavedMsg(null);
  };

  const handleSave = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      await onSave(draft);
      setSavedMsg("Passive settings saved.");
    } catch (failure) {
      setError(failure.message || "Couldn't save passive settings.");
    }
    setSaving(false);
  };

  const handleClear = async () => {
    setClearing(true);
    setError(null);
    try {
      await onClearInbox();
      setConfirmClear(false);
    } catch (failure) {
      setError(failure.message || "Couldn't clear inbox.");
    }
    setClearing(false);
  };

  const ageDays = draft.focus_themes.length > 0 ? focusAgeDays(config?.focus_updated_at) : 0;

  return (
    <form className="inbox-settings" onSubmit={handleSave}>
      <div className="inbox-settings-head">
        <div>
          <h3 className="inbox-settings-title">Passive generation settings</h3>
          <p className="dash-note">
            Generates with your live prompt version only when members aren&apos;t rolling.
          </p>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
          Close
        </button>
      </div>

      <div className="inbox-settings-grid">
        <div className="inbox-settings-col">
          <p className="inbox-settings-kicker">Supply sources</p>

          <div className="inbox-setting-row">
            <div className="inbox-setting-copy">
              <span className="inbox-setting-label">
                Leftover harvesting <span className="inbox-always-on">Always on</span>
              </span>
              <span className="dash-note">
                Saves unused clean swaps from every member roll (0 extra GPU, 0 delay).
              </span>
            </div>
          </div>

          <div className="inbox-setting-row">
            <button
              id="passive-slipstream"
              type="button"
              role="switch"
              className="studio-switch"
              aria-checked={draft.slipstream_enabled}
              onClick={() => {
                setDraft((c) => ({ ...c, slipstream_enabled: !c.slipstream_enabled }));
                setSavedMsg(null);
              }}
            />
            <div className="inbox-setting-copy">
              <label htmlFor="passive-slipstream" className="inbox-setting-label">
                Warm-tail slipstream
              </label>
              <span className="dash-note">
                Rides the warm GPU for 1 quick batch after a member roll finishes when nobody else is waiting.
                {config?.last_slipstream_at && (
                  <>
                    {" "}
                    Last:{" "}
                    <time dateTime={config.last_slipstream_at} title={fmtDateTime(config.last_slipstream_at)}>
                      {timeAgo(config.last_slipstream_at)}
                    </time>
                    .
                  </>
                )}
              </span>
            </div>
          </div>

          <div className="inbox-setting-row">
            <button
              id="passive-nightly"
              type="button"
              role="switch"
              className="studio-switch"
              aria-checked={draft.nightly_enabled}
              onClick={() => {
                setDraft((c) => ({ ...c, nightly_enabled: !c.nightly_enabled }));
                setSavedMsg(null);
              }}
            />
            <div className="inbox-setting-copy">
              <label htmlFor="passive-nightly" className="inbox-setting-label">
                Scheduled passive bursts
              </label>
              <span className="dash-note">
                Checks every 4 hours when the inbox is below cap; skips with 0 GPU calls when full and yields immediately to members.
                {config?.last_nightly_at && (
                  <>
                    {" "}
                    Last:{" "}
                    <time dateTime={config.last_nightly_at} title={fmtDateTime(config.last_nightly_at)}>
                      {timeAgo(config.last_nightly_at)}
                    </time>
                    {typeof config.last_nightly_added === "number" ? ` (+${fmt(config.last_nightly_added)})` : ""}.
                  </>
                )}
              </span>
            </div>
          </div>

          <div className="inbox-setting-numbers">
            <label className="studio-field">
              <span>Inbox cap</span>
              <input
                type="number"
                className="studio-input studio-number"
                min={10}
                max={150}
                value={draft.inbox_cap}
                onChange={(e) => {
                  setDraft((c) => ({ ...c, inbox_cap: Number(e.target.value) || 40 }));
                  setSavedMsg(null);
                }}
              />
            </label>
            <label className="studio-field">
              <span>Min swap score</span>
              <select
                className="studio-input"
                value={draft.min_swap_score}
                onChange={(e) => {
                  setDraft((c) => ({ ...c, min_swap_score: Number(e.target.value) }));
                  setSavedMsg(null);
                }}
              >
                <option value={3}>3/8 (all clean swaps)</option>
                <option value={4}>4/8 (balanced — recommended)</option>
                <option value={6}>6/8 (strict)</option>
                <option value={8}>8/8 (top tier only)</option>
              </select>
            </label>
            <label className="studio-field">
              <span>Slipstream cooldown (min)</span>
              <input
                type="number"
                className="studio-input studio-number"
                min={1}
                max={120}
                value={draft.slipstream_cooldown_min}
                onChange={(e) => {
                  setDraft((c) => ({ ...c, slipstream_cooldown_min: Number(e.target.value) || 3 }));
                  setSavedMsg(null);
                }}
              />
            </label>
            <label className="studio-field">
              <span>Max batches per burst</span>
              <input
                type="number"
                className="studio-input studio-number"
                min={1}
                max={8}
                value={draft.nightly_max_batches}
                onChange={(e) => {
                  setDraft((c) => ({ ...c, nightly_max_batches: Number(e.target.value) || 5 }));
                  setSavedMsg(null);
                }}
              />
            </label>
          </div>

          {stats && (
            <p className="dash-note inbox-stats-line">
              Last 7 days: <b>{fmt(stats.harvested_7d ?? 0)}</b> harvested ·{" "}
              <b>{fmt(stats.slipstream_7d ?? 0)}</b> slipstream ·{" "}
              <b>{fmt(stats.nightly_7d ?? 0)}</b> nightly ·{" "}
              <b>{fmt(stats.approved_7d ?? 0)}</b> added to board
            </p>
          )}
        </div>

        <div className="inbox-settings-col">
          <p className="inbox-settings-kicker">Topic steering &amp; seasonal focus</p>

          <div className="dash-seg" role="group" aria-label="Passive topic mode">
            {TOPIC_MODES.map((opt) => (
              <button
                key={opt.key}
                type="button"
                className={draft.topic_mode === opt.key ? "is-active" : ""}
                aria-pressed={draft.topic_mode === opt.key}
                disabled={opt.key !== "roam" && draft.focus_themes.length === 0}
                onClick={() => {
                  setDraft((c) => ({ ...c, topic_mode: opt.key }));
                  setSavedMsg(null);
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <p className="dash-note">
            {draft.topic_mode === "roam"
              ? "Cycles broadly across all built-in topics so you get a wide mix."
              : draft.topic_mode === "mix"
                ? "Splits passive batches 50/50 between roaming topics and your focus themes below."
                : "Targets only your focus themes below until you switch back."}
          </p>

          <div className="inbox-focus-input-row">
            <input
              type="text"
              className="studio-input"
              maxLength={60}
              value={themeInput}
              placeholder="Add seasonal or custom theme (e.g. March Madness, 90s cartoons)…"
              onChange={(e) => setThemeInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addFocusTheme();
                }
              }}
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={!themeInput.trim() || draft.focus_themes.length >= 10}
              onClick={addFocusTheme}
            >
              Add
            </button>
          </div>

          {draft.focus_themes.length > 0 ? (
            <div className="inbox-focus-chips">
              {draft.focus_themes.map((t) => (
                <span key={t} className="inbox-focus-chip">
                  <span>{t}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${t}`}
                    onClick={() => removeFocusTheme(t)}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <p className="dash-note">No focus themes set — passive batches roam across all topics.</p>
          )}

          {ageDays >= STALE_FOCUS_DAYS && (
            <p className="inbox-stale-note">
              Focus themes were last updated {ageDays} days ago — still in season?
            </p>
          )}
        </div>
      </div>

      {error && (
        <p className="studio-row-error" role="alert">
          {error}
        </p>
      )}
      {savedMsg && (
        <p className="dash-note studio-cook-status" role="status">
          {savedMsg}
        </p>
      )}

      <div className="inbox-settings-foot">
        <div className="inbox-settings-foot-left">
          <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
            {saving ? "Saving…" : "Save settings"}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={bursting}
            onClick={onTriggerBurst}
          >
            {bursting ? "Running top-up…" : "Run top-up now"}
          </button>
        </div>

        {pendingCount > 0 && (
          <div className="inbox-settings-foot-right">
            {confirmClear ? (
              <>
                <span className="dash-note">Dismiss all {fmt(pendingCount)} waiting?</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={clearing}
                  onClick={() => setConfirmClear(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  disabled={clearing}
                  onClick={handleClear}
                >
                  {clearing ? "Clearing…" : "Yes, clear"}
                </button>
              </>
            ) : (
              <button
                type="button"
                className="studio-link"
                onClick={() => setConfirmClear(true)}
              >
                Clear inbox ({fmt(pendingCount)})
              </button>
            )}
          </div>
        )}
      </div>
    </form>
  );
}

export default function StudioInbox({
  isActive,
  inbox,
  loading,
  error,
  exampleKeys,
  onRefresh,
  onDecide,
  onUndo,
  onSaveConfig,
  onClearInbox,
  onTriggerBurst,
  onSwitchToPlayground,
}) {
  const [view, setView] = useState("deck"); // "deck" | "list"
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [openDrawer, setOpenDrawer] = useState(null); // null | "fix" | "bad"
  const [fixedName, setFixedName] = useState("");
  const [reason, setReason] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [undoEntry, setUndoEntry] = useState(null);
  const [undoing, setUndoing] = useState(false);
  const [bursting, setBursting] = useState(false);
  const [burstProgress, setBurstProgress] = useState(null);
  const [burstNotice, setBurstNotice] = useState(null);
  const [session, setSession] = useState({ approved: 0, passed: 0, fixed: 0, bad: 0 });
  const [listOpen, setListOpen] = useState(null); // { id, kind } for inline list fix/bad

  const fixInputRef = useRef(null);
  const reasonInputRef = useRef(null);
  const burstStopRef = useRef(false);

  const items = useMemo(() => inbox?.items ?? [], [inbox?.items]);
  const pendingCount = inbox?.pendingCount ?? items.length;
  const config = inbox?.config ?? null;
  const current = items[0] ?? null;
  const upNext = items.slice(1, 3);
  const currentStarred = current ? exampleKeys.has(api.nameKey(current.name)) : false;

  // Reset inline form whenever the top card changes.
  useEffect(() => {
    setOpenDrawer(null);
    setActionError(null);
    setFixedName(current?.name ?? "");
    setReason("");
  }, [current?.id, current?.name]);

  useEffect(() => {
    if (openDrawer === "fix") fixInputRef.current?.focus();
    else if (openDrawer === "bad") reasonInputRef.current?.focus();
  }, [openDrawer]);

  const performDecision = async (item, { action, reason: r = "", fixedName: fx = "", star = false }) => {
    if (!item || busyId != null) return;
    setBusyId(item.id);
    setActionError(null);
    try {
      const res = await onDecide(item, { action, reason: r, fixedName: fx, star });
      setOpenDrawer(null);
      setListOpen(null);
      setSession((s) => ({
        approved: s.approved + (action === "approve" ? 1 : 0),
        passed: s.passed + (action === "pass" ? 1 : 0),
        fixed: s.fixed + (action === "fixed" ? 1 : 0),
        bad: s.bad + (action === "bad" ? 1 : 0),
      }));
      const summary =
        action === "approve"
          ? star
            ? `Approved & starred “${item.name}” → added to board`
            : `Approved “${item.name}” → added to board`
          : action === "fixed"
            ? `Fixed to “${fx.trim()}” → added to board`
            : action === "bad"
              ? `Flagged “${item.name}” as bad (${r.trim()})`
              : `Passed “${item.name}”`;
      setUndoEntry({ id: item.id, action, summary, ratingId: res?.rating?.id ?? null });
    } catch (failure) {
      setActionError(failure.message || "Couldn't save decision.");
    }
    setBusyId(null);
  };

  const handleUndo = async () => {
    if (!undoEntry || undoing) return;
    setUndoing(true);
    setActionError(null);
    try {
      await onUndo(undoEntry.id);
      setSession((s) => ({
        approved: Math.max(0, s.approved - (undoEntry.action === "approve" ? 1 : 0)),
        passed: Math.max(0, s.passed - (undoEntry.action === "pass" ? 1 : 0)),
        fixed: Math.max(0, s.fixed - (undoEntry.action === "fixed" ? 1 : 0)),
        bad: Math.max(0, s.bad - (undoEntry.action === "bad" ? 1 : 0)),
      }));
      setUndoEntry(null);
    } catch (failure) {
      setActionError(failure.message || "Couldn't undo.");
    }
    setUndoing(false);
  };

  const handleTriggerBurst = async () => {
    if (bursting) return;
    const totalSteps = Math.max(1, Math.min(config?.nightly_max_batches ?? 4, 5));
    burstStopRef.current = false;
    setBursting(true);
    setBurstNotice(null);
    setActionError(null);

    let totalAdded = 0;
    let totalDrafts = 0;
    let totalSwaps = 0;
    let totalLowScore = 0;
    let ranSteps = 0;
    let stopReason = null;
    let errorMsg = null;

    try {
      for (let step = 1; step <= totalSteps; step++) {
        if (burstStopRef.current) {
          stopReason = "stopped";
          break;
        }
        setBurstProgress({ step, total: totalSteps, added: totalAdded });
        const res = await onTriggerBurst({ maxBatches: 1 });
        if (res?.status === "skipped") {
          stopReason = res.reason;
          break;
        }
        ranSteps += res?.batches ?? 1;
        totalAdded += res?.added ?? 0;
        totalDrafts += res?.drafts ?? 0;
        totalSwaps += res?.swaps ?? 0;
        totalLowScore += res?.dropped_low_score ?? 0;

        if (res?.yielded) {
          stopReason = "yielded";
          break;
        }
        if (res?.status === "error") {
          errorMsg = res.error || "Passive top-up couldn't reach the model server.";
          break;
        }
      }

      if (stopReason === "members_busy") {
        setBurstNotice({
          tone: "quiet",
          text:
            totalAdded > 0
              ? `Added ${fmt(totalAdded)} new ${totalAdded === 1 ? "candidate" : "candidates"}, then paused for a live member roll.`
              : "Skipped — a member is rolling BORG AI right now.",
        });
      } else if (stopReason === "inbox_full") {
        setBurstNotice({
          tone: "ok",
          text:
            totalAdded > 0
              ? `Added ${fmt(totalAdded)} fresh ${totalAdded === 1 ? "candidate" : "candidates"} — inbox reached your cap.`
              : "Inbox is already at your cap.",
        });
      } else if (stopReason === "yielded") {
        setBurstNotice({
          tone: "quiet",
          text:
            totalAdded > 0
              ? `Added ${fmt(totalAdded)} new ${totalAdded === 1 ? "candidate" : "candidates"}, then yielded to a live member roll.`
              : "Yielded immediately to a live member roll.",
        });
      } else if (errorMsg && totalAdded === 0) {
        setBurstNotice({ tone: "error", text: errorMsg });
      } else if (totalAdded > 0) {
        const extra =
          totalLowScore > 0 ? ` (${fmt(totalLowScore)} filtered below min swap score)` : "";
        setBurstNotice({
          tone: "ok",
          text: `Top-up added ${fmt(totalAdded)} fresh ${totalAdded === 1 ? "candidate" : "candidates"} across ${fmt(ranSteps)} ${ranSteps === 1 ? "batch" : "batches"}${extra}.`,
        });
      } else {
        const detail =
          totalDrafts > 0
            ? ` (${fmt(totalDrafts)} model lines read · ${fmt(totalSwaps)} fresh swaps · ${fmt(totalLowScore)} below min score ${config?.min_swap_score ?? 4}/8)`
            : "";
        setBurstNotice({
          tone: "quiet",
          text: `Top-up finished ${fmt(ranSteps)} ${ranSteps === 1 ? "batch" : "batches"}, but no new candidates passed the duplicate & score gates${detail}.`,
        });
      }
    } catch (failure) {
      setBurstNotice({ tone: "error", text: failure.message || "Top-up failed." });
    }
    setBurstProgress(null);
    setBursting(false);
  };

  // Rapid-fire keyboard shortcuts for Deck view.
  const keyHandlerRef = useRef(null);
  keyHandlerRef.current = (event) => {
    if (!isActive || view !== "deck") return;
    const el = event.target;
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)) return;

    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (key === "z" && undoEntry && !undoing) {
      event.preventDefault();
      handleUndo();
      return;
    }
    if (!current || busyId != null) return;

    switch (key) {
      case "1":
      case "ArrowRight":
        event.preventDefault();
        performDecision(current, { action: "approve" });
        break;
      case "x":
      case "ArrowLeft":
      case " ":
        event.preventDefault();
        performDecision(current, { action: "pass" });
        break;
      case "s":
        event.preventDefault();
        performDecision(current, { action: "approve", star: true });
        break;
      case "3":
        event.preventDefault();
        setFixedName(current.name);
        setReason("");
        setOpenDrawer((cur) => (cur === "fix" ? null : "fix"));
        break;
      case "2":
        event.preventDefault();
        setReason("");
        setOpenDrawer((cur) => (cur === "bad" ? null : "bad"));
        break;
      case "Escape":
        if (openDrawer) {
          event.preventDefault();
          setOpenDrawer(null);
        }
        break;
      default:
        break;
    }
  };

  useEffect(() => {
    const listener = (event) => keyHandlerRef.current?.(event);
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, []);

  const canSaveFix =
    current &&
    fixedName.trim().length > 0 &&
    api.nameKey(fixedName.trim()) !== api.nameKey(current.name);

  const passiveActive = Boolean(config?.slipstream_enabled || config?.nightly_enabled);
  const sessionAdded = session.approved + session.fixed;

  return (
    <div className="inbox">
      <div className="inbox-bar">
        <div className="inbox-bar-left">
          <p className="inbox-count">
            <b>{fmt(pendingCount)}</b> waiting
            {config?.inbox_cap ? <span className="inbox-cap"> / {fmt(config.inbox_cap)} cap</span> : null}
          </p>
          {(sessionAdded > 0 || session.passed > 0 || session.bad > 0) && (
            <p className="studio-tally inbox-session-tally">
              <span className="is-good">
                <b>+{fmt(sessionAdded)}</b> to board
              </span>
              {session.passed > 0 && (
                <span>
                  <b>{fmt(session.passed)}</b> passed
                </span>
              )}
              {session.bad > 0 && (
                <span className="is-bad">
                  <b>{fmt(session.bad)}</b> bad
                </span>
              )}
            </p>
          )}
        </div>

        <div className="inbox-bar-right">
          <div className="dash-seg" role="group" aria-label="Inbox layout">
            <button
              type="button"
              className={view === "deck" ? "is-active" : ""}
              aria-pressed={view === "deck"}
              onClick={() => setView("deck")}
            >
              Deck
            </button>
            <button
              type="button"
              className={view === "list" ? "is-active" : ""}
              aria-pressed={view === "list"}
              onClick={() => setView("list")}
            >
              List
            </button>
          </div>

          <button
            type="button"
            className={`btn btn-secondary btn-sm inbox-settings-btn${settingsOpen ? " is-open" : ""}`}
            aria-expanded={settingsOpen}
            onClick={() => setSettingsOpen((o) => !o)}
          >
            {passiveActive && <span className="inbox-live-dot" aria-hidden="true" />}
            Passive settings
          </button>

          {bursting ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                burstStopRef.current = true;
              }}
            >
              Stop ({burstProgress ? `${burstProgress.step}/${burstProgress.total}` : "…"})
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={config?.inbox_cap != null && pendingCount >= config.inbox_cap}
              onClick={handleTriggerBurst}
              title={
                config?.inbox_cap != null && pendingCount >= config.inbox_cap
                  ? "Inbox is at your cap"
                  : "Cook fresh low-priority batches into the inbox (yields to members)"
              }
            >
              Top up
            </button>
          )}

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={loading}
            onClick={onRefresh}
            title="Refresh inbox"
          >
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </div>

      {bursting && burstProgress && (
        <div className="dash-banner is-quiet" role="status">
          <span>
            Cooking batch {burstProgress.step} of {burstProgress.total}
            {burstProgress.added > 0 ? ` · +${fmt(burstProgress.added)} added so far` : ""} — cards stream in as each batch finishes; safe to triage now.
          </span>
        </div>
      )}

      {settingsOpen && (
        <PassiveSettingsDrawer
          config={config}
          stats={inbox?.stats}
          pendingCount={pendingCount}
          onSave={onSaveConfig}
          onClearInbox={onClearInbox}
          onTriggerBurst={handleTriggerBurst}
          bursting={bursting}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {burstNotice && (
        <div
          className={`dash-banner ${burstNotice.tone === "error" ? "is-error" : "is-quiet"}`}
          role="status"
        >
          <span>{burstNotice.text}</span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setBurstNotice(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <p className="dash-banner is-error" role="alert">
          Couldn&apos;t load the passive inbox: {error}
        </p>
      )}

      {undoEntry && (
        <div className="inbox-undo" role="status">
          <span>{undoEntry.summary}</span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={undoing}
            onClick={handleUndo}
          >
            {undoing ? "Undoing…" : "Undo (Z)"}
          </button>
        </div>
      )}

      {actionError && (
        <p className="dash-banner is-error" role="alert">
          {actionError}
        </p>
      )}

      {items.length === 0 ? (
        <div className="inbox-empty">
          <h3>Inbox clear</h3>
          <p className="dash-note">
            New candidates arrive passively from member roll leftovers
            {config?.slipstream_enabled ? ", warm-tail slipstream" : ""}
            {config?.nightly_enabled ? ", and scheduled passive bursts (every 4 hours)" : ""}
            {config?.topic_mode === "focus" && config.focus_themes?.length
              ? ` (focusing on ${config.focus_themes.join(", ")})`
              : config?.topic_mode === "mix" && config.focus_themes?.length
                ? ` (50/50 roam + ${config.focus_themes.join(", ")})`
                : " (roaming all topics)"}
            .
          </p>
          <div className="inbox-empty-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={bursting}
              onClick={handleTriggerBurst}
            >
              {bursting ? "Running top-up…" : "Run top-up now"}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onSwitchToPlayground}
            >
              Generate manually
            </button>
          </div>
        </div>
      ) : view === "deck" ? (
        <>
          <div className="studio-keys">
            <span className="studio-keys-title">Keys</span>
            <span>
              <kbd>1</kbd> / <kbd>→</kbd> approve
            </span>
            <span>
              <kbd>X</kbd> / <kbd>←</kbd> pass
            </span>
            <span>
              <kbd>3</kbd> fix
            </span>
            <span>
              <kbd>S</kbd> approve &amp; star
            </span>
            <span>
              <kbd>2</kbd> flag bad
            </span>
            <span>
              <kbd>Z</kbd> undo
            </span>
          </div>

          <div className="inbox-deck">
            <article className="inbox-card" aria-busy={busyId === current.id}>
              <header className="inbox-card-head">
                <CandidateBadges item={current} />
                <span className="inbox-card-pos">
                  1 of {fmt(pendingCount)} ·{" "}
                  <time dateTime={current.created_at} title={fmtDateTime(current.created_at)}>
                    {timeAgo(current.created_at)}
                  </time>
                </span>
              </header>

              <div className="inbox-card-body">
                <p className="inbox-card-original">{current.original}</p>
                <p className="inbox-card-name">{current.name}</p>
              </div>

              <div className="inbox-actions">
                <button
                  type="button"
                  className="btn btn-secondary inbox-btn-pass"
                  disabled={busyId != null}
                  onClick={() => performDecision(current, { action: "pass" })}
                >
                  Pass <kbd>X</kbd>
                </button>
                <button
                  type="button"
                  className={`btn btn-secondary inbox-btn-fix${openDrawer === "fix" ? " is-active" : ""}`}
                  aria-expanded={openDrawer === "fix"}
                  disabled={busyId != null}
                  onClick={() => {
                    setFixedName(current.name);
                    setReason("");
                    setOpenDrawer((cur) => (cur === "fix" ? null : "fix"));
                  }}
                >
                  Fix <kbd>3</kbd>
                </button>
                <button
                  type="button"
                  className="btn btn-primary inbox-btn-approve"
                  disabled={busyId != null}
                  onClick={() => performDecision(current, { action: "approve" })}
                >
                  Approve <kbd>1</kbd>
                </button>

                <span className="inbox-actions-divider" aria-hidden="true" />

                <button
                  type="button"
                  className="studio-verdict is-star"
                  aria-label="Approve and add to example pool"
                  title={currentStarred ? "Already in example pool (still approves)" : "Approve & add to example pool (S)"}
                  disabled={busyId != null}
                  onClick={() => performDecision(current, { action: "approve", star: true })}
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill={currentStarred ? "currentColor" : "none"}
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m12 2 3.1 6.4 7 1-5.1 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5.1-5 7-1Z" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="studio-verdict is-bad"
                  aria-label="Flag bad"
                  aria-expanded={openDrawer === "bad"}
                  title="Flag as bad for prompt/LoRA stats (2)"
                  disabled={busyId != null}
                  onClick={() => {
                    setReason("");
                    setOpenDrawer((cur) => (cur === "bad" ? null : "bad"));
                  }}
                >
                  <ThumbIcon down filled={openDrawer === "bad"} />
                </button>
              </div>

              {openDrawer === "fix" && (
                <form
                  className="inbox-drawer"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (canSaveFix) {
                      performDecision(current, {
                        action: "fixed",
                        fixedName: fixedName.trim(),
                        reason: reason.trim(),
                      });
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.preventDefault();
                      setOpenDrawer(null);
                    }
                  }}
                >
                  <label className="studio-field">
                    <span>Fixed BORG name</span>
                    <input
                      ref={fixInputRef}
                      type="text"
                      className="studio-input"
                      value={fixedName}
                      onChange={(e) => setFixedName(e.target.value)}
                    />
                  </label>
                  <label className="studio-field">
                    <span>Note (optional)</span>
                    <input
                      type="text"
                      className="studio-input"
                      value={reason}
                      placeholder="Better syllable swap…"
                      onChange={(e) => setReason(e.target.value)}
                    />
                  </label>
                  <div className="studio-draft-actions">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setOpenDrawer(null)}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="btn btn-primary btn-sm"
                      disabled={!canSaveFix || busyId != null}
                    >
                      Save fix
                    </button>
                  </div>
                </form>
              )}

              {openDrawer === "bad" && (
                <div
                  className="inbox-drawer is-bad"
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.preventDefault();
                      setOpenDrawer(null);
                    }
                  }}
                >
                  <div className="inbox-bad-chips" role="group" aria-label="Quick bad reasons">
                    {QUICK_BAD_REASONS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        className="inbox-bad-chip"
                        disabled={busyId != null}
                        onClick={() => performDecision(current, { action: "bad", reason: chip })}
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                  <form
                    className="inbox-bad-custom"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (reason.trim()) {
                        performDecision(current, { action: "bad", reason: reason.trim() });
                      }
                    }}
                  >
                    <input
                      ref={reasonInputRef}
                      type="text"
                      className="studio-input"
                      value={reason}
                      placeholder="Or type a custom reason…"
                      onChange={(e) => setReason(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setOpenDrawer(null)}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="btn btn-danger btn-sm"
                      disabled={!reason.trim() || busyId != null}
                    >
                      Flag bad
                    </button>
                  </form>
                </div>
              )}
            </article>

            {upNext.length > 0 && (
              <div className="inbox-peek" aria-label="Up next">
                <span className="inbox-peek-label">Up next</span>
                <ul className="inbox-peek-list">
                  {upNext.map((item) => (
                    <li key={item.id}>
                      <b>{item.name}</b>
                      <span>{item.original}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </>
      ) : (
        <ol className="studio-results inbox-list">
          {items.map((item) => {
            const openForRow = listOpen?.id === item.id ? listOpen.kind : null;
            const rowStarred = exampleKeys.has(api.nameKey(item.name));
            const rowCanFix =
              openForRow === "fix" &&
              fixedName.trim().length > 0 &&
              api.nameKey(fixedName.trim()) !== api.nameKey(item.name);

            return (
              <li key={item.id} className="studio-result inbox-list-row">
                <div className="studio-result-main">
                  <p className="studio-original">{item.original}</p>
                  <p className="studio-name">{item.name}</p>
                  <CandidateBadges item={item} />
                </div>

                <div className="studio-verdicts" role="group" aria-label={`Decide ${item.name}`}>
                  <button
                    type="button"
                    className="studio-verdict is-good"
                    aria-label="Approve"
                    title="Approve to board"
                    disabled={busyId != null}
                    onClick={() => performDecision(item, { action: "approve" })}
                  >
                    <ThumbIcon filled={false} />
                  </button>
                  <button
                    type="button"
                    className="studio-verdict"
                    aria-label="Pass"
                    title="Pass (dismiss without rating)"
                    disabled={busyId != null}
                    onClick={() => performDecision(item, { action: "pass" })}
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      aria-hidden="true"
                    >
                      <path d="M18 6 6 18M6 6l12 12" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="studio-verdict is-fixed"
                    aria-label="Fix name"
                    aria-expanded={openForRow === "fix"}
                    title="Fix name"
                    disabled={busyId != null}
                    onClick={() => {
                      if (openForRow === "fix") {
                        setListOpen(null);
                      } else {
                        setFixedName(item.name);
                        setReason("");
                        setListOpen({ id: item.id, kind: "fix" });
                      }
                    }}
                  >
                    <svg
                      width="17"
                      height="17"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M15 5.5 18 2.5a2.12 2.12 0 0 1 3 0l.5.5a2.12 2.12 0 0 1 0 3L6.8 20.7 2 22l1.3-4.8L15 5.5Zm0 0 3.5 3.5" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="studio-verdict is-bad"
                    aria-label="Flag bad"
                    aria-expanded={openForRow === "bad"}
                    title="Flag bad"
                    disabled={busyId != null}
                    onClick={() => {
                      if (openForRow === "bad") {
                        setListOpen(null);
                      } else {
                        setReason("");
                        setListOpen({ id: item.id, kind: "bad" });
                      }
                    }}
                  >
                    <ThumbIcon down filled={openForRow === "bad"} />
                  </button>
                  <span className="studio-verdict-divider" aria-hidden="true" />
                  <button
                    type="button"
                    className="studio-verdict is-star"
                    aria-label="Approve and star"
                    title="Approve & add to example pool"
                    disabled={busyId != null}
                    onClick={() => performDecision(item, { action: "approve", star: true })}
                  >
                    <svg
                      width="17"
                      height="17"
                      viewBox="0 0 24 24"
                      fill={rowStarred ? "currentColor" : "none"}
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="m12 2 3.1 6.4 7 1-5.1 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5.1-5 7-1Z" />
                    </svg>
                  </button>
                </div>

                {openForRow === "fix" && (
                  <form
                    className="studio-draft"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (rowCanFix) {
                        performDecision(item, {
                          action: "fixed",
                          fixedName: fixedName.trim(),
                          reason: reason.trim(),
                        });
                      }
                    }}
                  >
                    <label className="studio-field">
                      <span>Fixed name</span>
                      <input
                        type="text"
                        className="studio-input"
                        value={fixedName}
                        onChange={(e) => setFixedName(e.target.value)}
                      />
                    </label>
                    <div className="studio-draft-actions">
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setListOpen(null)}
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="btn btn-primary btn-sm"
                        disabled={!rowCanFix || busyId != null}
                      >
                        Save fix
                      </button>
                    </div>
                  </form>
                )}

                {openForRow === "bad" && (
                  <div className="studio-draft inbox-list-bad">
                    <div className="inbox-bad-chips">
                      {QUICK_BAD_REASONS.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          className="inbox-bad-chip"
                          disabled={busyId != null}
                          onClick={() => performDecision(item, { action: "bad", reason: chip })}
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
