import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { fmt, fmtDay, fmtDec, fmtPct, niceScale, parseDay } from "./metrics";

const clampIndex = (i, n) => Math.max(0, Math.min(n - 1, i));

export const TONES = {
  borg: { main: "#0066cc", bright: "#389bff", soft: "#dbeafe", deep: "#004da3", glow: "rgba(0, 102, 204, 0.28)" },
  ai: { main: "#7c3aed", bright: "#a78bfa", soft: "#ede9fe", deep: "#5b21b6", glow: "rgba(124, 58, 237, 0.28)" },
  mio: { main: "#0ea5a4", bright: "#2dd4bf", soft: "#ccfbf1", deep: "#0f766e", glow: "rgba(14, 165, 164, 0.28)" },
  members: { main: "#0077ed", bright: "#38bdf8", soft: "#dbeafe", deep: "#0055b8", glow: "rgba(0, 119, 237, 0.26)" },
  member: { main: "#0066cc", bright: "#389bff", soft: "#dbeafe", deep: "#004da3", glow: "rgba(0, 102, 204, 0.26)" },
  rolls: { main: "#0066cc", bright: "#389bff", soft: "#dbeafe", deep: "#004da3", glow: "rgba(0, 102, 204, 0.28)" },
  line: { main: "#059669", bright: "#34d399", soft: "#d1fae5", deep: "#047857", glow: "rgba(5, 150, 105, 0.28)" },
  guest: { main: "#94a3b8", bright: "#cbd5e1", soft: "#f1f5f9", deep: "#64748b", glow: "rgba(148, 163, 184, 0.24)" },
  good: { main: "#059669", bright: "#34d399", soft: "#d1fae5", deep: "#047857", glow: "rgba(5, 150, 105, 0.26)" },
  fixed: { main: "#7c3aed", bright: "#a78bfa", soft: "#ede9fe", deep: "#5b21b6", glow: "rgba(124, 58, 237, 0.26)" },
  bad: { main: "#dc2626", bright: "#f87171", soft: "#fee2e2", deep: "#b91c1c", glow: "rgba(220, 38, 38, 0.24)" },
  amber: { main: "#f59e0b", bright: "#fbbf24", soft: "#fef3c7", deep: "#d97706", glow: "rgba(245, 158, 11, 0.26)" },
  white: { main: "#ffffff", bright: "#ffffff", soft: "rgba(255, 255, 255, 0.35)", deep: "#e0f2fe", glow: "rgba(255, 255, 255, 0.45)" },
};

const toneOf = (key) => TONES[key] ?? TONES.borg;

// Exact pixel container measurement so SVGs render 1:1 with crisp radii, dots, and strokes.
function useMeasure(ref, fallback = 640) {
  const [width, setWidth] = useState(fallback);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => {
      const next = Math.round(el.getBoundingClientRect().width);
      if (next > 0) setWidth(next);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);

  return width;
}

// Fritsch-Carlson monotone cubic spline: silky smooth with zero overshoot below zero.
function smoothPath(points) {
  const n = points.length;
  if (n === 0) return "";
  if (n === 1) return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  if (n === 2) {
    return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)} L ${points[1].x.toFixed(2)} ${points[1].y.toFixed(2)}`;
  }

  const dx = new Array(n - 1);
  const dy = new Array(n - 1);
  const slopes = new Array(n - 1);
  for (let i = 0; i < n - 1; i += 1) {
    dx[i] = points[i + 1].x - points[i].x || 1;
    dy[i] = points[i + 1].y - points[i].y;
    slopes[i] = dy[i] / dx[i];
  }

  const m = new Array(n);
  m[0] = slopes[0];
  m[n - 1] = slopes[n - 2];
  for (let i = 1; i < n - 1; i += 1) {
    if (slopes[i - 1] * slopes[i] <= 0) {
      m[i] = 0;
    } else {
      const w1 = dx[i - 1] + 2 * dx[i];
      const w2 = 2 * dx[i - 1] + dx[i];
      m[i] = (w1 + w2) / (w1 / slopes[i - 1] + w2 / slopes[i]);
    }
  }

  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < n - 1; i += 1) {
    const h = dx[i] / 3;
    const c1x = points[i].x + h;
    const c1y = points[i].y + m[i] * h;
    const c2x = points[i + 1].x - h;
    const c2y = points[i + 1].y - m[i + 1] * h;
    d += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${points[i + 1].x.toFixed(2)} ${points[i + 1].y.toFixed(2)}`;
  }
  return d;
}

function smoothAreaPath(points, baselineY) {
  if (!points.length) return "";
  const line = smoothPath(points);
  const last = points[points.length - 1];
  const first = points[0];
  return `${line} L ${last.x.toFixed(2)} ${baselineY.toFixed(2)} L ${first.x.toFixed(2)} ${baselineY.toFixed(2)} Z`;
}

