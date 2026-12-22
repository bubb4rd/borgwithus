import { useCallback, useEffect, useRef, useState } from "react";
import { useBorgs } from "../context/BorgsContext";
import { experimentTags } from "./generatorExperiment";
import { supabase } from "./supabase";

const DEFAULT_AI_LIMIT = 5;
export const WARMING_THRESHOLD_MS = 6000;

// One member's BORG AI: today's credits and a generate() that spends one through the
// generate-borg-name edge function. Shared by the BORG AI card and the jug configurator.
export default function useBorgAi(userId) {
  const { avoid } = useBorgs();
  const [result, setResult] = useState(null);
  const [credits, setCredits] = useState(null);
  const [loading, setLoading] = useState(false);
  const [warming, setWarming] = useState(false);
  const [error, setError] = useState(null);
  const busyRef = useRef(false);
  const activeUserRef = useRef(userId);
  activeUserRef.current = userId;

  useEffect(() => {
    if (!loading) {
      setWarming(false);
      return undefined;
    }
    const timer = setTimeout(() => setWarming(true), WARMING_THRESHOLD_MS);
    return () => clearTimeout(timer);
  }, [loading]);

  useEffect(() => {
    setResult(null);
    setCredits(null);
    setError(null);
    if (!supabase || !userId) return undefined;
    let active = true;
    supabase
      .rpc("get_ai_credits")
      .then(({ data: next }) => {
        if (active && next) setCredits(next);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [userId]);

  const outOfCredits = credits?.remaining === 0;

  // Resolves to the new name, or null when there isn't one (the reason is in `error`).
  const generate = useCallback(
    async (theme) => {
      if (!supabase || !userId || busyRef.current || loading || outOfCredits) return null;
      busyRef.current = true;
      setLoading(true);
      setError(null);
      const requestUserId = userId;

      try {
        const { data: payload, error: invokeError } = await supabase.functions.invoke(
          "generate-borg-name",
          { body: { prompt: (theme ?? "").trim(), avoid, ...experimentTags() } }
        );

        // Non-2xx responses still carry { error, remaining } in the body.
        const body = invokeError ? await invokeError.context?.json?.().catch(() => null) : payload;

        if (activeUserRef.current !== requestUserId) return null;

        if (typeof body?.remaining === "number") {
          setCredits((current) => ({
            limit: current?.limit ?? (typeof body?.limit === "number" ? body.limit : DEFAULT_AI_LIMIT),
            remaining: body.remaining,
          }));
        }
        const name = body?.name ?? null;
        if (name) setResult(name);
        else setError(body?.error ?? "BORG AI couldn't be reached. Try again.");
        return name;
      } catch {
        if (activeUserRef.current === requestUserId) {
          setError("BORG AI couldn't be reached. Try again.");
        }
        return null;
      } finally {
        busyRef.current = false;
        setLoading(false);
      }
    },
    [avoid, loading, outOfCredits, userId]
  );

  return { result, credits, outOfCredits, loading, warming, error, generate };
}
