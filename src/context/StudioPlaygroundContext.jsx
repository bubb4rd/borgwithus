import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./AuthContext";
import { useBorgs } from "./BorgsContext";
import * as api from "../pages/admin/studioApi";

const StudioPlaygroundContext = createContext(null);

export const STUDIO_POLL_FAST_MS = 1200;
export const STUDIO_POLL_SLOW_MS = 2000;
const FAST_POLL_WINDOW_MS = 12_000;
const RECENT_GROUPS_LIMIT = 12;

function parseTimestamp(iso) {
  const parsed = typeof iso === "string" ? Date.parse(iso) : NaN;
  return Number.isFinite(parsed) ? parsed : Date.now();
}

export function mapServerStudioRun(row, existingRatings = {}) {
  const status = row.status === "pending" ? "loading" : row.status;
  const res = row.result && typeof row.result === "object" ? row.result : {};
  const rawPairs = Array.isArray(res.pairs) ? res.pairs : [];
  const keyPrefix = `run-${row.id}`;
  return {
    id: row.id,
    seq: row.id,
    batchGroup: row.batch_group ?? `run-${row.id}`,
    slot: row.slot === 1 ? 1 : 0,
    mode: row.mode === "compare" ? "compare" : "single",
    isPrefetch: Boolean(row.is_prefetch),
    status,
    queuedBehind: status === "queued" ? (row.slot === 1 ? "A" : "the background batch") : null,
    startedAt: parseTimestamp(row.started_at),
    finishedAt: row.finished_at ? parseTimestamp(row.finished_at) : null,
    theme: typeof row.theme === "string" ? row.theme : "",
    topic: row.topic ?? null,
    promptId: row.prompt_id,
    pairs: rawPairs.map((pair, n) => ({ ...pair, key: `${keyPrefix}-${n}` })),
    dropped: Array.isArray(res.dropped) ? res.dropped : [],
    lost: Array.isArray(res.lost) ? res.lost : [],
    prompt: res.prompt ?? null,
    raw: typeof res.raw === "string" ? res.raw : null,
    ms: typeof row.ms === "number" ? row.ms : null,
    ratings: existingRatings,
    error: row.error ?? null,
  };
}

export function groupStudioRuns(mappedRuns) {
  const byGroup = new Map();
  for (const run of mappedRuns) {
    if (run.isPrefetch) continue;
    const groupKey = run.batchGroup || `run-${run.id}`;
    let group = byGroup.get(groupKey);
    if (!group) {
      group = {
        batchGroup: groupKey,
        mode: run.mode,
        theme: run.theme,
        topic: run.topic,
        startedAt: run.startedAt,
        runs: [null, null],
      };
      byGroup.set(groupKey, group);
    }
    group.runs[run.slot] = run;
    if (run.mode === "compare") group.mode = "compare";
    if (!group.topic && run.topic) group.topic = run.topic;
    if (run.startedAt < group.startedAt) group.startedAt = run.startedAt;
  }

  return [...byGroup.values()]
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, RECENT_GROUPS_LIMIT);
}

const isRunActive = (run) => Boolean(run && (run.status === "loading" || run.status === "queued"));

