import React from "react";
import { useAuth } from "../context/AuthContext";
import { useDislikes } from "../context/DislikesContext";
import { useLikes } from "../context/LikesContext";
import ThumbIcon from "./ThumbIcon";

export default function DislikeButton({ name, compact = false, disabled = false }) {
  const { user, online } = useAuth();
  const { liked, toggleLike } = useLikes();
  const { disliked, setDislike } = useDislikes();
  if (!online || !user) return null;

  const isLiked = liked.has(name);
  const isDisliked = !disabled && !isLiked && disliked.has(name);
  const onClick = () => {
    if (isDisliked) {
      setDislike(name, false);
      return;
    }
    if (isLiked) toggleLike(name);
    setDislike(name, true);
  };

  return (
    <button
      type="button"
      className={`like-btn${compact ? " is-icon" : ""}${isDisliked ? " is-disliked" : ""}`}
      disabled={disabled}
      aria-pressed={disabled ? undefined : isDisliked}
      aria-label={disabled ? "Dislike" : `Dislike ${name}`}
      title={compact ? (disabled ? "Nothing to rate yet" : isDisliked ? "Disliked" : "Dislike") : undefined}
      onClick={onClick}
    >
      <ThumbIcon className="like-icon" down filled={isDisliked} />
      {!compact && <span>{isDisliked ? "Disliked" : "Dislike"}</span>}
    </button>
  );
}