function xLabels(days, width) {
  const n = days.length;
  if (!n) return [];
  const maxLabels = Math.max(4, Math.floor(width / 74));
  const step = Math.max(1, Math.ceil(n / maxLabels));
  const labels = [];
  for (let back = 0; back < n; back += step) {
    const i = n - 1 - back;
    labels.push({
      i,
      text:
        n <= 14
          ? fmtDay(days[i], { month: "short", day: "numeric" })
          : fmtDay(days[i], { month: "short", day: "numeric" }),
    });
  }
  return labels.reverse();
}

// Largest-remainder apportionment so dot-matrix gauges represent exact proportions.
function apportionDots(parts, totalDots) {
  const positive = parts.filter((p) => p.value > 0);
  const sum = positive.reduce((s, p) => s + p.value, 0);
  if (!sum || !positive.length) return [];

  const exact = positive.map((p) => ({ part: p, exact: (p.value / sum) * totalDots }));
  const counts = exact.map((e) => ({
    part: e.part,
    count: Math.max(1, Math.floor(e.exact)),
    rem: e.exact - Math.floor(e.exact),
  }));

  let assigned = counts.reduce((s, c) => s + c.count, 0);
  while (assigned < totalDots) {
    counts.sort((a, b) => b.rem - a.rem);
    counts[0].count += 1;
    counts[0].rem = -1;
    assigned += 1;
  }
  while (assigned > totalDots) {
    const candidate = [...counts].filter((c) => c.count > 1).sort((a, b) => a.rem - b.rem)[0];
    if (!candidate) break;
    candidate.count -= 1;
    assigned -= 1;
  }

  // Restore original order.
  const byKey = new Map(counts.map((c) => [c.part.key, c.count]));
  const result = [];
  positive.forEach((p) => {
    const count = byKey.get(p.key) ?? 0;
    for (let i = 0; i < count; i += 1) result.push(p);
  });
  return result.slice(0, totalDots);
}

/* ==========================================================================
   1. TrendChart — Pixel-crisp interactive Bars / Trend-Line chart
   Inspired by Ref 4 (live scrub + dimmed tail) & Ref 5 (top-lit bars)
   ========================================================================== */

