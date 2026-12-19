import React, { useEffect, useState } from "react";
import TroubleMark from "../../components/TroubleMark";
import "./AdminLoading.css";

// FigCraft / Admin motion / Float. Keep the artwork separate from the live text.
function FloatingTrouble() {
  return (
    <svg className="admin-float" viewBox="0 0 200 172" aria-hidden="true">
      <ellipse className="admin-float-ripple" cx="100" cy="149" rx="48" ry="5" fill="#cbe9ff" />
      <circle className="admin-float-bubble" cx="34" cy="96" r="5" fill="var(--blue-ice)" />
      <circle className="admin-float-ring" cx="167" cy="80" r="6" fill="none" stroke="#74ceff" strokeWidth="3" />
      <path className="admin-float-glint" d="M49 43 Q50 49 56 50 Q50 51 49 57 Q48 51 42 50 Q48 49 49 43Z" />
      <path className="admin-float-spark" d="M154 105 Q155 112 162 113 Q155 114 154 121 Q153 114 146 113 Q153 112 154 105Z" />
      <g className="admin-float-mark">
        <TroubleMark x="54" y="40" size={92} />
      </g>
    </svg>
  );
}

export function AdminLoading({ label, inline = false, children }) {
  const [phase, setPhase] = useState("waiting");

  // Only delay showing the indicator. The parent unmounts it as soon as the request settles.
  useEffect(() => {
    const show = setTimeout(() => setPhase("visible"), 180);
    const slow = inline ? null : setTimeout(() => setPhase("slow"), 5000);
    return () => {
      clearTimeout(show);
      clearTimeout(slow);
    };
  }, [inline]);

  return (
    <div className={inline ? "admin-state is-inline" : "admin-state"}>
      <div role="status">
        {phase !== "waiting" && (
          <>
            <FloatingTrouble />
            <p className="admin-state-title">{label}</p>
            {phase === "slow" && <p className="admin-state-note">This is taking longer than usual.</p>}
          </>
        )}
      </div>
      {phase !== "waiting" && children}
    </div>
  );
}

export function AdminPageState({ page, status, error, onRetry }) {
  if (status !== "error") return <AdminLoading label={`Loading ${page}…`} />;

  const offline = navigator.onLine === false;
  return (
    <div className="admin-state">
      <div role="alert">
        <span className="admin-state-alert" aria-hidden="true">!</span>
        <h2 className="admin-state-title">{offline ? "You’re offline" : `Couldn’t load ${page}`}</h2>
        <p className="admin-state-note">
          {offline ? "Reconnect to the internet, then try again." : error || "Check your connection and try again."}
        </p>
      </div>
      <button type="button" className="btn btn-primary" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}