export function StudioPlaygroundProvider({ children }) {
  const { user, isAdmin } = useAuth();
  const borgs = useBorgs();
  const avoid = useMemo(() => borgs?.avoid ?? [], [borgs?.avoid]);
  const adminUserId = isAdmin === true && user?.id ? user.id : null;

  const [subtab, setSubtab] = useState("playground");
  const [mode, setModeState] = useState("single");
  const [modeTouched, setModeTouched] = useState(false);
  const [theme, setTheme] = useState("");
  const [picks, setPicks] = useState([null, null]);
  const [runs, setRuns] = useState([null, null]);
  const [cursors, setCursors] = useState([0, 0]);
  const [activeCol, setActiveCol] = useState(0);
  const [cookNext, setCookNextState] = useState(false);
  const [next, setNext] = useState(null);
  const [recentGroups, setRecentGroups] = useState([]);
  const [activeGroupId, setActiveGroupId] = useState(null);

  const seqRef = useRef(0);
  const refreshingRef = useRef(false);
  const hydratedUserRef = useRef(null);
  const adminUserRef = useRef(adminUserId);
  const runsRef = useRef(runs);
  const nextRef = useRef(next);
  const ratingsByRunRef = useRef(new Map());
  const nextWaitersRef = useRef(new Map());

  adminUserRef.current = adminUserId;
  runsRef.current = runs;
  nextRef.current = next;

  const resolveNextWaiter = useCallback((runId, outcome) => {
    const resolve = nextWaitersRef.current.get(runId);
    if (!resolve) return;
    nextWaitersRef.current.delete(runId);
    resolve(outcome);
  }, []);

  const waitForNextRun = useCallback((runId) => {
    return new Promise((resolve) => {
      nextWaitersRef.current.set(runId, resolve);
    });
  }, []);

  const applyServerRows = useCallback(
    (rows, forUserId) => {
      if (!Array.isArray(rows) || adminUserRef.current !== forUserId) return;

      const byId = new Map();
      const mapped = rows.map((row) => {
        const savedRatings = ratingsByRunRef.current.get(row.id) ?? {};
        const item = mapServerStudioRun(row, savedRatings);
        byId.set(item.id, item);
        return item;
      });

      const groups = groupStudioRuns(mapped);
      setRecentGroups(groups);

      // Reconcile currently displayed columns against server updates while preserving local ratings.
      const currentRuns = runsRef.current;
      const hasAnyCurrent = Boolean(currentRuns[0] || currentRuns[1]);
      const shouldInitialHydrate =
        !hasAnyCurrent && hydratedUserRef.current !== forUserId && groups.length > 0;

      hydratedUserRef.current = forUserId;

      if (shouldInitialHydrate) {
        const newest = groups[0];
        setModeState(newest.mode);
        setTheme(newest.theme ?? "");
        setActiveGroupId(newest.batchGroup);
        setPicks((prev) => [
          newest.runs[0]?.promptId ?? prev[0],
          newest.runs[1]?.promptId ?? prev[1],
        ]);
        setRuns(newest.runs);
      } else {
        setRuns((current) =>
          current.map((run) => {
            if (!run || run.id == null) return run;
            const serverRun = byId.get(run.id);
            if (!serverRun) return run;
            const mergedRatings = { ...serverRun.ratings, ...run.ratings };
            ratingsByRunRef.current.set(run.id, mergedRatings);
            return { ...serverRun, ratings: mergedRatings };
          })
        );
      }

      // Reconcile prefetched background batch if it's tracked on the server.
      const currentNext = nextRef.current;
      if (currentNext && currentNext.runId != null) {
        const serverRun = byId.get(currentNext.runId);
        if (serverRun && !isRunActive(serverRun)) {
          if (serverRun.status === "ready") {
            resolveNextWaiter(currentNext.runId, { ok: true, run: serverRun });
            setNext((job) =>
              job?.id !== currentNext.id
                ? job
                : job.dropped
                  ? null
                  : { ...job, status: "ready", result: serverRun }
            );
          } else {
            resolveNextWaiter(currentNext.runId, { ok: false, error: serverRun.error, run: serverRun });
            setNext((job) =>
              job?.id !== currentNext.id
                ? job
                : job.dropped
                  ? null
                  : { ...job, status: "error", error: serverRun.error, result: serverRun }
            );
          }
        }
      }
    },
    [resolveNextWaiter]
  );

  const refreshRuns = useCallback(async () => {
    const forUserId = adminUserRef.current;
    if (!forUserId || refreshingRef.current) return null;
    refreshingRef.current = true;
    try {
      const rows = await api.fetchStudioRuns(24);
      if (adminUserRef.current !== forUserId) return null;
      if (Array.isArray(rows)) applyServerRows(rows, forUserId);
      return rows;
    } catch {
      return null;
    } finally {
      refreshingRef.current = false;
    }
  }, [applyServerRows]);

  // Reset and hydrate whenever admin user changes (or logs out).
  useEffect(() => {
    for (const resolve of nextWaitersRef.current.values()) resolve({ ok: false });
    nextWaitersRef.current.clear();
    ratingsByRunRef.current.clear();
    hydratedUserRef.current = null;
    refreshingRef.current = false;

    setSubtab("playground");
    setModeState("single");
    setModeTouched(false);
    setTheme("");
    setPicks([null, null]);
    setRuns([null, null]);
    setCursors([0, 0]);
    setActiveCol(0);
    setCookNextState(false);
    setNext(null);
    setRecentGroups([]);
    setActiveGroupId(null);

    if (!adminUserId) return undefined;
    refreshRuns();
    return undefined;
  }, [adminUserId, refreshRuns]);

  const hasActiveRun = useMemo(() => {
    if (runs.some(isRunActive)) return true;
    if (recentGroups.some((g) => g.runs.some(isRunActive))) return true;
    return false;
  }, [runs, recentGroups]);

  const needsPolling = useMemo(() => {
    if (runs.some((r) => isRunActive(r) && r.id != null)) return true;
    if (next && next.status === "loading" && next.runId != null) return true;
    if (recentGroups.some((g) => g.runs.some((r) => isRunActive(r) && r.id != null))) return true;
    return false;
  }, [runs, next, recentGroups]);

  // Poll Postgres while any Studio run (displayed, recent, or prefetched) is in flight on server.
  useEffect(() => {
    if (!adminUserId || !needsPolling) return undefined;
    let active = true;
    let timerId = null;

    const earliestStart = Math.min(
      ...[
        ...runs.filter(isRunActive).map((r) => r.startedAt),
        ...(next?.status === "loading" ? [next.startedAt] : []),
        ...recentGroups.flatMap((g) => g.runs.filter(isRunActive).map((r) => r.startedAt)),
      ],
      Date.now()
    );

    const schedule = () => {
      if (!active) return;
      const elapsed = Date.now() - earliestStart;
      const delay = elapsed < FAST_POLL_WINDOW_MS ? STUDIO_POLL_FAST_MS : STUDIO_POLL_SLOW_MS;
      timerId = setTimeout(async () => {
        await refreshRuns();
        if (active) schedule();
      }, delay);
    };

    schedule();
    return () => {
      active = false;
      clearTimeout(timerId);
    };
  }, [adminUserId, needsPolling, runs, next, recentGroups, refreshRuns]);

  // Re-sync immediately when returning to the browser tab / window.
  useEffect(() => {
    if (!adminUserId) return undefined;
    const onReturn = () => {
      if (document.visibilityState === "hidden") return;
      refreshRuns();
    };
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, [adminUserId, refreshRuns]);

  const dropNext = useCallback(() => {
    setNext((job) => (job?.status === "loading" ? { ...job, dropped: true } : null));
  }, []);

  const setMode = useCallback(
    (nextMode, opts = {}) => {
      setModeState(nextMode);
      if (!opts.auto) setModeTouched(true);
      if (nextMode !== "single") dropNext();
    },
    [dropNext]
  );

  const setCookNext = useCallback(
    (value) => {
      setCookNextState(value);
      if (!value) dropNext();
    },
    [dropNext]
  );

  const setPick = useCallback((colIndex, promptId) => {
    setPicks((current) => current.map((p, k) => (k === colIndex ? promptId : p)));
  }, []);

  const selectRow = useCallback((colIndex, rowIndex) => {
    setActiveCol(colIndex);
    setCursors((current) =>
      current[colIndex] === rowIndex ? current : current.map((m, k) => (k === colIndex ? rowIndex : m))
    );
  }, []);

  // "Keep the next batch cooking" (single mode only): starts one background batch after a run lands.
  const shownSingle = runs[0];
  useEffect(() => {
    if (!adminUserId || !cookNext || mode !== "single" || next || hasActiveRun || shownSingle?.status !== "ready") {
      return;
    }
    const localId = ++seqRef.current;
    const promptId = shownSingle.promptId;
    const batchTheme = shownSingle.theme ?? "";
    const startedAt = Date.now();
    const forUserId = adminUserId;

    const settleLocal = (update) =>
      setNext((job) => (job?.id !== localId ? job : job.dropped ? null : { ...job, ...update }));

    const runPrefetch = async () => {
      try {
        const started = await api.startStudioBatch({
          promptId,
          theme: batchTheme,
          topic: null,
          avoid,
          isPrefetch: true,
        });
        if (adminUserRef.current !== forUserId) return null;

        if (started.async && started.runs?.[0]) {
          const serverRun = mapServerStudioRun(started.runs[0]);
          setNext((job) => (job?.id === localId ? { ...job, runId: serverRun.id, startedAt: serverRun.startedAt } : job));
          const settled = await waitForNextRun(serverRun.id);
          return settled?.ok ? settled.run : null;
        }

        if (started.batch) {
          const built = {
            id: started.id ?? null,
            seq: localId,
            batchGroup: started.batchGroup ?? `local-${localId}`,
            slot: 0,
            mode: "single",
            isPrefetch: true,
            status: "ready",
            startedAt,
            theme: batchTheme,
            promptId,
            ...started.batch,
            pairs: started.batch.pairs.map((pair, n) => ({ ...pair, key: `${localId}-${n}` })),
            ratings: {},
            error: null,
          };
          settleLocal({ status: "ready", result: built });
          return built;
        }
        return null;
      } catch (failure) {
        if (adminUserRef.current === forUserId) {
          settleLocal({ status: "error", error: failure.message });
        }
        return null;
      }
    };

    const promise = runPrefetch();
    setNext({
      id: localId,
      runId: null,
      promptId,
      theme: batchTheme,
      startedAt,
      promise,
      status: "loading",
      result: null,
      error: null,
      dropped: false,
    });
  }, [adminUserId, cookNext, mode, next, hasActiveRun, shownSingle, avoid, waitForNextRun]);

  const upsertRecentGroup = useCallback((group) => {
    setRecentGroups((current) =>
      [group, ...current.filter((g) => g.batchGroup !== group.batchGroup)].slice(0, RECENT_GROUPS_LIMIT)
    );
  }, []);

  const setRunBySeq = useCallback((colIndex, runSeq, update) => {
    setRuns((current) =>
      current.map((run, k) => (k === colIndex && run?.seq === runSeq ? { ...run, ...update } : run))
    );
  }, []);

  const recordRunRating = useCallback((colIndex, runSeq, runId, pairKey, rating) => {
    if (runId != null) {
      const priorMap = ratingsByRunRef.current.get(runId) ?? {};
      ratingsByRunRef.current.set(runId, { ...priorMap, [pairKey]: rating });
    }
    setRuns((current) =>
      current.map((run, k) =>
        k === colIndex && run?.seq === runSeq
          ? { ...run, ratings: { ...run.ratings, [pairKey]: rating } }
          : run
      )
    );
  }, []);

  const selectGroup = useCallback((group) => {
    if (!group) return;
    setModeState(group.mode);
    setRuns(group.runs);
    setActiveGroupId(group.batchGroup);
    setCursors([0, 0]);
    setActiveCol(0);
    setTheme(group.theme ?? "");
    setPicks((current) => [
      group.runs[0]?.promptId ?? current[0],
      group.runs[1]?.promptId ?? current[1],
    ]);
  }, []);

  const generate = useCallback(
    async ({ promptIds }) => {
      if (!adminUserRef.current || hasActiveRun || !promptIds?.length) return;
      const forUserId = adminUserRef.current;
      const usedTheme = theme.trim();
      const job = nextRef.current;
      const singlePromptId = promptIds[0];
      const comparePromptId = mode === "compare" ? promptIds[1] : null;
      const columns = mode === "compare" ? [0, 1] : [0];
      const nextMatches =
        job && !job.dropped && job.promptId === singlePromptId && job.theme === usedTheme;
      const reuse = mode === "single" && Boolean(nextMatches) && job.status !== "error";

      // Adopt a matching prefetched batch immediately (whether ready or still cooking).
      if (reuse) {
        setNext(null);
        setCursors([0, 0]);
        if (job.runId != null) api.promoteStudioRun(job.runId);

        if (job.status === "ready" && job.result) {
          const adopted = { ...job.result, isPrefetch: false };
          setRuns((current) => [adopted, current[1]]);
          setActiveGroupId(adopted.batchGroup);
          upsertRecentGroup({
            batchGroup: adopted.batchGroup,
            mode: "single",
            theme: adopted.theme,
            topic: adopted.topic,
            startedAt: adopted.startedAt,
            runs: [adopted, null],
          });
          return;
        }

        const placeholderSeq = job.runId ?? ++seqRef.current;
        const placeholderGroup = job.runId ? `run-${job.runId}` : `local-${placeholderSeq}`;
        const loadingRun = {
          id: job.runId ?? null,
          seq: placeholderSeq,
          batchGroup: placeholderGroup,
          slot: 0,
          mode: "single",
          isPrefetch: false,
          status: "loading",
          startedAt: job.startedAt,
          theme: usedTheme,
          topic: null,
          promptId: singlePromptId,
          pairs: [],
          dropped: [],
          lost: [],
          ratings: {},
          error: null,
        };
        setRuns((current) => [loadingRun, current[1]]);
        setActiveGroupId(placeholderGroup);

        if (job.runId != null) {
          refreshRuns();
          return;
        }

        const finished = await job.promise;
        if (adminUserRef.current !== forUserId) return;
        if (finished) {
          const adopted = { ...finished, isPrefetch: false };
          setRuns((current) => [adopted, current[1]]);
          setActiveGroupId(adopted.batchGroup);
          upsertRecentGroup({
            batchGroup: adopted.batchGroup,
            mode: "single",
            theme: adopted.theme,
            topic: adopted.topic,
            startedAt: adopted.startedAt,
            runs: [adopted, null],
          });
        } else {
          setRunBySeq(0, placeholderSeq, {
            status: "error",
            error: "The model server couldn't be reached. Try again.",
          });
        }
        return;
      }

      // Fresh single or compare generation.
      const localIds = columns.map(() => ++seqRef.current);
      const tempGroup = `local-${localIds[0]}`;
      const now = Date.now();
      const waitingOnPrefetch = job?.status === "loading";

      setRuns((current) =>
        current.map((run, k) => {
          const c = columns.indexOf(k);
          if (c === -1) return mode === "single" ? run : null;
          return {
            id: null,
            seq: localIds[c],
            batchGroup: tempGroup,
            slot: k,
            mode,
            isPrefetch: false,
            status: c === 0 && !waitingOnPrefetch ? "loading" : "queued",
            queuedBehind: c === 0 ? "the background batch" : "A",
            startedAt: now,
            theme: usedTheme,
            topic: null,
            promptId: promptIds[k],
            pairs: [],
            dropped: [],
            lost: [],
            ratings: {},
            error: null,
          };
        })
      );
      setActiveGroupId(tempGroup);
      setCursors((current) => current.map((n, k) => (columns.includes(k) ? 0 : n)));
      dropNext();

      if (waitingOnPrefetch && job.promise) {
        await job.promise.catch(() => {});
        if (adminUserRef.current !== forUserId) return;
        setRunBySeq(0, localIds[0], { status: "loading", startedAt: Date.now() });
      }

      try {
        const started = await api.startStudioBatch({
          promptId: singlePromptId,
          comparePromptId,
          theme: usedTheme,
          topic: null,
          avoid,
        });
        if (adminUserRef.current !== forUserId) return;

        // Async 202 (or settled compare): durable rows are in Postgres; adopt their real IDs.
        if (Array.isArray(started.runs) && started.runs.length > 0) {
          const mapped = started.runs.map((row) => mapServerStudioRun(row));
          const slotRuns = [
            mapped.find((r) => r.slot === 0) ?? null,
            mapped.find((r) => r.slot === 1) ?? null,
          ];
          const nextGroup = started.batchGroup ?? mapped[0].batchGroup;
          setRuns((current) =>
            mode === "compare" ? slotRuns : [slotRuns[0], current[1]]
          );
          setActiveGroupId(nextGroup);
          upsertRecentGroup({
            batchGroup: nextGroup,
            mode,
            theme: usedTheme,
            topic: slotRuns[0]?.topic ?? null,
            startedAt: slotRuns[0]?.startedAt ?? now,
            runs: mode === "compare" ? slotRuns : [slotRuns[0], null],
          });
          return;
        }

        // Legacy synchronous single-batch response.
        if (started.batch) {
          const readyA = {
            id: started.id ?? null,
            seq: localIds[0],
            batchGroup: started.batchGroup ?? tempGroup,
            slot: 0,
            mode,
            isPrefetch: false,
            status: "ready",
            startedAt: now,
            theme: usedTheme,
            promptId: singlePromptId,
            ...started.batch,
            pairs: started.batch.pairs.map((pair, n) => ({ ...pair, key: `${localIds[0]}-${n}` })),
            ratings: {},
            error: null,
          };
          setRuns((current) => [readyA, current[1]]);

          // If we're in compare mode talking to an older single-only edge function, run B next.
          if (mode === "compare" && comparePromptId != null) {
            setRunBySeq(1, localIds[1], { status: "loading", startedAt: Date.now() });
            try {
              const startedB = await api.startStudioBatch({
                promptId: comparePromptId,
                theme: usedTheme,
                topic: started.batch.topic,
                avoid,
              });
              if (adminUserRef.current !== forUserId) return;
              if (startedB.batch) {
                const readyB = {
                  id: startedB.id ?? null,
                  seq: localIds[1],
                  batchGroup: readyA.batchGroup,
                  slot: 1,
                  mode: "compare",
                  isPrefetch: false,
                  status: "ready",
                  startedAt: Date.now(),
                  theme: usedTheme,
                  promptId: comparePromptId,
                  ...startedB.batch,
                  pairs: startedB.batch.pairs.map((pair, n) => ({
                    ...pair,
                    key: `${localIds[1]}-${n}`,
                  })),
                  ratings: {},
                  error: null,
                };
                setRuns([readyA, readyB]);
                upsertRecentGroup({
                  batchGroup: readyA.batchGroup,
                  mode: "compare",
                  theme: usedTheme,
                  topic: readyA.topic,
                  startedAt: now,
                  runs: [readyA, readyB],
                });
              }
            } catch (failureB) {
              if (adminUserRef.current !== forUserId) return;
              setRunBySeq(1, localIds[1], {
                status: "error",
                error: failureB.message,
                prompt: failureB.prompt,
                topic: failureB.topic,
              });
            }
            return;
          }

          upsertRecentGroup({
            batchGroup: readyA.batchGroup,
            mode: "single",
            theme: usedTheme,
            topic: readyA.topic,
            startedAt: now,
            runs: [readyA, null],
          });
        }
      } catch (failure) {
        if (adminUserRef.current !== forUserId) return;
        // If connection blipped after the server created the row, recover via get_studio_runs().
        const recovered = await refreshRuns();
        if (adminUserRef.current !== forUserId) return;
        const foundPending =
          Array.isArray(recovered) &&
          recovered.some(
            (row) =>
              !row.is_prefetch &&
              parseTimestamp(row.started_at) >= now - 5000 &&
              row.prompt_id === singlePromptId
          );
        if (foundPending) {
          const mapped = recovered.map((row) => mapServerStudioRun(row));
          const groups = groupStudioRuns(mapped);
          if (groups[0]) selectGroup(groups[0]);
          return;
        }

        for (const [c, i] of columns.entries()) {
          setRunBySeq(i, localIds[c], {
            status: "error",
            error: failure.message,
            prompt: c === 0 ? failure.prompt : null,
            topic: c === 0 ? failure.topic : null,
          });
        }
      }
    },
    [
      avoid,
      dropNext,
      hasActiveRun,
      mode,
      refreshRuns,
      selectGroup,
      setRunBySeq,
      theme,
      upsertRecentGroup,
    ]
  );

  const value = useMemo(
    () => ({
      subtab,
      setSubtab,
      mode,
      modeTouched,
      setMode,
      theme,
      setTheme,
      picks,
      setPick,
      runs,
      cursors,
      activeCol,
      setActiveCol,
      selectRow,
      cookNext,
      setCookNext,
      next,
      recentGroups,
      activeGroupId,
      hasActiveRun,
      generate,
      selectGroup,
      recordRunRating,
      refreshRuns,
    }),
    [
      subtab,
      mode,
      modeTouched,
      setMode,
      theme,
      picks,
      setPick,
      runs,
      cursors,
      activeCol,
      selectRow,
      cookNext,
      setCookNext,
      next,
      recentGroups,
      activeGroupId,
      hasActiveRun,
      generate,
      selectGroup,
      recordRunRating,
      refreshRuns,
    ]
  );

  return (
    <StudioPlaygroundContext.Provider value={value}>
      {children}
    </StudioPlaygroundContext.Provider>
  );
}

export function useStudioPlayground() {
  return useContext(StudioPlaygroundContext);
}