export function TrendChart({
  days,
  layers,
  mode = "bars",
  ghost,
  showGhost = true,
  avg,
  line,
  tip,
  onScrub,
  label,
  empty,
  height = 252,
}) {
  const uid = useId().replace(/:/g, "");
  const plotRef = useRef(null);
  const width = useMeasure(plotRef, 680);
  const [active, setActive] = useState(null);
  const n = days.length;

  useEffect(() => {
    setActive(null);
  }, [n, mode]);

  const activeIndex =
    active != null && Number.isInteger(active) && active >= 0 && active < n ? active : null;

  useEffect(() => {
    if (onScrub) onScrub(activeIndex);
  }, [activeIndex, onScrub]);

  const padT = 16;
  const padB = 4;
  const padX = mode === "lines" ? 10 : 6;
  const plotH = Math.max(80, height - padT - padB);
  const innerW = Math.max(80, width - padX * 2);

  const totals = useMemo(
    () => days.map((_, i) => layers.reduce((s, layer) => s + (layer.values[i] ?? 0), 0)),
    [days, layers]
  );

  const maxData = useMemo(() => {
    if (mode === "lines" && layers.length > 1) {
      const seriesMax = layers.reduce((mx, layer) => Math.max(mx, ...layer.values), 0);
      return Math.max(0, seriesMax);
    }
    return Math.max(0, ...totals, ...(showGhost && ghost ? ghost : []));
  }, [mode, layers, totals, ghost, showGhost]);

  const showSplitSeries = mode === "lines" && layers.length > 1;

  const scale = useMemo(() => niceScale(maxData, 4), [maxData]);
  const yOf = (v) => padT + plotH - (v / scale.max) * plotH;
  const baselineY = padT + plotH;

  const colW = n > 0 ? innerW / n : innerW;
  const xCenter = (i) => {
    if (n <= 1) return padX + innerW / 2;
    if (mode === "lines") return padX + (i / (n - 1)) * innerW;
    return padX + (i + 0.5) * colW;
  };

  const activeX = activeIndex != null ? xCenter(activeIndex) : null;

  // Secondary overlay line (e.g., cumulative members curve) scaled to its own comfortable band.
  const linePoints = useMemo(() => {
    if (!line || n === 0) return null;
    const lo = Math.min(...line.values);
    const hi = Math.max(...line.values);
    const span = hi - lo || 1;
    return line.values.map((v, i) => ({
      x: xCenter(i),
      y: hi === lo ? padT + plotH * 0.48 : padT + plotH * 0.86 - ((v - lo) / span) * (plotH * 0.72),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [line, n, width, height, mode]);

  const ghostPoints = useMemo(() => {
    if (!showGhost || !ghost || n < 2 || showSplitSeries) return null;
    return ghost.map((v, i) => ({ x: xCenter(i), y: yOf(v) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showGhost, ghost, showSplitSeries, n, width, height, mode, scale.max]);

  const layerCurves = useMemo(() => {
    if (mode !== "lines" || n < 1) return [];
    return layers.map((layer) => {
      const pts = layer.values.map((v, i) => ({ x: xCenter(i), y: yOf(v) }));
      return {
        ...layer,
        pts,
        path: smoothPath(pts),
        area: smoothAreaPath(pts, baselineY),
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, layers, n, width, height, scale.max]);

  const pick = (event) => {
    if (!n || !plotRef.current) return;
    const rect = plotRef.current.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const relX = event.clientX - rect.left - padX;
    if (!Number.isFinite(relX)) return;
    const ratio =
      mode === "lines" && n > 1
        ? relX / innerW
        : relX / innerW;
    const idx =
      mode === "lines" && n > 1
        ? clampIndex(Math.round(ratio * (n - 1)), n)
        : clampIndex(Math.floor(ratio * n), n);
    setActive(idx);
  };

  const onKeyDown = (event) => {
    if (!n) return;
    const moves = { ArrowLeft: -1, ArrowRight: 1, Home: -n, End: n };
    if (!(event.key in moves)) return;
    event.preventDefault();
    setActive((current) => {
      const base = current != null && Number.isInteger(current) && current >= 0 && current < n ? current : n - 1;
      return clampIndex(base + moves[event.key], n);
    });
  };

  const isEmpty = totals.every((v) => v === 0);
  const gapRatio = n <= 10 ? 0.34 : n <= 20 ? 0.28 : n <= 35 ? 0.24 : 0.2;
  const barW = Math.max(3, Math.min(34, colW * (1 - gapRatio)));
  const barRadius = Math.min(5, barW / 2.2);
  const labels = useMemo(() => xLabels(days, innerW), [days, innerW]);

  const tipSide =
    activeX == null ? "" : activeX > width * 0.56 ? " is-left-of-cursor" : " is-right-of-cursor";

  return (
    <div className="dash-chart" style={{ "--dash-chart-h": `${height}px` }}>
      <div
        ref={plotRef}
        className={`dash-chart-plot${activeIndex != null ? " is-scrubbing" : ""}`}
        role="group"
        tabIndex={0}
        aria-label={`${label}. Scrub or use left and right arrow keys to inspect each day.`}
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={() => setActive(null)}
        onFocus={() =>
          setActive((current) =>
            n > 0 ? (current != null && Number.isInteger(current) && current >= 0 && current < n ? current : n - 1) : null
          )
        }
        onBlur={() => setActive(null)}
        onKeyDown={onKeyDown}
      >
        <div className="dash-chart-grid" aria-hidden="true">
          {scale.ticks.map((tick) => {
            const topPx = yOf(tick);
            return (
              <span key={tick} style={{ top: `${topPx}px` }}>
                <em>{fmt(tick)}</em>
              </span>
            );
          })}
        </div>

        <svg className="dash-chart-svg" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
          <defs>
            {Object.entries(TONES).map(([key, t]) => (
              <React.Fragment key={key}>
                {/* Top-lit vertical bar gradient (Ref 5 bottom) */}
                <linearGradient id={`${uid}-bar-${key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={t.main} stopOpacity="0.96" />
                  <stop offset="55%" stopColor={t.main} stopOpacity="0.72" />
                  <stop offset="100%" stopColor={t.soft} stopOpacity="0.48" />
                </linearGradient>
                {/* Soft area fill for trend-line mode */}
                <linearGradient id={`${uid}-area-${key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={t.main} stopOpacity="0.22" />
                  <stop offset="85%" stopColor={t.main} stopOpacity="0.03" />
                  <stop offset="100%" stopColor={t.main} stopOpacity="0" />
                </linearGradient>
                {/* Fine stipple / dither pattern (Ref 3) */}
                <pattern id={`${uid}-dots-${key}`} width="5" height="5" patternUnits="userSpaceOnUse">
                  <circle cx="2.5" cy="2.5" r="0.85" fill={t.main} fillOpacity="0.26" />
                </pattern>
              </React.Fragment>
            ))}

            {/* Ref 4 split-clip paths: vivid before cursor, dimmed after cursor */}
            {activeX != null && (
              <>
                <clipPath id={`${uid}-clip-left`}>
                  <rect x="0" y="0" width={Math.max(0, activeX + 0.5)} height={height} />
                </clipPath>
                <clipPath id={`${uid}-clip-right`}>
                  <rect x={Math.max(0, activeX + 0.5)} y="0" width={Math.max(0, width - activeX)} height={height} />
                </clipPath>
              </>
            )}
          </defs>

          {/* Subtle baseline */}
          <line x1="0" y1={baselineY} x2={width} y2={baselineY} stroke="#e2e8f0" strokeWidth="1" />

          {/* Hover column band (bars mode) */}
          {mode === "bars" && activeIndex != null && (
            <rect
              className="dash-chart-hover-band"
              x={xCenter(activeIndex) - colW / 2}
              y={padT - 6}
              width={colW}
              height={plotH + 6}
              rx="8"
            />
          )}

          {/* Previous-period ghost spline */}
          {ghostPoints && (
            <path className="dash-chart-ghost" d={smoothPath(ghostPoints)} />
          )}

          {/* MODE A: Top-lit stacked capsule bars */}
          {mode === "bars" &&
            days.map((day, i) => {
              let base = 0;
              const cx = xCenter(i);
              const bx = cx - barW / 2;
              const isSelected = activeIndex === i;
              const isAfter = activeIndex != null && i > activeIndex;
              const isBefore = activeIndex != null && i < activeIndex;
              const groupOpacity = isSelected ? 1 : isAfter ? 0.34 : isBefore ? 0.68 : 1;

              const activeLayers = layers.filter((layer) => (layer.values[i] ?? 0) > 0);
              const stackGap = activeLayers.length > 1 ? 2 : 0;

              return (
                <g key={day} style={{ opacity: groupOpacity, transition: "opacity 140ms ease" }}>
                  {activeLayers.map((layer, layerIdx) => {
                    const v = layer.values[i];
                    const top = base + v;
                    const yTop = yOf(top);
                    const yBot = yOf(base);
                    base = top;

                    const rawH = Math.max(0, yBot - yTop);
                    const segY = yTop + (layerIdx < activeLayers.length - 1 ? stackGap / 2 : 0);
                    const segH = Math.max(2, rawH - (layerIdx > 0 ? stackGap : 0));
                    const tone = toneOf(layer.tone);

                    return (
                      <g key={layer.key}>
                        <rect
                          x={bx}
                          y={segY}
                          width={barW}
                          height={segH}
                          rx={barRadius}
                          fill={`url(#${uid}-bar-${layer.tone})`}
                          style={
                            isSelected
                              ? { filter: `drop-shadow(0 4px 10px ${tone.glow})` }
                              : undefined
                          }
                        />
                        {/* Crisp top-lit luminous lip (Ref 5) */}
                        {segH >= 4 && (
                          <rect
                            x={bx + 0.75}
                            y={segY}
                            width={Math.max(1, barW - 1.5)}
                            height={Math.min(2.6, segH)}
                            rx={Math.min(barRadius, 1.5)}
                            fill={tone.bright}
                            opacity={isSelected ? 1 : 0.88}
                          />
                        )}
                      </g>
                    );
                  })}
                </g>
              );
            })}

          {/* MODE B: Smooth scrubbable curves with Ref 4 vivid-left / dimmed-right split */}
          {mode === "lines" && (
            <>
              {/* Active/Past side (or full chart when not scrubbing) */}
              <g clipPath={activeX != null ? `url(#${uid}-clip-left)` : undefined}>
                {layerCurves.map((curve, curveIdx) => {
                  const tone = toneOf(curve.tone);
                  return (
                    <g key={curve.key}>
                      <path
                        d={curve.area}
                        fill={`url(#${uid}-area-${curve.tone})`}
                        opacity={layerCurves.length > 1 ? 0.52 : 1}
                      />
                      {curveIdx === 0 && (
                        <path
                          d={curve.area}
                          fill={`url(#${uid}-dots-${curve.tone})`}
                          opacity={layerCurves.length > 1 ? 0.42 : 0.65}
                        />
                      )}
                      <path
                        d={curve.path}
                        fill="none"
                        stroke={tone.main}
                        strokeWidth={layerCurves.length === 1 ? 2.5 : 2.3}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        style={{ filter: `drop-shadow(0 3px 6px ${tone.glow})` }}
                      />
                    </g>
                  );
                })}
              </g>

              {/* Dimmed right-of-cursor tail (Ref 4) */}
              {activeX != null && (
                <g clipPath={`url(#${uid}-clip-right)`} opacity="0.26">
                  {layerCurves.map((curve) => {
                    const tone = toneOf(curve.tone);
                    return (
                      <path
                        key={curve.key}
                        d={curve.path}
                        fill="none"
                        stroke={tone.main}
                        strokeWidth="1.75"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    );
                  })}
                </g>
              )}
            </>
          )}

          {/* Secondary overlay line (e.g., cumulative members) */}
          {linePoints && n > 1 && (
            <>
              <g clipPath={activeX != null ? `url(#${uid}-clip-left)` : undefined}>
                <path
                  d={smoothPath(linePoints)}
                  fill="none"
                  stroke={toneOf(line.tone).main}
                  strokeWidth="2.25"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{ filter: `drop-shadow(0 2px 6px ${toneOf(line.tone).glow})` }}
                />
              </g>
              {activeX != null && (
                <g clipPath={`url(#${uid}-clip-right)`} opacity="0.26">
                  <path
                    d={smoothPath(linePoints)}
                    fill="none"
                    stroke={toneOf(line.tone).main}
                    strokeWidth="1.75"
                    strokeLinecap="round"
                  />
                </g>
              )}
            </>
          )}

          {/* Ref 4 vertical dashed scrub crosshair */}
          {activeX != null && (
            <line
              className="dash-chart-crosshair"
              x1={activeX}
              y1={padT - 8}
              x2={activeX}
              y2={baselineY}
            />
          )}

          {/* Glowing intersection dots in lines mode */}
          {mode === "lines" &&
            activeIndex != null &&
            layerCurves.map((curve) => {
              const pt = curve.pts[activeIndex];
              if (!pt) return null;
              const tone = toneOf(curve.tone);
              return (
                <g key={curve.key}>
                  <circle cx={pt.x} cy={pt.y} r="9" fill={tone.main} opacity="0.18" />
                  <circle cx={pt.x} cy={pt.y} r="4.5" fill={tone.main} stroke="#ffffff" strokeWidth="2" />
                </g>
              );
            })}

          {/* Glowing intersection dot on secondary overlay line */}
          {linePoints && activeIndex != null && linePoints[activeIndex] && (
            <g>
              <circle
                cx={linePoints[activeIndex].x}
                cy={linePoints[activeIndex].y}
                r="8.5"
                fill={toneOf(line.tone).main}
                opacity="0.18"
              />
              <circle
                cx={linePoints[activeIndex].x}
                cy={linePoints[activeIndex].y}
                r="4.2"
                fill={toneOf(line.tone).main}
                stroke="#ffffff"
                strokeWidth="2"
              />
            </g>
          )}
        </svg>

        {/* Average line (shown for combined bar view or single-series trend) */}
        {avg > 0 && !isEmpty && !showSplitSeries && (
          <div className="dash-chart-avg" style={{ top: `${yOf(avg)}px` }} aria-hidden="true">
            <em>avg {fmtDec(avg)}</em>
          </div>
        )}

        {/* Ref 4 floating date pill right above the scrub crosshair */}
        {activeIndex != null && activeX != null && (
          <span
            className="dash-chart-cursor-date"
            style={{ left: `${Math.max(6, Math.min(94, (activeX / width) * 100))}%` }}
            aria-hidden="true"
          >
            {fmtDay(days[activeIndex], { month: "short", day: "numeric" })}
            {activeIndex === n - 1 ? " · Today" : ""}
          </span>
        )}

        {isEmpty && <p className="dash-chart-empty">{empty}</p>}

        {/* Smart-positioned popover that stays beside the crosshair, never covering the bar */}
        {activeIndex != null && activeX != null && tip && (
          <div
            className={`dash-tip${tipSide}`}
            style={{ left: `${(activeX / width) * 100}%` }}
            role="status"
          >
            <p className="dash-tip-day">
              {parseDay(days[activeIndex]).toLocaleDateString(undefined, {
                weekday: "short",
                month: "short",
                day: "numeric",
              })}
              {activeIndex === n - 1 && <span className="dash-tip-badge">Today</span>}
            </p>
            {tip(activeIndex)}
          </div>
        )}
      </div>

      <div className="dash-chart-x" aria-hidden="true">
        {labels.map(({ i, text }) => (
          <span
            key={i}
            className={i === n - 1 ? "is-today" : ""}
            style={{ left: `${(xCenter(i) / width) * 100}%` }}
          >
            {text}
          </span>
        ))}
      </div>
    </div>
  );
}

// Keep alias export for backwards compatibility
export const DailyChart = TrendChart;

/* ==========================================================================
   2. SparkTrend — Micro-trends inside KPI cards (Refs 3 & 5)
   ========================================================================== */

export function SparkTrend({
  values,
  days,
  tone = "borg",
  variant = "stipple",
  inverted = false,
  height = 46,
  activeIndex,
  onHover,
  label = "Daily trend",
}) {
  const uid = useId().replace(/:/g, "");
  const wrapRef = useRef(null);
  const width = useMeasure(wrapRef, 220);
  const n = values.length;
  const t = toneOf(inverted ? "white" : tone);

  const padX = 4;
  const padT = 6;
  const padB = 3;
  const innerW = Math.max(40, width - padX * 2);
  const plotH = Math.max(20, height - padT - padB);
  const max = Math.max(1, ...values);

  const points = useMemo(() => {
    if (n === 0) return [];
    if (n === 1) return [{ x: padX + innerW / 2, y: padT + plotH * 0.5 }];
    return values.map((v, i) => ({
      x: padX + (i / (n - 1)) * innerW,
      y: padT + plotH - (v / max) * plotH,
    }));
  }, [values, n, innerW, plotH, max]);

  const handleMove = (event) => {
    if (!onHover || !n || !wrapRef.current) return;
    const rect = wrapRef.current.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = (event.clientX - rect.left - padX) / innerW;
    const idx = clampIndex(Math.round(ratio * (n - 1)), n);
    onHover(idx);
  };

  const activePt = activeIndex != null && points[activeIndex] ? points[activeIndex] : null;
  const lastPt = points[n - 1] ?? null;

  if (n < 2) return <div className="dash-spark-wrap is-empty" style={{ height }} aria-hidden="true" />;

  return (
    <div
      ref={wrapRef}
      className={`dash-spark-wrap${onHover ? " is-interactive" : ""}`}
      style={{ height }}
      aria-label={label}
      onPointerMove={handleMove}
      onPointerLeave={() => onHover && onHover(null)}
    >
      <svg className="dash-spark-svg" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        <defs>
          <linearGradient id={`${uid}-grad`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={t.main} stopOpacity={inverted ? "0.34" : "0.24"} />
            <stop offset="100%" stopColor={t.main} stopOpacity="0" />
          </linearGradient>
          <pattern id={`${uid}-stipple`} width="4" height="4" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="0.85" fill={t.main} fillOpacity={inverted ? "0.52" : "0.36"} />
          </pattern>
          {activePt && (
            <>
              <clipPath id={`${uid}-left`}>
                <rect x="0" y="0" width={activePt.x + 0.5} height={height} />
              </clipPath>
              <clipPath id={`${uid}-right`}>
                <rect x={activePt.x + 0.5} y="0" width={Math.max(0, width - activePt.x)} height={height} />
              </clipPath>
            </>
          )}
        </defs>

        {variant === "bars" ? (
          values.map((v, i) => {
            const slot = innerW / n;
            const bw = Math.max(2.5, Math.min(10, slot * 0.68));
            const bx = padX + i * slot + (slot - bw) / 2;
            const bh = Math.max(v > 0 ? 3 : 1.5, (v / max) * plotH);
            const by = padT + plotH - bh;
            const isActive = activeIndex === i;
            const dim = activeIndex != null && !isActive;
            return (
              <rect
                key={days?.[i] ?? i}
                x={bx}
                y={by}
                width={bw}
                height={bh}
                rx={Math.min(3, bw / 2)}
                fill={v > 0 ? t.main : inverted ? "rgba(255,255,255,0.22)" : "#e2e8f0"}
                opacity={dim ? 0.32 : v > 0 ? (isActive ? 1 : 0.85) : 0.6}
              />
            );
          })
        ) : (
          <>
            {/* Active / left portion */}
            <g clipPath={activePt ? `url(#${uid}-left)` : undefined}>
              <path d={smoothAreaPath(points, height - padB)} fill={`url(#${uid}-grad)`} />
              <path d={smoothAreaPath(points, height - padB)} fill={`url(#${uid}-stipple)`} />
              <path
                d={smoothPath(points)}
                fill="none"
                stroke={t.main}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>

            {/* Dimmed tail right of cursor */}
            {activePt && (
              <g clipPath={`url(#${uid}-right)`} opacity="0.28">
                <path
                  d={smoothPath(points)}
                  fill="none"
                  stroke={t.main}
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </g>
            )}

            {/* Vertical scrub hairline */}
            {activePt && (
              <line
                x1={activePt.x}
                y1={padT - 2}
                x2={activePt.x}
                y2={height - padB}
                stroke={inverted ? "rgba(255,255,255,0.55)" : "#94a3b8"}
                strokeWidth="1"
                strokeDasharray="2 2"
              />
            )}

            {/* Terminal or scrubbed luminous dot */}
            {(activePt ?? lastPt) && (
              <g>
                <circle
                  cx={(activePt ?? lastPt).x}
                  cy={(activePt ?? lastPt).y}
                  r="6.5"
                  fill={t.main}
                  opacity={inverted ? "0.28" : "0.18"}
                />
                <circle
                  cx={(activePt ?? lastPt).x}
                  cy={(activePt ?? lastPt).y}
                  r="3.2"
                  fill={t.main}
                  stroke={inverted ? "#0066cc" : "#ffffff"}
                  strokeWidth="1.6"
                />
              </g>
            )}
          </>
        )}
      </svg>
    </div>
  );
}

export const Sparkline = SparkTrend;

/* ==========================================================================
   3. RadialMixChart — Interactive dual-ring dot-matrix gauge (Ref 1 + Ref 4)
   ========================================================================== */

export function RadialMixChart({ parts, total, centerLabel = "Total rolls", activeKey, onSelect }) {
  const [internalKey, setInternalKey] = useState(null);
  const focusedKey = activeKey !== undefined ? activeKey : internalKey;
  const setFocus = (key) => {
    if (onSelect) onSelect(key);
    else setInternalKey(key);
  };

  // Two concentric rings spanning a 260° open-bottom arc (inspired by Ref 1 Hyper Charts)
  const rings = useMemo(() => {
    const startDeg = -220;
    const sweepDeg = 260;
    const makeRing = (count, radius, dotR) => {
      const assigned = total > 0 ? apportionDots(parts, count) : [];
      return Array.from({ length: count }, (_, idx) => {
        const frac = count > 1 ? idx / (count - 1) : 0.5;
        const rad = ((startDeg + frac * sweepDeg) * Math.PI) / 180;
        return {
          x: 105 + Math.cos(rad) * radius,
          y: 106 + Math.sin(rad) * radius,
          r: dotR,
          part: assigned[idx] ?? null,
        };
      });
    };
    return [
      ...makeRing(30, 86, 5.0),
      ...makeRing(22, 70, 4.1),
    ];
  }, [parts, total]);

  const activePart = focusedKey ? parts.find((p) => p.key === focusedKey) : null;
  const activeTone = activePart ? toneOf(activePart.tone) : TONES.borg;
  const activeShare = activePart && total > 0 ? activePart.value / total : null;

  return (
    <div className="dash-radial-wrap" onMouseLeave={() => setFocus(null)}>
      <svg
        className="dash-radial"
        viewBox="0 0 210 184"
        role="img"
        aria-label={`${centerLabel}: ${fmt(total)}`}
      >
        {/* Subtle ambient aura behind center */}
        <defs>
          <radialGradient id="dash-radial-aura" cx="50%" cy="54%" r="48%">
            <stop offset="0%" stopColor={activeTone.main} stopOpacity={total > 0 ? "0.11" : "0.04"} />
            <stop offset="100%" stopColor={activeTone.main} stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="105" cy="104" r="88" fill="url(#dash-radial-aura)" />

        {rings.map((dot, idx) => {
          const part = dot.part;
          const isMatch = !focusedKey || (part && part.key === focusedKey);
          const isHighlight = Boolean(focusedKey && part && part.key === focusedKey);
          const tone = part ? toneOf(part.tone) : null;
          return (
            <circle
              key={idx}
              cx={dot.x}
              cy={dot.y}
              r={isHighlight ? dot.r * 1.16 : dot.r}
              fill={part ? tone.main : "#e5edf6"}
              opacity={part ? (isMatch ? 0.96 : 0.2) : 0.7}
              className={part ? "dash-radial-dot is-hit" : "dash-radial-dot"}
              style={isHighlight && tone ? { filter: `drop-shadow(0 0 5px ${tone.glow})` } : undefined}
              onMouseEnter={() => part && setFocus(part.key)}
              onClick={() => part && setFocus(focusedKey === part.key ? null : part.key)}
            />
          );
        })}
      </svg>

      <div className="dash-radial-center">
        <span className="dash-radial-eyebrow">
          {activePart ? activePart.label : centerLabel}
        </span>
        <span
          className="dash-radial-total"
          style={activePart ? { color: activeTone.main } : undefined}
        >
          {activePart ? fmt(activePart.value) : fmt(total)}
        </span>
        <span className="dash-radial-sub">
          {activePart
            ? `${fmtPct(activeShare)} of rolls`
            : total > 0
              ? "Hover to inspect"
              : "No rolls yet"}
        </span>
      </div>
    </div>
  );
}

export const DonutChart = RadialMixChart;

/* ==========================================================================
   4. SegmentedBar — Capsule allocation pills (Ref 4) & LED meters (Refs 2, 5)
   ========================================================================== */

export function SegmentedBar({
  parts,
  value = 0,
  max = 100,
  tone = "borg",
  variant = "pills",
  segments = 20,
  activeKey,
  onSelect,
  inverted = false,
  label,
}) {
  if (variant === "led") {
    const pct = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
    const filled = Math.round(pct * segments);
    const t = toneOf(inverted ? "white" : tone);
    return (
      <div
        className={`dash-led-bar${inverted ? " is-inverted" : ""}`}
        role="img"
        aria-label={label ?? `${Math.round(pct * 100)}%`}
        style={{ "--led-cols": segments }}
      >
        {Array.from({ length: segments }, (_, i) => {
          const on = i < filled;
          const isHead = on && i === filled - 1;
          return (
            <span
              key={i}
              className={`dash-led-cell${on ? " is-on" : ""}${isHead ? " is-head" : ""}`}
              style={
                on
                  ? {
                      background: isHead ? t.bright : t.main,
                      opacity: inverted ? 0.8 + (i / Math.max(1, filled)) * 0.2 : 0.72 + (i / Math.max(1, filled)) * 0.28,
                      boxShadow: isHead ? `0 0 8px ${t.glow}` : undefined,
                    }
                  : undefined
              }
            />
          );
        })}
      </div>
    );
  }

  // Pills variant (Ref 4 segmented allocation bar)
  const total = (parts ?? []).reduce((s, part) => s + part.value, 0);
  if (!total) return <div className="dash-seg-bar is-empty" aria-label={`${label}: no data`} />;

  return (
    <div
      className="dash-seg-bar"
      role="img"
      aria-label={`${label}: ${parts
        .map((part) => `${part.label} ${Math.round((part.value / total) * 100)}%`)
        .join(", ")}`}
    >
      {parts.map((part) => {
        const share = part.value / total;
        if (share <= 0) return null;
        const isMatch = !activeKey || activeKey === part.key;
        const isFocus = activeKey === part.key;
        const t = toneOf(part.tone);
        return (
          <span
            key={part.key}
            className={`dash-seg-pill${onSelect ? " is-interactive" : ""}${isFocus ? " is-active" : ""}`}
            style={{
              flexGrow: share,
              background: `linear-gradient(90deg, ${t.main}, ${t.bright})`,
              opacity: isMatch ? 1 : 0.24,
              boxShadow: isFocus ? `0 2px 10px ${t.glow}` : undefined,
            }}
            title={`${part.label}: ${fmt(part.value)} (${fmtPct(share)})`}
            onMouseEnter={() => onSelect && onSelect(part.key)}
            onMouseLeave={() => onSelect && onSelect(null)}
            onClick={() => onSelect && onSelect(activeKey === part.key ? null : part.key)}
          />
        );
      })}
    </div>
  );
}

export function MixBar({ parts, label, activeKey, onSelect }) {
  return <SegmentedBar parts={parts} label={label} activeKey={activeKey} onSelect={onSelect} variant="pills" />;
}

/* ==========================================================================
   5. WeekdayCadence — 7-day Mon–Sun rhythm capsules (Refs 2, 5, 6)
   ========================================================================== */

export function WeekdayCadence({ weekdays, poolDays }) {
  const [hovered, setHovered] = useState(null);
  const maxRolls = Math.max(0.001, ...weekdays.map((w) => w.rolls));
  const peakIdx = weekdays.reduce((best, w, i) => (w.rolls > weekdays[best].rolls ? i : best), 0);
  const hasData = weekdays.some((w) => w.rolls > 0);
  const shownIdx = hovered != null ? hovered : hasData ? peakIdx : null;
  const shown = shownIdx != null ? weekdays[shownIdx] : null;

  return (
    <div className="dash-cadence">
      <div className="dash-cadence-meta">
        {shown ? (
          <>
            <span className="dash-cadence-day">
              {shown.label}
              {shownIdx === peakIdx && hasData && <em>Peak</em>}
            </span>
            <span className="dash-cadence-stat">
              <b>{fmtDec(shown.rolls)}</b> rolls/day
              <i>·</i>
              <b>{fmtDec(shown.members)}</b> signups/day
            </span>
          </>
        ) : (
          <span className="dash-cadence-empty">No full days in window yet ({poolDays}d)</span>
        )}
      </div>

      <div
        className="dash-cadence-bars"
        role="group"
        aria-label="Average rolls by day of the week"
        onMouseLeave={() => setHovered(null)}
      >
        {weekdays.map((day, idx) => {
          const pct = hasData ? Math.max(day.rolls > 0 ? 12 : 4, (day.rolls / maxRolls) * 100) : 6;
          const isPeak = hasData && idx === peakIdx;
          const isActive = hovered === idx;
          const isDim = hovered != null && hovered !== idx;
          return (
            <button
              key={day.label}
              type="button"
              className={`dash-cadence-col${isPeak ? " is-peak" : ""}${isActive ? " is-active" : ""}${isDim ? " is-dim" : ""}`}
              onMouseEnter={() => setHovered(idx)}
              onFocus={() => setHovered(idx)}
              onBlur={() => setHovered(null)}
              aria-label={`${day.label}: ${fmtDec(day.rolls)} average rolls, ${fmtDec(day.members)} average signups`}
            >
              <span className="dash-cadence-track" aria-hidden="true">
                <span className="dash-cadence-fill" style={{ height: `${pct}%` }} />
              </span>
              <span className="dash-cadence-label">{day.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
