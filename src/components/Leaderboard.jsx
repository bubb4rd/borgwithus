import React from "react";
import { useLikes } from "../context/LikesContext";
import useReveal from "../lib/useReveal";
import LikeButton from "./LikeButton";

const STATUS_COPY = {
  loading: "Counting likes…",
  error: "Couldn't load the leaderboard right now.",
  offline: "The leaderboard is offline right now.",
  empty: "No likes yet. Roll a BORG and be the first.",
};

export default function Leaderboard() {
  const { leaderboard, reloadLeaderboard } = useLikes();
  const [revealRef, visible] = useReveal();
  const rows = Array.isArray(leaderboard?.rows) ? leaderboard.rows : [];
  const status = leaderboard.status === "ready" && rows.length === 0 ? "empty" : leaderboard.status;

  const podium = rows.slice(0, 3);
  const rest = rows.slice(3);

  return (
    <section
      ref={revealRef}
      id="leaderboard"
      className={`leaderboard reveal-group${visible ? " is-visible" : ""}`}
    >
      <div className="wrap">
        <div className="leaderboard-header reveal">
          <h2 className="section-heading">Top BORGs</h2>
        </div>

        {status === "ready" ? (
          <>
            {podium.length > 0 && (
              <ol className="podium-grid">
                {podium.map((row, i) => (
                  <li
                    key={row.name}
                    className={`podium-card${i === 0 ? " is-first" : i === 1 ? " is-second" : ""} reveal-scale`}
                    style={{ "--reveal-delay": `${90 + i * 95}ms` }}
                  >
                    <div className="podium-top">
                      <span className="podium-rank">#{i + 1}</span>
                      <LikeButton name={row.name} count={row.likes} from="/#leaderboard" />
                    </div>
                    <p className="podium-name">{row.name}</p>
                  </li>
                ))}
              </ol>
            )}

            {rest.length > 0 && (
              <ol className="board-list-card reveal reveal-d3" start={4}>
                {rest.map((row, i) => (
                  <li className="board-row" key={row.name}>
                    <span className="board-rank">{String(i + 4).padStart(2, "0")}</span>
                    <span className="board-name">{row.name}</span>
                    <LikeButton name={row.name} count={row.likes} from="/#leaderboard" />
                  </li>
                ))}
              </ol>
            )}
          </>
        ) : (
          <div className={`board-status${status === "loading" ? " is-loading" : ""}`} role="status">
            <p>{STATUS_COPY[status]}</p>
            {status === "error" && reloadLeaderboard && (
              <div className="board-status-actions">
                <button type="button" className="btn btn-secondary btn-sm" onClick={reloadLeaderboard}>
                  Try again
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
