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
import { DailyChart, DonutChart, MixBar } from "./charts";
import GeneratorAb from "./GeneratorAb";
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
  const sign = c.dir === "up" ? "+" : c.dir === "down" ? "−" : "";
  return (
    <span className={`dash-delta-pill is-${c.dir}`}>
      {sign}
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

/* ---------- 4-card top KPI row (Admin Redesign v2: 01 Dashboard) ---------- */

function KpiGrid({ d, t, range }) {
  const { metrics: m } = d;
  const prevRangeLabel = d.previous?.length
    ? `vs. ${fmtDay(d.previous[0].day)} – ${fmtDay(d.previous[d.previous.length - 1].day)}`
    : `Last ${range} days`;

  return (
    <ul className="dash-kpis">
      <li className="dash-kpi-hero">
        <TroubleMark className="dash-kpi-watermark" size={110} />
        <div className="dash-kpi-top">
          <span className="dash-kpi-hero-label">Total rolls</span>
          <DeltaPill cur={m.rolls.total} prev={m.rolls.prev} />
        </div>
        <p className="dash-kpi-hero-value">{fmt(m.rolls.total)}</p>
        <p className="dash-kpi-hero-sub">{prevRangeLabel}</p>
      </li>

      <li className="dash-kpi">
        <div className="dash-kpi-top">
          <span className="dash-kpi-label">New members</span>
          <DeltaPill cur={m.members.total} prev={m.members.prev} />
        </div>
        <p className="dash-kpi-value">{fmt(m.members.total)}</p>
        <p className="dash-kpi-sub">{prevRangeLabel}</p>
      </li>

      <li className="dash-kpi">
        <div className="dash-kpi-top">
          <span className="dash-kpi-label">Likes</span>
          <span className="dash-delta-pill is-up">{fmt(t.liked_names)} names</span>
        </div>
        <p className="dash-kpi-value">{fmt(t.likes)}</p>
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
        <p className="dash-kpi-sub">
          {t.pending > 0 ? "Waiting on admin approval" : "Queue is clear"}
        </p>
      </li>
    </ul>
  );
}

/* ---------- primary charts row: Rolls per day + Roll mix donut ---------- */

function RollsPanel({ d, range }) {
  const [hidden, setHidden] = useState([]);
  const visible = KINDS.filter((kind) => !hidden.includes(kind.key));
  const layers = visible.map((kind) => ({
    key: kind.key,
    tone: kind.tone,
    values: d.metrics[kind.key].values,
  }));
  const visibleTotal = layers.reduce((s, layer) => s + layer.values.reduce((a, b) => a + b, 0), 0);
  const ghost = d.previous
    ? d.previous.map((row) => visible.reduce((s, kind) => s + row[kind.key], 0))
    : null;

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
    const rows = KINDS.map((kind) => ({
      label: kind.label,
      value: fmt(row[kind.key]),
      tone: kind.tone,
    }));
    rows.push({ label: "Total", value: fmt(row.rolls), strong: true });
    if (prevRow) {
      rows.push({ label: `Prev · ${fmtDay(prevRow.day)}`, value: fmt(prevRow.rolls) });
    }
    return <TipRows rows={rows} />;
  };

  const rangeLabel =
    d.current.length > 0
      ? `${fmtDay(d.current[0].day)} – ${fmtDay(d.current[d.current.length - 1].day)}`
      : `Last ${range} days`;

  return (
    <Panel
      className="dash-span-main"
      title="Rolls per day"
      sub={`${fmtDec(d.n ? visibleTotal / d.n : 0, 0)} rolls per day on average · ${rangeLabel}`}
      aside={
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
        </div>
      }
    >
      <DailyChart
        days={d.current.map((row) => row.day)}
        layers={layers}
        ghost={ghost}
        avg={d.n ? visibleTotal / d.n : 0}
        tip={tip}
        label={`Rolls per day over the last ${range} days`}
        empty={`No rolls in the last ${range} days`}
        height={248}
      />
    </Panel>
  );
}

