import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useLocation, useSearchParams } from "react-router-dom";
import AdminShell from "../../components/AdminShell";
import ThumbIcon from "../../components/ThumbIcon";
import TroubleMark from "../../components/TroubleMark";
import { useAuth } from "../../context/AuthContext";
import { supabase } from "../../lib/supabase";
import { timeAgo } from "../../lib/timeAgo";
import { AdminLoading, AdminPageState } from "./AdminLoading";
import Borgs from "./Borgs";
import { RadialMixChart, SegmentedBar, SparkTrend, TrendChart, WeekdayCadence } from "./charts";
import { Empty, Panel } from "./Panel";
import Studio from "./Studio";
import {
  KINDS,
  RANGES,
  change,
  dayFraction,
  derive,
  fetchDays,
  fmt,
  fmtDateTime,
  fmtDay,
  fmtDec,
  fmtPct,
  mix,
  normalize,
  parseRange,
  ratio,
} from "./metrics";
import "./AdminPage.css";

const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const TAB_KEYS = new Set(["dashboard", "borgs", "studio"]);

function DeltaPill({ cur, prev }) {
  const c = change(cur, prev);
  if (c.dir === "na" || c.pct == null) return null;
  const arrow = c.dir === "up" ? "▲" : c.dir === "down" ? "▼" : "·";
  return (
    <span className={`dash-delta-pill is-${c.dir}`}>
      <i className="dash-delta-arrow" aria-hidden="true">{arrow}</i>
      {fmtPct(Math.abs(c.pct))}
    </span>
  );
}

