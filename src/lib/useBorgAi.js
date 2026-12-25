import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useBorgs } from "../context/BorgsContext";
import { experimentTags } from "./generatorExperiment";
import { supabase } from "./supabase";

const DEFAULT_AI_LIMIT = 5;
export const WARMING_THRESHOLD_MS = 6000;
export const POLL_FAST_MS = 1200;
export const POLL_SLOW_MS = 2000;
const FAST_POLL_WINDOW_MS = 12_000;
const VISIBILITY_REFRESH_MS = 15_000;

export const BorgAiContext = createContext(null);

const watchedKey = (userId) => `borg_ai_watched_gen:${userId}`;

function readWatchedId(userId) {
  if (!userId) return null;
  try {
    const raw = window.localStorage.getItem(watchedKey(userId));
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeWatchedId(userId, id) {
  if (!userId) return;
  try {
    if (id == null) window.localStorage.removeItem(watchedKey(userId));
    else window.localStorage.setItem(watchedKey(userId), String(id));
  } catch {
    // Storage unavailable (private browsing / quota); in-memory state still works.
  }
}

function parseTimestamp(iso) {
  const parsed = typeof iso === "string" ? Date.parse(iso) : NaN;
  return Number.isFinite(parsed) ? parsed : Date.now();
}

function normalizeHistory(rows) {
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((row) => row && typeof row.name === "string" && row.name.trim())
    .map((row) => ({
      id: row.id,
      name: row.name,
      theme: typeof row.theme === "string" ? row.theme : "",
      today: Boolean(row.today),
      createdAt: row.created_at ?? row.createdAt ?? null,
    }));
}

function isMissingRpcError(error) {
  if (!error) return false;
  const code = String(error.code ?? "");
  const message = String(error.message ?? "");
  return code === "PGRST202" || code === "42883" || /could not find the function|does not exist/i.test(message);
}

// Core BORG AI controller: manages daily credits, durable server-tracked generations, polling
// across page switches / reloads / tab visibility changes, and the member's recent roll history.
// Mounted once at App root by BorgAiProvider, and usable standalone in isolated tests.
export function useBorgAiController(userId) {
  const borgs = useBorgs();
  const avoid = useMemo(() => borgs?.avoid ?? [], [borgs?.avoid]);
  const [result, setResult] = useState(null);
  const [selectedRollId, setSelectedRollId] = useState(null);
  const [history, setHistory] = useState([]);
  const [credits, setCredits] = useState(null);
  const [pending, setPending] = useState(null);
  const [warming, setWarming] = useState(false);
  const [error, setError] = useState(null);
  const [theme, setTheme] = useState("");
  const [unseenFinish, setUnseenFinish] = useState(null);

  const busyRef = useRef(false);
  const refreshingRef = useRef(false);
  const activeUserRef = useRef(userId);
  const pendingRef = useRef(pending);
  const resultRef = useRef(result);
  const themeRef = useRef(theme);
  const watchedIdRef = useRef(null);
  const waitersRef = useRef([]);
  const lastSyncRef = useRef(0);

  activeUserRef.current = userId;
  pendingRef.current = pending;
  resultRef.current = result;
  themeRef.current = theme;

  const loading = Boolean(pending);

  const resolveWaiters = useCallback((id, value) => {
    const remaining = [];
    for (const waiter of waitersRef.current) {
      if (id == null || waiter.id == null || waiter.id === id) {
        waiter.resolve(value);
      } else {
        remaining.push(waiter);
      }
    }
    waitersRef.current = remaining;
  }, []);

  const waitForGeneration = useCallback((id) => {
    return new Promise((resolve) => {
      waitersRef.current.push({ id, resolve });
    });
  }, []);

  const setWatchedId = useCallback((forUserId, id) => {
    watchedIdRef.current = id;
    writeWatchedId(forUserId, id);
  }, []);

  // Track cold-start warming threshold accurately from the generation's real start time so
  // returning to an in-progress roll shows the warming note right on schedule.
  useEffect(() => {
    if (!pending) {
      setWarming(false);
      return undefined;
    }
    const elapsed = Date.now() - pending.startedAt;
    if (elapsed >= WARMING_THRESHOLD_MS) {
      setWarming(true);
      return undefined;
    }
    setWarming(false);
    const timer = setTimeout(() => setWarming(true), WARMING_THRESHOLD_MS - elapsed);
    return () => clearTimeout(timer);
  }, [pending]);

  const applySnapshot = useCallback(
    (snapshot, forUserId) => {
      if (!snapshot || activeUserRef.current !== forUserId) return;

      lastSyncRef.current = Date.now();

      if (typeof snapshot.remaining === "number") {
        setCredits((current) => ({
          limit:
            typeof snapshot.limit === "number"
              ? snapshot.limit
              : (current?.limit ?? DEFAULT_AI_LIMIT),
          remaining: snapshot.remaining,
        }));
      }

      const nextHistory = normalizeHistory(snapshot.history);
      if (Array.isArray(snapshot.history)) {
        setHistory(nextHistory);
      }

      const hasJobFields =
        "pending" in snapshot || "latest" in snapshot || "history" in snapshot;
      if (!hasJobFields) return;

      const serverPending = snapshot.pending;
      if (serverPending && serverPending.id != null) {
        const nextPending = {
          id: serverPending.id,
          theme: typeof serverPending.theme === "string" ? serverPending.theme : "",
          startedAt: parseTimestamp(serverPending.started_at),
        };
        setWatchedId(forUserId, nextPending.id);
        setPending((current) =>
          current && current.id === nextPending.id && current.startedAt === nextPending.startedAt
            ? current
            : nextPending
        );
        setError(null);
        if (nextPending.theme && !themeRef.current) {
          setTheme(nextPending.theme);
        }
        return;
      }

      // No generation is pending on the server.
      const watchedId = watchedIdRef.current ?? readWatchedId(forUserId);
      const localPendingId = pendingRef.current?.id ?? null;
      const trackingId = localPendingId ?? watchedId;
      const recoveredFromAway = localPendingId == null && watchedId != null;

      if (trackingId != null) {
        const latest = snapshot.latest ?? null;
        const matchedLatest =
          latest && (latest.id === trackingId || latest.id > trackingId) ? latest : null;
        const matchedHistory = nextHistory.find((row) => row.id === trackingId) ?? null;

        setPending(null);
        setWatchedId(forUserId, null);

        if (matchedLatest?.outcome === "named" && matchedLatest.name) {
          setResult(matchedLatest.name);
          setSelectedRollId(matchedLatest.id);
          setError(null);
          setUnseenFinish({
            id: matchedLatest.id,
            outcome: "named",
            name: matchedLatest.name,
            error: null,
            recovered: recoveredFromAway,
          });
          resolveWaiters(trackingId, matchedLatest.name);
        } else if (matchedHistory) {
          setResult(matchedHistory.name);
          setSelectedRollId(matchedHistory.id);
          setError(null);
          setUnseenFinish({
            id: matchedHistory.id,
            outcome: "named",
            name: matchedHistory.name,
            error: null,
            recovered: recoveredFromAway,
          });
          resolveWaiters(trackingId, matchedHistory.name);
        } else if (
          matchedLatest &&
          (matchedLatest.outcome === "refunded" || matchedLatest.outcome === "charged")
        ) {
          const message = matchedLatest.error || "BORG AI came up empty. Try again.";
          setError(message);
          setUnseenFinish({
            id: matchedLatest.id,
            outcome: matchedLatest.outcome,
            name: null,
            error: message,
            recovered: recoveredFromAway,
          });
          resolveWaiters(trackingId, null);
        } else {
          resolveWaiters(trackingId, null);
        }
        return;
      }

      // Idle hydration: if nothing is selected yet and the user rolled earlier today, show their
      // latest roll in the BORG AI tab without marking it as an unseen finish.
      if (!resultRef.current && nextHistory.length > 0 && nextHistory[0].today) {
        setResult(nextHistory[0].name);
        setSelectedRollId(nextHistory[0].id);
      }
    },
    [resolveWaiters, setWatchedId]
  );

  const refresh = useCallback(async () => {
    const forUserId = activeUserRef.current;
    if (!supabase || !forUserId || refreshingRef.current) return null;
    refreshingRef.current = true;
    try {
      const response = await supabase.rpc("get_ai_generation_state");
      if (activeUserRef.current !== forUserId) return null;

      if (!response?.error && response?.data) {
        applySnapshot(response.data, forUserId);
        return response.data;
      }

      // Graceful fallback when running against a database that hasn't applied the durable jobs
      // migration yet.
      if (isMissingRpcError(response?.error)) {
        const legacy = await supabase.rpc("get_ai_credits");
        if (activeUserRef.current === forUserId && legacy?.data) {
          applySnapshot(legacy.data, forUserId);
          return legacy.data;
        }
      }
      return null;
    } catch {
      return null;
    } finally {
      refreshingRef.current = false;
    }
  }, [applySnapshot]);

  // Reset and hydrate whenever the signed-in user changes.
  useEffect(() => {
    resolveWaiters(null, null);
    busyRef.current = false;
    refreshingRef.current = false;
    watchedIdRef.current = readWatchedId(userId);
    lastSyncRef.current = 0;

    setResult(null);
    setSelectedRollId(null);
    setHistory([]);
    setCredits(null);
    setPending(null);
    setWarming(false);
    setError(null);
    setTheme("");
    setUnseenFinish(null);

    if (!supabase || !userId) return undefined;
    refresh();
    return undefined;
  }, [userId, refresh, resolveWaiters]);

  // Poll the database while a server-tracked generation is pending.
  useEffect(() => {
    if (!supabase || !userId || !pending || pending.id == null) return undefined;
    let active = true;
    let timerId = null;

    const schedule = () => {
      if (!active) return;
      const elapsed = Date.now() - pending.startedAt;
      const delay = elapsed < FAST_POLL_WINDOW_MS ? POLL_FAST_MS : POLL_SLOW_MS;
      timerId = setTimeout(async () => {
        await refresh();
        if (active && pendingRef.current?.id === pending.id) schedule();
      }, delay);
    };

    schedule();
    return () => {
      active = false;
      clearTimeout(timerId);
    };
  }, [userId, pending, refresh]);

  // Re-sync immediately when returning to the browser tab or window (crucial after mobile app
  // switching or browsing another tab).
  useEffect(() => {
    if (!supabase || !userId) return undefined;

    const handleReturn = () => {
      if (document.visibilityState === "hidden") return;
      const shouldForce =
        Boolean(pendingRef.current) ||
        watchedIdRef.current != null ||
        readWatchedId(userId) != null ||
        Date.now() - lastSyncRef.current > VISIBILITY_REFRESH_MS;
      if (shouldForce) refresh();
    };

    document.addEventListener("visibilitychange", handleReturn);
    window.addEventListener("focus", handleReturn);
    return () => {
      document.removeEventListener("visibilitychange", handleReturn);
      window.removeEventListener("focus", handleReturn);
    };
  }, [userId, refresh]);

  const outOfCredits = credits?.remaining === 0;

  const selectRoll = useCallback((roll) => {
    if (!roll?.name) return;
    setResult(roll.name);
    setSelectedRollId(roll.id ?? null);
    setError(null);
  }, []);

  const acknowledgeFinish = useCallback(() => {
    setUnseenFinish(null);
  }, []);

  // Starts a BORG AI roll. Resolves to the generated name, or null on failure (details in `error`).
  const generate = useCallback(
    async (inputTheme) => {
      if (!supabase || !userId || busyRef.current || pendingRef.current || outOfCredits) {
        return null;
      }

      const trimmed = (inputTheme ?? themeRef.current ?? "").trim();
      busyRef.current = true;
      setError(null);
      setUnseenFinish(null);
      const requestUserId = userId;
      const startedAt = Date.now();
      setPending({ id: null, theme: trimmed, startedAt });

      try {
        const { data: payload, error: invokeError } = await supabase.functions.invoke(
          "generate-borg-name",
          { body: { prompt: trimmed, avoid, async: true, ...experimentTags() } }
        );

        // Non-2xx responses still carry { error, remaining, pending? } in the body.
        const body = invokeError ? await invokeError.context?.json?.().catch(() => null) : payload;

        if (activeUserRef.current !== requestUserId) return null;

        if (typeof body?.remaining === "number") {
          setCredits((current) => ({
            limit:
              typeof body?.limit === "number"
                ? body.limit
                : (current?.limit ?? DEFAULT_AI_LIMIT),
            remaining: body.remaining,
          }));
        }

        // 202 Accepted: generation is running durably in EdgeRuntime.waitUntil().
        if (!invokeError && body?.status === "pending" && body?.id != null) {
          const job = {
            id: body.id,
            theme: typeof body.theme === "string" ? body.theme : trimmed,
            startedAt: parseTimestamp(body.started_at),
          };
          setWatchedId(requestUserId, job.id);
          setPending(job);
          busyRef.current = false;
          return waitForGeneration(job.id);
        }

        // 409 Conflict with active pending job (e.g. another tab started one): attach seamlessly.
        if (invokeError && body?.pending?.id != null) {
          const job = {
            id: body.pending.id,
            theme: typeof body.pending.theme === "string" ? body.pending.theme : "",
            startedAt: parseTimestamp(body.pending.started_at),
          };
          setWatchedId(requestUserId, job.id);
          setPending(job);
          setError(null);
          busyRef.current = false;
          return waitForGeneration(job.id);
        }

        // Synchronous 200 response (local test / pre-async edge function).
        const name = body?.name ?? null;
        setPending(null);
        if (name) {
          const rollId = body?.id ?? -Date.now();
          const entry = {
            id: rollId,
            name,
            theme: trimmed,
            today: true,
            createdAt: new Date().toISOString(),
          };
          setResult(name);
          setSelectedRollId(rollId);
          setHistory((current) => [entry, ...current.filter((item) => item.id !== rollId)].slice(0, 15));
          setUnseenFinish({ id: rollId, outcome: "named", name, error: null });
          return name;
        }

        setError(body?.error ?? "BORG AI couldn't be reached. Try again.");
        return null;
      } catch {
        if (activeUserRef.current !== requestUserId) return null;

        // If the browser dropped the connection right after the server accepted the job, check
        // Postgres immediately so we attach to the live job instead of stranding the credit.
        const recovered = await refresh();
        if (activeUserRef.current !== requestUserId) return null;

        if (recovered?.pending?.id != null) {
          busyRef.current = false;
          return waitForGeneration(recovered.pending.id);
        }

        const justSettled =
          recovered?.latest && parseTimestamp(recovered.latest.started_at) >= startedAt - 5000
            ? recovered.latest
            : null;
        if (justSettled) {
          setPending(null);
          if (justSettled.outcome === "named" && justSettled.name) {
            setResult(justSettled.name);
            setSelectedRollId(justSettled.id);
            setError(null);
            setUnseenFinish({
              id: justSettled.id,
              outcome: "named",
              name: justSettled.name,
              error: null,
            });
            return justSettled.name;
          }
          const msg = justSettled.error || "BORG AI came up empty. Try again.";
          setError(msg);
          setUnseenFinish({
            id: justSettled.id,
            outcome: justSettled.outcome,
            name: null,
            error: msg,
          });
          return null;
        }

        setPending(null);
        setError("BORG AI couldn't be reached. Try again.");
        return null;
      } finally {
        busyRef.current = false;
      }
    },
    [avoid, outOfCredits, refresh, setWatchedId, userId, waitForGeneration]
  );

  const activeRoll = useMemo(
    () => history.find((item) => item.id === selectedRollId) ?? null,
    [history, selectedRollId]
  );

  return useMemo(
    () => ({
      userId,
      result,
      activeRoll,
      selectedRollId,
      history,
      credits,
      outOfCredits,
      loading,
      warming,
      pending,
      error,
      theme,
      setTheme,
      unseenFinish,
      acknowledgeFinish,
      selectRoll,
      refresh,
      generate,
    }),
    [
      userId,
      result,
      activeRoll,
      selectedRollId,
      history,
      credits,
      outOfCredits,
      loading,
      warming,
      pending,
      error,
      theme,
      unseenFinish,
      acknowledgeFinish,
      selectRoll,
      refresh,
      generate,
    ]
  );
}

// One member's BORG AI: today's credits, active in-progress roll, recent roll history, and
// generate(). Uses the shared App-level BorgAiProvider when mounted inside the app so switching
// pages never interrupts or resets a roll, and still works standalone in unit tests.
export default function useBorgAi(userId) {
  const shared = useContext(BorgAiContext);
  const useShared = Boolean(shared) && (userId === undefined || shared.userId === userId);
  const local = useBorgAiController(useShared ? null : userId);
  return useShared ? shared : local;
}
