import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "./AuthContext";
import { BorgAiContext, useBorgAiController } from "../lib/useBorgAi";

const EMPTY_JUG_DRAFT = { source: "classic", name: null, flavourName: null };

const jugDraftKey = (userId) => `borg_jug_draft:${userId ?? "guest"}`;

function readJugDraft(userId) {
  try {
    const raw = window.sessionStorage.getItem(jugDraftKey(userId));
    if (!raw) return EMPTY_JUG_DRAFT;
    const parsed = JSON.parse(raw);
    const source = parsed?.source === "ai" ? "ai" : "classic";
    const name =
      parsed?.name && typeof parsed.name.text === "string"
        ? {
            text: parsed.name.text,
            source: parsed.name.source === "ai" ? "ai" : "classic",
            ...(parsed.name.rollId != null ? { rollId: parsed.name.rollId } : {}),
          }
        : null;
    const flavourName = typeof parsed?.flavourName === "string" ? parsed.flavourName : null;
    return { source, name, flavourName };
  } catch {
    return EMPTY_JUG_DRAFT;
  }
}

function writeJugDraft(userId, draft) {
  try {
    window.sessionStorage.setItem(jugDraftKey(userId), JSON.stringify(draft));
  } catch {
    // Session storage unavailable; in-memory context still persists across SPA routes.
  }
}

export function BorgAiProvider({ children }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const ai = useBorgAiController(userId);
  const [jugDraft, setJugDraftState] = useState(() => readJugDraft(userId));

  useEffect(() => {
    setJugDraftState(readJugDraft(userId));
  }, [userId]);

  const setJugDraft = useCallback(
    (updater) => {
      setJugDraftState((current) => {
        const next = typeof updater === "function" ? updater(current) : updater;
        writeJugDraft(userId, next);
        return next;
      });
    },
    [userId]
  );

  // If the member signed out while viewing an AI roll, drop the AI selection cleanly.
  useEffect(() => {
    if (userId) return;
    setJugDraft((current) =>
      current.source === "ai" || current.name?.source === "ai"
        ? { ...current, source: "classic", name: current.name?.source === "ai" ? null : current.name }
        : current
    );
  }, [userId, setJugDraft]);

  const value = useMemo(
    () => ({
      ...ai,
      jugDraft,
      setJugDraft,
    }),
    [ai, jugDraft, setJugDraft]
  );

  return <BorgAiContext.Provider value={value}>{children}</BorgAiContext.Provider>;
}
