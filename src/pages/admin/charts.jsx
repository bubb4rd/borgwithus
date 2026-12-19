import React, { useEffect, useState } from "react";
import { fmt, fmtDay, fmtDec, niceScale, parseDay } from "./metrics";

const clampIndex = (i, n) => Math.max(0, Math.min(n - 1, i));

function xLabels(days) {
  const n = days.length;
  const step = n <= 14 ? 1 : n <= 31 ? 3 : 10;
  const labels = [];
  for (let back = 0; back < n; back += step) {
    const i = n - 1 - back;
    labels.push({
      i,
      minor: n > 7 && (back / step) % 2 === 1,
      text:
        n <= 14 ? (
          fmtDay(days[i], { day: "numeric" })
        ) : (
          fmtDay(days[i], { month: "short", day: "numeric" })
        ),
    });
  }
  return labels;
}

// Daily stacked bars with optional previous-period ghost line, average line, and second line.
export function DailyChart({ days, layers, ghost, avg, line, tip, label, empty, height = 240 }) {
  const [active, setActive] = useState(null);
  const n = days.length;

  useEffect(() => {
    setActive(null);
  }, [n]);

  const activeIndex =
    active != null && Number.isInteger(active) && active >= 0 && active < n ? active : null;
  const totals = days.map((_, i) => layers.reduce((s, layer) => s + layer.values[i], 0));
  const scale = niceScale(Math.max(0, ...totals, ...(ghost ?? [])));
  const y = (v) => 100 - (v / scale.max) * 100;
  const gap = n <= 14 ? 0.36 : n <= 31 ? 0.24 : 0.16;

  let linePoints = null;
  if (line && n > 0) {
    const lo = Math.min(...line.values);
    const hi = Math.max(...line.values);
    const span = hi - lo || 1;
    linePoints = line.values.map((v, i) => ({
      x: i * 10 + 5,
      y: hi === lo ? 50 : 88 - ((v - lo) / span) * 76,
    }));
  }

  const pick = (event) => {
    if (!n) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const ratio = (event.clientX - rect.left) / rect.width;
    if (!Number.isFinite(ratio)) return;
    setActive(clampIndex(Math.floor(ratio * n), n));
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

  const tipAlign =
    activeIndex == null ? "" : activeIndex < n * 0.25 ? " is-left" : activeIndex > n * 0.75 ? " is-right" : "";

  return (
    <div className="dash-chart" style={{ "--dash-chart-h": `${height}px` }}>
      <div
        className="dash-chart-plot"
        role="group"
        tabIndex={0}
        aria-label={`${label}. Use left and right arrow keys to read each day.`}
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
          {scale.ticks.map((tick) => (
            <span key={tick} style={{ bottom: `${(tick / scale.max) * 100}%` }}>
              <em>{fmt(tick)}</em>
            </span>
          ))}
        </div>

        <svg
          className="dash-chart-svg"
          viewBox={`0 0 ${Math.max(n, 1) * 10} 100`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {activeIndex != null && (
            <rect className="dash-chart-hover" x={activeIndex * 10} y="0" width="10" height="100" />
          )}
          {days.map((day, i) => {
            let base = 0;
            return (
              <g key={day} className={activeIndex != null && activeIndex !== i ? "is-dim" : ""}>
                {layers.map((layer) => {
                  const v = layer.values[i];
                  if (!v) return null;
                  const top = base + v;
                  const rect = (
                    <rect
                      key={layer.key}
                      className={`dash-fill-${layer.tone}`}
                      x={i * 10 + gap * 5}
                      width={10 * (1 - gap)}
                      y={y(top)}
                      height={y(base) - y(top)}
                      rx="1.2"
                    />
                  );
                  base = top;
                  return rect;
                })}
              </g>
            );
          })}
          {ghost && n > 1 && (
            <polyline
              className="dash-chart-ghost"
              points={ghost.map((v, i) => `${i * 10 + 5},${y(v)}`).join(" ")}
              vectorEffect="non-scaling-stroke"
            />
          )}
          {linePoints && n > 1 && (
            <polyline
              className={`dash-chart-line dash-stroke-${line.tone}`}
              points={linePoints.map((p) => `${p.x},${p.y}`).join(" ")}
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>

        {avg > 0 && (
          <div className="dash-chart-avg" style={{ bottom: `${(avg / scale.max) * 100}%` }} aria-hidden="true">
            <em>avg {fmtDec(avg)}</em>
          </div>
        )}

        {linePoints && activeIndex != null && (
          <span
            className={`dash-chart-dot dash-bg-${line.tone}`}
            style={{ left: `${((activeIndex + 0.5) / n) * 100}%`, top: `${linePoints[activeIndex].y}%` }}
            aria-hidden="true"
          />
        )}

        {totals.every((v) => v === 0) && <p className="dash-chart-empty">{empty}</p>}

        {activeIndex != null && (
          <div
            className={`dash-tip${tipAlign}`}
            style={{ left: `${((activeIndex + 0.5) / n) * 100}%` }}
            role="status"
          >
            <p className="dash-tip-day">
              {parseDay(days[activeIndex]).toLocaleDateString(undefined, {
                weekday: "short",
                month: "short",
                day: "numeric",
              })}
              {activeIndex === n - 1 && " · today"}
            </p>
            {tip(activeIndex)}
          </div>
        )}
      </div>

      <div className="dash-chart-x" aria-hidden="true">
        {xLabels(days).map(({ i, minor, text }) => (
          <span
            key={i}
            className={`${minor ? "is-minor" : ""}${i === n - 1 ? " is-today" : ""}`}
            style={{ left: `${((i + 0.5) / n) * 100}%` }}
          >
            {text}
          </span>
        ))}
      </div>
    </div>
  );
}

// Crisp SVG Donut chart for the Admin Redesign v2 Roll mix card.
export function DonutChart({ parts, total, centerLabel = "Total rolls" }) {
  const radius = 64;
  const strokeWidth = 22;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="dash-donut-wrap">
      <svg className="dash-donut" viewBox="0 0 180 180" role="img" aria-label={`${centerLabel}: ${fmt(total)}`}>
        <circle
          cx="90"
          cy="90"
          r={radius}
          fill="none"
          stroke="#e8eff8"
          strokeWidth={strokeWidth}
        />
        {total > 0 &&
          parts.map((part) => {
            const share = part.value / total;
            if (share <= 0) return null;
            const length = share * circumference;
            const dashOffset = -offset;
            offset += length;
            return (
              <circle
                key={part.key}
                cx="90"
                cy="90"
                r={radius}
                fill="none"
                className={`dash-stroke-${part.tone}`}
                strokeWidth={strokeWidth}
                strokeDasharray={`${Math.max(0, length - 2)} ${circumference}`}
                strokeDashoffset={dashOffset}
                transform="rotate(-90 90 90)"
              />
            );
          })}
      </svg>
      <div className="dash-donut-center">
        <span className="dash-donut-total">{fmt(total)}</span>
        <span className="dash-donut-label">{centerLabel}</span>
      </div>
    </div>
  );
}

export function Sparkline({ values, tone }) {
  const n = values.length;
  if (n < 2) return <span className="dash-spark" aria-hidden="true" />;
  const max = Math.max(1, ...values);
  const points = values.map((v, i) => `${(i / (n - 1)) * 100},${29 - (v / max) * 27}`).join(" ");
  return (
    <svg className="dash-spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
      <polygon className={`dash-fill-${tone} dash-spark-area`} points={`0,30 ${points} 100,30`} />
      <polyline
        className={`dash-stroke-${tone} dash-spark-line`}
        points={points}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export function MixBar({ parts, label }) {
  const total = parts.reduce((s, part) => s + part.value, 0);
  if (!total) return <div className="dash-mix-bar is-empty" aria-label={`${label}: no data`} />;
  return (
    <div
      className="dash-mix-bar"
      role="img"
      aria-label={`${label}: ${parts
        .map((part) => `${part.label} ${Math.round((part.value / total) * 100)}%`)
        .join(", ")}`}
    >
      {parts.map((part) => {
        const share = part.value / total;
        return share > 0 ? (
          <span key={part.key} className={`dash-bg-${part.tone}`} style={{ flexGrow: share }}>
            {share >= 0.12 ? `${Math.round(share * 100)}%` : ""}
          </span>
        ) : null;
      })}
    </div>
  );
}
