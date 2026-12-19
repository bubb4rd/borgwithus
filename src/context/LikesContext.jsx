import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "./AuthContext";
import { useDislikes } from "./DislikesContext";

const LEADERBOARD_SIZE = 10;

const LikesContext = createContext(null);

export function LikesProvider({ children }) {
  const { user } = useAuth();
  const { clearDislike } = useDislikes();
  const userId = user?.id ?? null;
  const [liked, setLiked] = useState(() => new Set());
  const [leaderboard, setLeaderboard] = useState({
    status: supabase ? "loading" : "offline",
    rows: [],
  });
  const latestLeaderboard = useRef(0);
  const inFlight = useRef(new Set());

  const loadLeaderboard = useCallback(async () => {
    if (!supabase) return;
    const id = ++latestLeaderboard.current;
    try {
      const { data, error } = await supabase
        .from("borg_like_counts")
        .select("name, likes")
        .order("likes", { ascending: false })
        .order("name")
        .limit(LEADERBOARD_SIZE);
      if (id !== latestLeaderboard.current) return;
      setLeaderboard(
        error ? { status: "error", rows: [] } : { status: "ready", rows: Array.isArray(data) ? data : [] }
      );
    } catch {
      if (id !== latestLeaderboard.current) return;
      setLeaderboard({ status: "error", rows: [] });
    }
  }, []);

  useEffect(() => {
    loadLeaderboard();
  }, [loadLeaderboard]);

  useEffect(() => {
    setLiked(new Set());
    if (!supabase || !userId) return undefined;

    let active = true;
    supabase
      .from("borg_likes")
      .select("name")
      .then(({ data }) => {
        if (active && Array.isArray(data)) setLiked(new Set(data.map((row) => row.name)));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [userId]);

  const toggleLike = useCallback(
    async (name) => {
      if (!supabase || !userId || !name || inFlight.current.has(name)) return;
      inFlight.current.add(name);

      const wasLiked = liked.has(name);
      const flip = (likeIt) =>
        setLiked((current) => {
          const next = new Set(current);
          if (likeIt) next.add(name);
          else next.delete(name);
          return next;
        });

      flip(!wasLiked);
      // A name is liked or disliked, not both.
      if (!wasLiked) clearDislike(name);
      try {
        const { error } = wasLiked
          ? await supabase.from("borg_likes").delete().eq("user_id", userId).eq("name", name)
          : await supabase.from("borg_likes").insert({ user_id: userId, name });

        // 23505: the like already exists (another tab got there first), so it is liked either way.
        if (error && error.code !== "23505") flip(wasLiked);
      } catch {
        flip(wasLiked);
      } finally {
        inFlight.current.delete(name);
        loadLeaderboard();
      }
    },
    [liked, userId, loadLeaderboard, clearDislike]
  );

  const value = useMemo(
    () => ({ liked, leaderboard, toggleLike, reloadLeaderboard: loadLeaderboard }),
    [liked, leaderboard, toggleLike, loadLeaderboard]
  );

  return <LikesContext.Provider value={value}>{children}</LikesContext.Provider>;
}

export function useLikes() {
  return useContext(LikesContext);
}