function TipRows({ rows }) {
  return (
    <dl className="dash-tip-rows">
      {rows.map(({ label, value, tone, strong }) => (
        <div key={label} className={strong ? "is-strong" : ""}>
          <dt>
            {tone && <i className={`dash-key dash-bg-${tone}`} />}
            {label}
          </dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/* ---------- 4-card top KPI row with interactive micro-trends ---------- */

function KpiGrid({ d, t, range }) {
  const { metrics: m, current: currentRows } = d;
  const days = useMemo(() => currentRows.map((row) => row.day), [currentRows]);
  const [rollsIdx, setRollsIdx] = useState(null);
  const [membersIdx, setMembersIdx] = useState(null);

  useEffect(() => {
    setRollsIdx(null);
    setMembersIdx(null);
  }, [days.length]);

  const prevRangeLabel = d.previous?.length
    ? `vs. ${fmtDay(d.previous[0].day)} – ${fmtDay(d.previous[d.previous.length - 1].day)}`
    : `Last ${range} days`;

  const activeRollVal = rollsIdx != null ? m.rolls.values[rollsIdx] : m.rolls.total;
  const activeRollSub =
    rollsIdx != null
      ? `${fmtDay(days[rollsIdx], { weekday: "short", month: "short", day: "numeric" })}${rollsIdx === days.length - 1 ? " · Today" : ""}`
      : m.rolls.peak
        ? `Peak ${fmt(m.rolls.peak.value)} on ${fmtDay(m.rolls.peak.day)}`
        : prevRangeLabel;

  const activeMemberVal = membersIdx != null ? m.members.values[membersIdx] : m.members.total;
  const activeMemberSub =
    membersIdx != null
      ? `${fmtDay(days[membersIdx], { weekday: "short", month: "short", day: "numeric" })} · ${fmt(d.membersCurve[membersIdx])} total`
      : prevRangeLabel;

  const reviewParts = [
    { key: "approved", label: "Approved", tone: "good", value: t.approved },
    { key: "rejected", label: "Rejected", tone: "bad", value: t.rejected },
  ];

  return (
    <ul className="dash-kpis">
      <li className="dash-kpi-hero">
        <TroubleMark className="dash-kpi-watermark" size={116} />
        <div className="dash-kpi-top">
          <span className="dash-kpi-hero-label">
            {rollsIdx != null ? "Daily rolls" : "Total rolls"}
          </span>
          {rollsIdx != null ? (
            <span className="dash-kpi-scrub-tag">{fmtDay(days[rollsIdx])}</span>
          ) : (
            <DeltaPill cur={m.rolls.total} prev={m.rolls.prev} />
          )}
        </div>
        <p className="dash-kpi-hero-value">{fmt(activeRollVal)}</p>
        <div className="dash-kpi-spark">
          <SparkTrend
            values={m.rolls.values}
            days={days}
            tone="white"
            variant="stipple"
            inverted
            height={44}
            activeIndex={rollsIdx}
            onHover={setRollsIdx}
            label="Daily rolls trend"
          />
        </div>
        <p className="dash-kpi-hero-sub">{activeRollSub}</p>
      </li>

      <li className="dash-kpi">
        <div className="dash-kpi-top">
          <span className="dash-kpi-label">
            {membersIdx != null ? "Daily signups" : "New members"}
          </span>
          {membersIdx != null ? (
            <span className="dash-delta-pill is-up">{fmtDay(days[membersIdx])}</span>
          ) : (
            <DeltaPill cur={m.members.total} prev={m.members.prev} />
          )}
        </div>
        <p className="dash-kpi-value">{fmt(activeMemberVal)}</p>
        <div className="dash-kpi-spark">
          <SparkTrend
            values={m.members.values}
            days={days}
            tone="members"
            variant="bars"
            height={44}
            activeIndex={membersIdx}
            onHover={setMembersIdx}
            label="Daily signups trend"
          />
        </div>
        <p className="dash-kpi-sub">{activeMemberSub}</p>
      </li>

      <li className="dash-kpi">
        <div className="dash-kpi-top">
          <span className="dash-kpi-label">Likes</span>
          <span className="dash-delta-pill is-up">{fmt(t.liked_names)} names</span>
        </div>
        <p className="dash-kpi-value">{fmt(t.likes)}</p>
        <div className="dash-kpi-meter">
          <div className="dash-kpi-meter-head">
            <span>Top 6 concentration</span>
            <b>{d.topLikedShare != null ? fmtPct(d.topLikedShare) : "—"}</b>
          </div>
          <SegmentedBar
            variant="led"
            value={(d.topLikedShare ?? 0) * 100}
            max={100}
            tone="ai"
            segments={18}
            label={`Top 6 names hold ${d.topLikedShare != null ? fmtPct(d.topLikedShare) : "0%"} of likes`}
          />
        </div>
        <p className="dash-kpi-sub">{fmtDec(d.likesPerName)} likes per name</p>
      </li>

      <li className="dash-kpi">
        <div className="dash-kpi-top">
          <span className="dash-kpi-label">Pending review</span>
          <Link to="/review" className="dash-kpi-link">
            Open ↗
          </Link>
        </div>
        <p className="dash-kpi-value">{fmt(t.pending)}</p>
        <div className="dash-kpi-meter">
          <div className="dash-kpi-meter-head">
            <span>Approval rate</span>
            <b>{fmtPct(d.approvalRate)}</b>
          </div>
          <SegmentedBar
            variant="pills"
            parts={reviewParts}
            label="Submission approval split"
          />
        </div>
        <p className="dash-kpi-sub">
          {t.pending > 0 ? "Waiting on admin approval" : "Queue is clear"}
        </p>
      </li>
    </ul>
  );
}

/* ---------- primary charts row: Rolls per day + Roll mix radial gauge ---------- */

function RollsPanel({ d, range }) {
  const [hidden, setHidden] = useState([]);
  const [mode, setMode] = useState("bars");
  const [showGhost, setShowGhost] = useState(true);
  const [scrubIdx, setScrubIdx] = useState(null);

  const visible = KINDS.filter((kind) => !hidden.includes(kind.key));
  const layers = visible.map((kind) => ({
    key: kind.key,
    label: kind.label,
    tone: kind.tone,
    values: d.metrics[kind.key].values,
  }));

  const visibleTotal = layers.reduce((s, layer) => s + layer.values.reduce((a, b) => a + b, 0), 0);
  const ghost = d.previous
    ? d.previous.map((row) => visible.reduce((s, kind) => s + row[kind.key], 0))
    : null;
  const ghostTotal = ghost ? ghost.reduce((a, b) => a + b, 0) : null;

  const toggle = (key) =>
    setHidden((current) =>
      current.includes(key)
        ? current.filter((k) => k !== key)
        : current.length < KINDS.length - 1
          ? [...current, key]
          : current
    );

  const tip = (i) => {
    const row = d.current[i];
    const prevRow = d.previous?.[i];
    const rows = visible.map((kind) => ({
      label: kind.label,
      value: fmt(row[kind.key]),
      tone: kind.tone,
    }));
    const dayTotal = visible.reduce((s, kind) => s + row[kind.key], 0);
    rows.push({ label: "Total", value: fmt(dayTotal), strong: true });
    if (prevRow && showGhost) {
      const prevTotal = visible.reduce((s, kind) => s + prevRow[kind.key], 0);
      rows.push({ label: `Prev · ${fmtDay(prevRow.day)}`, value: fmt(prevTotal) });
    }
    return <TipRows rows={rows} />;
  };

  const rangeLabel =
    d.current.length > 0
      ? `${fmtDay(d.current[0].day)} – ${fmtDay(d.current[d.current.length - 1].day)}`
      : `Last ${range} days`;

  // Ref 4 live scrub readout values
  const scrubbedRow = scrubIdx != null ? d.current[scrubIdx] : null;
  const scrubbedPrev = scrubIdx != null ? d.previous?.[scrubIdx] : null;
  const headlineTotal = scrubbedRow
    ? visible.reduce((s, kind) => s + scrubbedRow[kind.key], 0)
    : visibleTotal;
  const headlinePrev = scrubbedRow
    ? scrubbedPrev
      ? visible.reduce((s, kind) => s + scrubbedPrev[kind.key], 0)
      : null
    : ghostTotal;

  return (
    <Panel
      className="dash-span-main"
      title="Rolls per day"
      sub={`${fmtDec(d.n ? visibleTotal / d.n : 0, 1)} avg/day · ${rangeLabel}`}
      aside={
        <div className="dash-panel-tools">
          <div className="dash-mode-toggle" role="group" aria-label="Chart view">
            <button
              type="button"
              className={mode === "bars" ? "is-active" : ""}
              aria-pressed={mode === "bars"}
              onClick={() => setMode("bars")}
            >
              Bars
            </button>
            <button
              type="button"
              className={mode === "lines" ? "is-active" : ""}
              aria-pressed={mode === "lines"}
              onClick={() => setMode("lines")}
            >
              Trend
            </button>
          </div>
          <div className="dash-legend" role="group" aria-label="Show roll kinds">
            {KINDS.map((kind) => {
              const on = !hidden.includes(kind.key);
              return (
                <button
                  key={kind.key}
                  type="button"
                  className={`dash-legend-item${on ? " is-on" : ""}`}
                  aria-pressed={on}
                  onClick={() => toggle(kind.key)}
                >
                  <i className={`dash-key dash-bg-${kind.tone}`} />
                  {kind.label}
                </button>
              );
            })}
            {ghost && (
              <button
                type="button"
                className={`dash-legend-item is-ghost${showGhost ? " is-on" : ""}`}
                aria-pressed={showGhost}
                onClick={() => setShowGhost((v) => !v)}
              >
                <i className="dash-key-dash" aria-hidden="true" />
                Prev
              </button>
            )}
          </div>
        </div>
      }
    >
      {/* Ref 4 live scrub readout strip */}
      <div className={`dash-scrub-strip${scrubbedRow ? " is-live" : ""}`}>
        <div className="dash-scrub-primary">
          <span className="dash-scrub-label">
            {scrubbedRow
              ? `${fmtDay(scrubbedRow.day, { weekday: "short", month: "short", day: "numeric" })}${scrubIdx === d.current.length - 1 ? " · Today" : ""}`
              : `${range}-day total`}
          </span>
          <div className="dash-scrub-figure">
            <strong>{fmt(headlineTotal)}</strong>
            <DeltaPill cur={headlineTotal} prev={headlinePrev} />
          </div>
        </div>
        <div className="dash-scrub-series">
          {visible.map((kind) => {
            const val = scrubbedRow ? scrubbedRow[kind.key] : d.metrics[kind.key].total;
            const share = headlineTotal > 0 ? val / headlineTotal : 0;
            return (
              <div key={kind.key} className="dash-scrub-item">
                <span className="dash-scrub-item-label">
                  <i className={`dash-key dash-bg-${kind.tone}`} />
                  {kind.label}
                </span>
                <span className="dash-scrub-item-val">
                  <b>{fmt(val)}</b>
                  <em>{fmtPct(share)}</em>
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <TrendChart
        days={d.current.map((row) => row.day)}
        layers={layers}
        mode={mode}
        ghost={ghost}
        showGhost={showGhost}
        avg={d.n ? visibleTotal / d.n : 0}
        tip={tip}
        onScrub={setScrubIdx}
        label={`Rolls per day over the last ${range} days`}
        empty={`No rolls in the last ${range} days`}
        height={252}
      />
    </Panel>
  );
}

function RollMixPanel({ d }) {
  const [activeKey, setActiveKey] = useState(null);
  const m = mix({
    borg: d.metrics.borg.total,
    ai: d.metrics.ai.total,
    mio: d.metrics.mio.total,
  });

  const parts = [
    { key: "borg", label: "BORG", tone: "borg", value: d.metrics.borg.total },
    { key: "ai", label: "BORG AI", tone: "ai", value: d.metrics.ai.total },
    { key: "mio", label: "Mio", tone: "mio", value: d.metrics.mio.total },
  ];

  return (
    <Panel className="dash-span-side" title="Roll mix" sub="Share by generator">
      <RadialMixChart
        parts={parts}
        total={m.total}
        centerLabel="Total rolls"
        activeKey={activeKey}
        onSelect={setActiveKey}
      />

      <SegmentedBar
        parts={parts}
        variant="pills"
        activeKey={activeKey}
        onSelect={setActiveKey}
        label="Roll share by generator"
      />

      <ul className="dash-mix-list" onMouseLeave={() => setActiveKey(null)}>
        {parts.map((part) => {
          const share = m.total > 0 ? part.value / m.total : 0;
          const isMatch = !activeKey || activeKey === part.key;
          const isFocus = activeKey === part.key;
          return (
            <li
              key={part.key}
              className={`dash-mix-list-row${isFocus ? " is-active" : ""}${!isMatch ? " is-dim" : ""}`}
              onMouseEnter={() => setActiveKey(part.key)}
              onClick={() => setActiveKey(activeKey === part.key ? null : part.key)}
            >
              <span className="dash-mix-list-label">
                <i className={`dash-key dash-bg-${part.tone}`} />
                {part.label}
              </span>
              <span className="dash-mix-list-right">
                <span className="dash-mix-list-val">{fmt(part.value)}</span>
                <span className="dash-mix-list-pct">{fmtPct(share)}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/* ---------- 3-column summary lists (Most liked, Recent rolls, New members) ---------- */

function MostLiked({ rows }) {
  const maxLikes = Math.max(1, ...rows.slice(0, 6).map((r) => r.likes));
  return (
    <Panel title="Most liked">
      {rows.length === 0 ? (
        <Empty>No likes yet.</Empty>
      ) : (
        <ol className="dash-board">
          {rows.slice(0, 6).map((row, i) => (
            <li key={row.name} className="dash-board-row">
              <span className="dash-board-rank">{String(i + 1).padStart(2, "0")}</span>
              <div className="dash-board-main">
                <span className="dash-board-name">{row.name}</span>
                <span className="dash-board-bar" aria-hidden="true">
                  <span style={{ width: `${Math.max(8, (row.likes / maxLikes) * 100)}%` }} />
                </span>
              </div>
              <span className="dash-board-likes" aria-label={`${fmt(row.likes)} ${row.likes === 1 ? "like" : "likes"}`}>
                {fmt(row.likes)}
                <ThumbIcon filled className="dash-board-thumb" />
              </span>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

function RecentRolls({ rows }) {
  return (
    <Panel title="Recent rolls">
      {rows.length === 0 ? (
        <Empty>No rolls yet.</Empty>
      ) : (
        <ol className="dash-list">
          {rows.slice(0, 6).map((row) => (
            <li key={row.id} className="dash-row">
              <div className="dash-row-main">
                <p className="dash-row-name">{row.name}</p>
                <p className="dash-row-meta">{row.member?.trim() || "Guest"}</p>
              </div>
              <time className="dash-row-time" dateTime={row.rolled_at} title={fmtDateTime(row.rolled_at)}>
                {timeAgo(row.rolled_at)}
              </time>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

function RecentMembers({ rows }) {
  return (
    <Panel title="New members">
      {rows.length === 0 ? (
        <Empty>No members yet.</Empty>
      ) : (
        <ol className="dash-list">
          {rows.slice(0, 6).map((row) => {
            const name = row.name?.trim() || row.email?.split("@")[0]?.trim() || "Anonymous";
            return (
              <li key={row.id} className="dash-row">
                <span className="dash-avatar" aria-hidden="true">
                  {name.charAt(0).toUpperCase()}
                </span>
                <div className="dash-row-main">
                  <p className="dash-row-name">{name}</p>
                  <p className="dash-row-meta">{row.confirmed ? "Confirmed" : "Unconfirmed"}</p>
                </div>
                <time className="dash-row-time" dateTime={row.created_at} title={fmtDateTime(row.created_at)}>
                  {timeAgo(row.created_at)}
                </time>
              </li>
            );
          })}
        </ol>
      )}
    </Panel>
  );
}

/* ---------- deeper analytics panels ---------- */

function TodayPanel({ d, data, loadedAt }) {
  const today = d.today;
  if (!today) return null;
  const frac = dayFraction(data.timezone, loadedAt);
  let clock;
  try {
    clock = loadedAt.toLocaleTimeString(undefined, {
      timeZone: data.timezone,
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    clock = loadedAt.toLocaleTimeString(undefined, {
      hour: "numeric",
      minute: "2-digit",
    });
  }
  const rows = [
    { key: "rolls", label: "Rolls", tone: "borg" },
    { key: "members", label: "Signups", tone: "members" },
    { key: "borg", label: "Borg", tone: "borg" },
    { key: "mio", label: "Mio", tone: "mio" },
    { key: "ai", label: "AI", tone: "ai" },
  ];
  const canPace = frac != null && frac >= 0.05;

  return (
    <Panel
      className="dash-span-side"
      title="Today"
      sub={`${clock} · ${frac != null ? `${Math.round(frac * 100)}% of day elapsed` : data.timezone}`}
    >
      {frac != null && (
        <SegmentedBar
          variant="led"
          value={frac * 100}
          max={100}
          tone="borg"
          segments={24}
          label={`${Math.round(frac * 100)}% of day elapsed`}
        />
      )}
      <div className="dash-table-scroll">
        <table className="dash-table dash-today">
          <thead>
            <tr>
              <th scope="col">Metric</th>
              <th scope="col">So far</th>
              <th scope="col">Pace 24h</th>
              <th scope="col">Typical</th>
              <th scope="col">−7d</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, label, tone }) => {
              const typical = d.typical(key);
              const pace = canPace ? today[key] / frac : null;
              const vs = pace != null && typical ? change(pace, typical) : null;
              return (
                <tr key={key}>
                  <th scope="row">
                    <span className="dash-today-label">
                      <i className={`dash-key dash-bg-${tone}`} />
                      {label}
                    </span>
                  </th>
                  <td className="is-strong">{fmt(today[key])}</td>
                  <td className={vs ? `dash-tone-${vs.dir}` : ""}>
                    {pace == null ? "—" : fmt(Math.round(pace))}
                  </td>
                  <td>{fmtDec(typical)}</td>
                  <td>{d.lastWeek ? fmt(d.lastWeek[key]) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function SignupsPanel({ d, t, range }) {
  const m = d.metrics.members;
  const [mode, setMode] = useState("bars");
  const [scrubIdx, setScrubIdx] = useState(null);

  const tip = (i) => {
    const prevRow = d.previous?.[i];
    const rows = [
      { label: "Signups", value: fmt(m.values[i]), tone: "members" },
      { label: "Total members", value: fmt(d.membersCurve[i]), tone: "line", strong: true },
    ];
    if (prevRow) rows.push({ label: `Prev · ${fmtDay(prevRow.day)}`, value: fmt(prevRow.members) });
    return <TipRows rows={rows} />;
  };

  const scrubbedDay = scrubIdx != null ? d.current[scrubIdx] : null;
  const shownSignups = scrubIdx != null ? m.values[scrubIdx] : m.total;
  const shownTotal = scrubIdx != null ? d.membersCurve[scrubIdx] : t.members;

  return (
    <Panel
      className="dash-span-main"
      title="Signups & members"
      sub={`${fmt(d.membersAtStart)} → ${fmt(t.members)} members · ${m.activeDays}/${d.n} active days`}
      aside={
        <div className="dash-mode-toggle" role="group" aria-label="Signups chart view">
          <button
            type="button"
            className={mode === "bars" ? "is-active" : ""}
            aria-pressed={mode === "bars"}
            onClick={() => setMode("bars")}
          >
            Bars
          </button>
          <button
            type="button"
            className={mode === "lines" ? "is-active" : ""}
            aria-pressed={mode === "lines"}
            onClick={() => setMode("lines")}
          >
            Trend
          </button>
        </div>
      }
    >
      <div className={`dash-scrub-strip is-compact${scrubbedDay ? " is-live" : ""}`}>
        <div className="dash-scrub-series">
          <div className="dash-scrub-item">
            <span className="dash-scrub-item-label">
              <i className="dash-key dash-bg-members" />
              {scrubbedDay ? fmtDay(scrubbedDay.day) : `${range}d signups`}
            </span>
            <span className="dash-scrub-item-val">
              <b>{fmt(shownSignups)}</b>
              {!scrubbedDay && <DeltaPill cur={m.total} prev={m.prev} />}
            </span>
          </div>
          <div className="dash-scrub-item">
            <span className="dash-scrub-item-label">
              <i className="dash-key dash-bg-line" />
              {scrubbedDay ? "Members after" : "Total members"}
            </span>
            <span className="dash-scrub-item-val">
              <b>{fmt(shownTotal)}</b>
              {d.growth != null && !scrubbedDay && (
                <em className="dash-tone-up">+{fmtPct(d.growth)}</em>
              )}
            </span>
          </div>
        </div>
      </div>

      <TrendChart
        days={d.current.map((row) => row.day)}
        layers={[{ key: "members", tone: "members", values: m.values }]}
        mode={mode}
        ghost={d.previous ? d.previous.map((row) => row.members) : null}
        avg={m.avg}
        line={m.total > 0 ? { values: d.membersCurve, tone: "line" } : null}
        tip={tip}
        onScrub={setScrubIdx}
        label={`Signups per day over the last ${range} days`}
        empty={`No signups in the last ${range} days`}
        height={196}
      />
    </Panel>
  );
}

function Stat({ label, value, note, to }) {
  return (
    <div className="dash-stat">
      <dt>{label}</dt>
      <dd className="dash-stat-value">{to ? <Link to={to}>{value} →</Link> : value}</dd>
      {note && <dd className="dash-stat-note">{note}</dd>}
    </div>
  );
}

function Health({ d, t, range }) {
  const [whoActive, setWhoActive] = useState(null);
  const m = d.metrics;
  const who = [
    { key: "member", label: "Members", tone: "borg", value: d.memberRolls },
    { key: "guest", label: "Guests", tone: "mio", value: t.guest_rolls },
  ];
  const submissions = [
    { key: "approved", label: "Approved", tone: "good", value: t.approved },
    { key: "rejected", label: "Rejected", tone: "bad", value: t.rejected },
  ];

  return (
    <div className="dash-health">
      <Panel title="Weekday rhythm" sub={`Avg activity across ${d.weekdayPool} full days`}>
        <WeekdayCadence weekdays={d.weekdays} poolDays={d.weekdayPool} />
      </Panel>

      <Panel title="Members" sub="Signups & confirmation">
        <dl className="dash-stats">
          <Stat
            label="Confirmed email"
            value={fmtPct(d.confirmRate)}
            note={`${fmt(t.confirmed)} of ${fmt(t.members)}`}
          />
          <Stat
            label={`Growth (${range}d)`}
            value={d.growth == null ? (m.members.total ? "new" : "—") : `+${fmtPct(d.growth)}`}
            note={`${fmt(m.members.total)} signups`}
          />
        </dl>
        <div className="dash-health-bar">
          <SegmentedBar
            variant="led"
            value={(d.confirmRate ?? 0) * 100}
            max={100}
            tone="line"
            segments={18}
            label={`Confirmed email rate: ${fmtPct(d.confirmRate)}`}
          />
        </div>
      </Panel>

      <Panel title="Engagement" sub="Members vs guests">
        <dl className="dash-stats">
          <Stat label="Rolls / member" value={fmtDec(d.rollsPerMember)} note="all-time average" />
          <Stat label="Guest share" value={fmtPct(d.guestShare)} note={`${fmt(t.guest_rolls)} guest rolls`} />
        </dl>
        <div className="dash-health-bar">
          <SegmentedBar
            parts={who}
            variant="pills"
            activeKey={whoActive}
            onSelect={setWhoActive}
            label="Rolls by members versus guests"
          />
          <div className="dash-mini-legend" onMouseLeave={() => setWhoActive(null)}>
            {who.map((part) => (
              <span
                key={part.key}
                className={whoActive && whoActive !== part.key ? "is-dim" : ""}
                onMouseEnter={() => setWhoActive(part.key)}
              >
                <i className={`dash-key dash-bg-${part.tone}`} />
                {part.label} <b>{fmt(part.value)}</b>
              </span>
            ))}
          </div>
        </div>
      </Panel>

      <Panel title="Community" sub="Submissions & AI usage">
        <dl className="dash-stats">
          <Stat
            label="Approval rate"
            value={fmtPct(d.approvalRate)}
            note={`${fmt(t.approved)} approved · ${fmt(t.rejected)} rejected`}
          />
          <Stat
            label="AI credits today"
            value={fmt(t.ai_credits_today)}
            note="UTC day"
          />
        </dl>
        <div className="dash-health-bar">
          <SegmentedBar
            parts={submissions}
            variant="pills"
            label="Approved versus rejected submissions"
          />
        </div>
      </Panel>
    </div>
  );
}

function DailyTable({ d, range }) {
  const m = d.metrics;
  const rows = [...d.current].reverse();
  const curveByDay = Object.fromEntries(d.current.map((row, i) => [row.day, d.membersCurve[i]]));
  const cols = ["members", "borg", "mio", "ai", "rolls"];
  return (
    <details className="dash-panel dash-daily">
      <summary>
        <span className="dash-panel-title">Daily numbers</span>
        <span className="dash-panel-sub">
          {d.n} days · every count the charts are drawn from
        </span>
      </summary>
      <div className="dash-table-scroll">
        <table className="dash-table dash-daily-table">
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Signups</th>
              <th scope="col">Borg</th>
              <th scope="col">Mio</th>
              <th scope="col">AI</th>
              <th scope="col">Rolls</th>
              <th scope="col">AI share</th>
              <th scope="col">Members</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={row.day} className={i === 0 ? "is-today" : ""}>
                <th scope="row">
                  {fmtDay(row.day, { weekday: "short", month: "short", day: "numeric" })}
                </th>
                {cols.map((key) => (
                  <td key={key} className={row[key] === 0 ? "is-zero" : ""}>
                    {fmt(row[key])}
                  </td>
                ))}
                <td>{fmtPct(ratio(row.ai, row.rolls))}</td>
                <td>{fmt(curveByDay[row.day])}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total {range}d</th>
              {cols.map((key) => (
                <td key={key}>{fmt(m[key].total)}</td>
              ))}
              <td>{fmtPct(ratio(m.ai.total, m.rolls.total))}</td>
              <td />
            </tr>
            <tr>
              <th scope="row">Avg / day</th>
              {cols.map((key) => (
                <td key={key}>{fmtDec(m[key].avg)}</td>
              ))}
              <td />
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
    </details>
  );
}

function Dashboard({ data, range, loadedAt }) {
  const d = useMemo(() => derive(data, range), [data, range]);
  const t = data.totals;
  const nothingYet =
    t.members === 0 && d.allRolls === 0 && t.likes === 0 && t.pending + t.approved + t.rejected === 0;

  return (
    <>
      {nothingYet && (
        <p className="dash-banner is-quiet" role="status">
          Nothing to count yet: no members, rolls, likes, or submissions. Numbers fill in as people show up.
        </p>
      )}

      <KpiGrid d={d} t={t} range={range} />

      <div className="dash-grid">
        <RollsPanel d={d} range={range} />
        <RollMixPanel d={d} />
      </div>

      <div className="dash-lists">
        <MostLiked rows={data.topLiked} />
        <RecentRolls rows={data.recentRolls} />
        <RecentMembers rows={data.recentMembers} />
      </div>

      <div className="dash-grid dash-grid-secondary">
        <SignupsPanel d={d} t={t} range={range} />
        <TodayPanel d={d} data={data} loadedAt={loadedAt} />
      </div>

      <Health d={d} t={t} range={range} />
      <DailyTable d={d} range={range} />
    </>
  );
}

export default function AdminPage() {
  const { user, ready, online, isAdmin } = useAuth();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const range = parseRange(params.get("days"));
  const tab = TAB_KEYS.has(params.get("tab")) ? params.get("tab") : "dashboard";
  const [state, setState] = useState({ status: "loading", data: null, range: null, loadedAt: null, error: null });
  const [pendingCount, setPendingCount] = useState(0);
  const latest = useRef(0);

  const load = useCallback(async (days) => {
    const id = ++latest.current;
    setState((current) => ({ ...current, status: "loading" }));
    let result;
    try {
      result = await supabase.rpc("get_admin_dashboard", { p_tz: TIME_ZONE, p_days: fetchDays(days) });
    } catch (error) {
      result = { error };
    }
    if (id !== latest.current) return;
    if (result.error) {
      setState((current) => ({ ...current, status: "error", error: result.error.message || "Request failed" }));
      return;
    }
    const normalized = normalize(result.data);
    setPendingCount(normalized.totals.pending);
    setState({ status: "ready", data: normalized, range: days, loadedAt: new Date(), error: null });
  }, []);

  useEffect(() => {
    if (isAdmin && tab === "dashboard") load(range);
    return () => {
      latest.current += 1;
    };
  }, [isAdmin, tab, range, load]);

  // Keep the Review queue badge populated even when landing directly on ?tab=borgs or ?tab=studio.
  useEffect(() => {
    if (!isAdmin || tab === "dashboard") return undefined;
    let active = true;
    supabase.rpc("get_borg_review_queue").then(
      ({ data: rows, error: rpcError }) => {
        if (active && !rpcError && Array.isArray(rows)) setPendingCount(rows.length);
      },
      () => {}
    );
    return () => {
      active = false;
    };
  }, [isAdmin, tab]);

  if (!online) return <Navigate to="/" replace />;
  if (!ready || isAdmin === null) return <AdminLoading label="Checking access…" />;
  if (!user) return <Navigate to="/login" state={{ from: `${location.pathname}${location.search}` }} replace />;
  if (!isAdmin) return <Navigate to="/" replace />;

  const { status, data, loadedAt, error } = state;
  const loading = status === "loading";
  const shownRange = state.range ?? range;
  const shown = data ? derive(data, shownRange) : null;

  const setRange = (next) => {
    const nextParams = new URLSearchParams(params);
    nextParams.set("days", String(next));
    setParams(nextParams, { replace: true });
  };

  const setTab = (next) => {
    const nextParams = new URLSearchParams(params);
    if (next === "dashboard") nextParams.delete("tab");
    else nextParams.set("tab", next);
    setParams(nextParams);
  };

  const todayFormatted = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const updatedTime = loadedAt
    ? loadedAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : null;

  const bannerMeta = {
    dashboard: {
      title: "Dashboard",
      subtitle: updatedTime ? `${todayFormatted}  /  Updated at ${updatedTime}` : todayFormatted,
    },
    borgs: {
      title: "BORG library",
      subtitle: "Manage the names that show up in the generator and on the wall.",
    },
    studio: {
      title: "AI BORG Studio",
      subtitle: "Test new names, tune prompts, and see what members like.",
    },
  }[tab];

  return (
    <AdminShell
      active={tab}
      title={bannerMeta.title}
      subtitle={bannerMeta.subtitle}
      pendingCount={pendingCount}
      onSelectTab={setTab}
    >
      {tab === "studio" ? (
        <Studio />
      ) : tab === "borgs" ? (
        <Borgs />
      ) : !data ? (
        <AdminPageState page="dashboard" status={status} error={error} onRetry={() => load(range)} />
      ) : (
        <>
          <div className="dash-section-bar">
            <h2 className="dash-section-title">Activity</h2>
            <div className="dash-controls">
              {shown && shown.n > 0 && (
                <span className="dash-range-label">
                  {fmtDay(shown.current[0].day)} – {fmtDay(shown.current[shown.n - 1].day)}
                </span>
              )}
              <div className="dash-seg" role="group" aria-label="Date range">
                {RANGES.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={option === range ? "is-active" : ""}
                    aria-pressed={option === range}
                    onClick={() => setRange(option)}
                  >
                    {option} days
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm dash-refresh"
                onClick={() => load(range)}
                disabled={loading}
              >
                {loading ? "Loading…" : "Refresh"}
              </button>
            </div>
          </div>

          {status === "error" && (
            <div className="dash-banner is-error" role="alert">
              <span>Couldn&apos;t refresh ({error}). Showing the last successful {shownRange}-day view.</span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => load(range)}>
                Retry
              </button>
            </div>
          )}

          <div className={`dash-body${loading ? " is-loading" : ""}`} aria-busy={loading}>
            <Dashboard data={data} range={shownRange} loadedAt={loadedAt} />
          </div>
        </>
      )}
    </AdminShell>
  );
}