function RollMixPanel({ d }) {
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
    <Panel className="dash-span-side" title="Roll mix">
      <DonutChart parts={parts} total={m.total} centerLabel="Total rolls" />
      <ul className="dash-mix-list">
        {parts.map((part) => (
          <li key={part.key} className="dash-mix-list-row">
            <span className="dash-mix-list-label">
              <i className={`dash-key dash-bg-${part.tone}`} />
              {part.label}
            </span>
            <span className="dash-mix-list-val">{fmt(part.value)}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/* ---------- 3-column summary lists (Most liked, Recent rolls, New members) ---------- */

function MostLiked({ rows }) {
  return (
    <Panel title="Most liked">
      {rows.length === 0 ? (
        <Empty>No likes yet.</Empty>
      ) : (
        <ol className="dash-board">
          {rows.slice(0, 6).map((row, i) => (
            <li key={row.name} className="dash-board-row">
              <span className="dash-board-rank">{String(i + 1).padStart(2, "0")}</span>
              <span className="dash-board-name">{row.name}</span>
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

/* ---------- deeper analytics panels (preserved & reskinned) ---------- */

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
    { key: "rolls", label: "Rolls" },
    { key: "members", label: "Signups" },
    { key: "borg", label: "Borg" },
    { key: "mio", label: "Mio" },
    { key: "ai", label: "AI" },
  ];
  const canPace = frac != null && frac >= 0.05;

  return (
    <Panel
      className="dash-span-side"
      title="Today"
      sub={`${clock} · ${frac != null ? `${Math.round(frac * 100)}% of day gone` : data.timezone}`}
    >
      {frac != null && (
        <div className="dash-progress" aria-hidden="true">
          <span style={{ width: `${frac * 100}%` }} />
        </div>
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
            {rows.map(({ key, label }) => {
              const typical = d.typical(key);
              const pace = canPace ? today[key] / frac : null;
              const vs = pace != null && typical ? change(pace, typical) : null;
              return (
                <tr key={key}>
                  <th scope="row">{label}</th>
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
  const tip = (i) => {
    const prevRow = d.previous?.[i];
    const rows = [
      { label: "Signups", value: fmt(m.values[i]), tone: "members" },
      { label: "Members after", value: fmt(d.membersCurve[i]), tone: "line" },
    ];
    if (prevRow) rows.push({ label: `Prev · ${fmtDay(prevRow.day)}`, value: fmt(prevRow.members) });
    return <TipRows rows={rows} />;
  };

  return (
    <Panel
      className="dash-span-main"
      title="Signups & members"
      sub={`${fmt(d.membersAtStart)} → ${fmt(t.members)} members · ${m.activeDays}/${d.n} active days`}
    >
      <DailyChart
        days={d.current.map((row) => row.day)}
        layers={[{ key: "members", tone: "members", values: m.values }]}
        ghost={d.previous ? d.previous.map((row) => row.members) : null}
        avg={m.avg}
        line={m.total > 0 ? { values: d.membersCurve, tone: "line" } : null}
        tip={tip}
        label={`Signups per day over the last ${range} days`}
        empty={`No signups in the last ${range} days`}
        height={190}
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
  const m = d.metrics;
  const who = [
    { key: "member", label: "Members", tone: "borg", value: d.memberRolls },
    { key: "guest", label: "Guests", tone: "mio", value: t.guest_rolls },
  ];
  return (
    <div className="dash-health">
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
      </Panel>

      <Panel title="Engagement" sub="Members vs guests">
        <dl className="dash-stats">
          <Stat label="Rolls / member" value={fmtDec(d.rollsPerMember)} note="all-time average" />
          <Stat label="Guest share" value={fmtPct(d.guestShare)} note={`${fmt(t.guest_rolls)} guest rolls`} />
        </dl>
        <MixBar parts={who} label="Rolls by members versus guests" />
      </Panel>

      <Panel title="Community" sub="Submissions & likes">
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
      <GeneratorAb loadedAt={loadedAt} />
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
