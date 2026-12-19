import React from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLikes } from "../context/LikesContext";
import ThumbIcon from "./ThumbIcon";

// Pass `count` to show the like total in leaderboard pills.
// `compact` renders a circular icon-only thumbs-up (configurator & community wall).
export default function LikeButton({ name, count, from = "/", compact = false, disabled = false }) {
  const { user, online } = useAuth();
  const { liked, toggleLike } = useLikes();
  if (!online) return null;

  const isLiked = !disabled && liked.has(name);
  const showCount = count !== undefined;
  const content = showCount ? (
    <>
      <span>{count}</span>
      <ThumbIcon className="like-icon" filled={isLiked || !user} />
    </>
  ) : (
    <>
      <ThumbIcon className="like-icon" filled={isLiked} />
      {!compact && <span>{isLiked ? "Liked" : "Like"}</span>}
    </>
  );

  const countLabel = showCount ? `, ${count} ${count === 1 ? "like" : "likes"}` : "";
  const className = `like-btn${compact ? " is-icon" : ""}`;

  if (disabled) {
    return (
      <button type="button" className={className} disabled aria-label="Like" title="Nothing to like yet">
        {content}
      </button>
    );
  }

  if (!user) {
    if (showCount) {
      return (
        <span className="like-count" role="img" aria-label={`${count} ${count === 1 ? "like" : "likes"}`}>
          {content}
        </span>
      );
    }
    return (
      <Link
        to="/login"
        state={{ from }}
        className={className}
        aria-label={`Log in to like ${name}${countLabel}`}
        title={compact ? "Log in to like" : undefined}
      >
        {content}
      </Link>
    );
  }

  return (
    <button
      type="button"
      className={`${className}${isLiked ? " is-liked" : ""}`}
      aria-pressed={isLiked}
      aria-label={`Like ${name}${countLabel}`}
      title={compact ? (isLiked ? "Liked" : "Like") : undefined}
      onClick={() => toggleLike(name)}
    >
      {content}
    </button>
  );
}
