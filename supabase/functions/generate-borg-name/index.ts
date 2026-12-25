import { createClient } from "npm:@supabase/supabase-js@2";
import {
  askModel,
  buildMessages,
  type Candidate,
  type Draft,
  extractDrafts,
  MODEL_BUDGET_MS,
  modelServer,
  pickPair,
} from "../_shared/borg-ai.ts";
import { harvestRollLeftovers, maybeRunSlipstream } from "../_shared/borg-passive.ts";
import { loadBatchSetup } from "../_shared/borg-setup.ts";
import { corsHeaders, json } from "../_shared/http.ts";

// Spends one daily BORG AI credit, records a pending row in public.ai_generations, and runs the
// Ollama model inside EdgeRuntime.waitUntil() so switching pages, reloading, closing the tab, or
// mobile app switching never cuts off a generation or loses a credit. The function returns 202
// Accepted right away with the pending job id; the client polls get_ai_generation_state() until
// the row settles (outcome: "named" | "refunded" | "charged") and can resume or revisit rolls at
// any time. Each named roll is also logged to public.borg_rolls for the admin dashboard and
// get_borg_ai_context().

const MODEL = Deno.env.get("BORG_AI_MODEL") ?? "llama2-uncensored";
const MAX_ATTEMPTS = 3;
const MAX_PROMPT_LENGTH = 120;
const MAX_AVOID_NAMES = 300;
// Setup plus every model attempt. Supabase cuts an isolate at 150 s on Free; 120 s covers a Runpod
// cold start while leaving room to log the roll and settle the credit.
const BUDGET_MS = MODEL_BUDGET_MS;
// Not worth starting an attempt with less than this left.
const MIN_ATTEMPT_MS = 10_000;

type Started =
  | { status: "ok"; id: number; theme: string; started_at: string; limit: number; remaining: number }
  | { status: "busy"; id: number; theme: string; started_at: string; limit: number; remaining: number }
  | { status: "out"; limit: number; remaining: number };

type Finished = {
  outcome: "named" | "refunded" | "charged" | null;
  remaining: number | null;
  error: string | null;
};

type EdgeRuntimeGlobal = {
  EdgeRuntime?: { waitUntil?: (promise: Promise<unknown>) => void };
};

const EMPTY_COPY: Record<string, string> = {
  refunded: "BORG AI came up empty. Your credit was refunded, try again.",
  charged: "BORG AI came up empty. Today's refunds are used up, so that one cost a credit.",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const server = modelServer();

  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Log in to use BORG AI." }, 401);

  const {
    data: { user },
  } = await createClient(supabaseUrl, anonKey).auth.getUser(token);
  if (!user) return json({ error: "Log in to use BORG AI." }, 401);

  let body: { prompt?: unknown; avoid?: unknown; variant?: unknown; visitor?: unknown; async?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid request body." }, 400);
  }

  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (prompt.length > MAX_PROMPT_LENGTH) {
    return json({ error: `Keep the theme under ${MAX_PROMPT_LENGTH} characters.` }, 400);
  }

  // Names that already exist on the site; a new borg must not reuse one.
  const siteNames = Array.isArray(body.avoid) ? body.avoid.slice(0, MAX_AVOID_NAMES) : [];

  // The home page's generator A/B test: which group the browser is in and its visitor id.
  const variant = body.variant === "classic" || body.variant === "jug" ? body.variant : null;
  const visitor = typeof body.visitor === "string" ? body.visitor.trim().slice(0, 64) || null : null;

  if (!server) {
    console.error("AI_INFERENCE_API_HOST is not set");
    return json({ error: "BORG AI is offline right now." }, 503);
  }

  const admin = createClient(supabaseUrl, serviceKey);
  const { data: started, error: startError } = await admin.rpc("start_ai_generation", {
    p_user_id: user.id,
    p_theme: prompt,
  });
  if (startError || !started) {
    console.error("start_ai_generation failed:", startError?.message);
    return json({ error: "Could not check your credits. Try again." }, 500);
  }
  const start = started as Started;
  if (start.status === "busy") {
    return json(
      {
        error: "BORG AI is still on your last one. Hang tight.",
        pending: { id: start.id, theme: start.theme ?? "", started_at: start.started_at },
        limit: start.limit,
        remaining: start.remaining,
      },
      409,
    );
  }
  if (start.status === "out") {
    return json(
      {
        error: "You're out of BORG AI credits for today.",
        limit: start.limit,
        remaining: 0,
      },
      429,
    );
  }

  const requestStartedAt = Date.now();

  const runGeneration = async (
    allowSlipstream: boolean,
  ): Promise<{ pair: Candidate | null; finished: Finished }> => {
    const deadline = Date.now() + BUDGET_MS;
    let pair: Candidate | null = null;
    let fallback: Candidate | null = null;
    let harvestSwaps: Candidate[] = [];
    let usedTopic: string | null = null;
    let promptId: number | null = null;

    try {
      const setup = await loadBatchSetup(admin, siteNames);
      promptId = setup.version?.id ?? null;
      const repeats: Draft[] = [];
      for (let attempt = 1; attempt <= MAX_ATTEMPTS && !pair; attempt++) {
        const timeLeft = deadline - Date.now();
        if (timeLeft < MIN_ATTEMPT_MS) break;
        const { messages, topic } = buildMessages({ config: setup.config, prompt, repeats, attempt });
        usedTopic = topic;
        const raw = await askModel(server, MODEL, messages, setup.config.temperature, timeLeft, {
          priority: "high",
        });
        const batch = pickPair(extractDrafts(raw), setup.avoid);
        if (batch.swaps.length) {
          pair = batch.pair;
          harvestSwaps = batch.swaps;
        } else if (batch.pair) {
          // Remember a tacked-on name only as a last resort; keep retrying for a real sound swap.
          fallback ??= batch.pair;
          repeats.push(...batch.tackedOn);
        }
        repeats.push(...batch.repeats);
      }
    } catch (error) {
      console.error("generate-borg-name model error:", error);
    }
    pair ??= fallback;

    if (pair) {
      // Stats only: a failed log never costs the member their name.
      const { name, original, source } = pair;
      const { error: logError } = await admin
        .from("borg_rolls")
        .insert({ user_id: user.id, kind: "ai", name, original, source, variant, visitor });
      if (logError) console.error("borg_rolls insert failed:", logError.message);
    }

    const { data: finished, error: finishError } = await admin.rpc("finish_ai_generation", {
      p_id: start.id,
      p_named: pair !== null,
      p_name: pair?.name ?? null,
      p_original: pair?.original ?? null,
      p_source: pair?.source ?? null,
    });
    if (finishError) console.error("finish_ai_generation failed:", finishError.message);

    // Passive discovery runs strictly AFTER finish_ai_generation() has delivered the member's
    // result, so member latency is unaffected. Leftover harvesting is DB-only ($0 GPU); warm-tail
    // slipstream only runs in async waitUntil() isolates when no other members are pending.
    if (harvestSwaps.length > 0) {
      await harvestRollLeftovers(admin, {
        swaps: harvestSwaps,
        winner: pair,
        promptId,
        theme: prompt,
        topic: usedTopic,
      });
    }
    if (allowSlipstream && pair) {
      await maybeRunSlipstream(admin, server, MODEL, {
        startedAtMs: requestStartedAt,
        maxWallMs: 115_000,
      });
    }

    return {
      pair,
      finished: (finished ?? { outcome: null, remaining: null, error: null }) as Finished,
    };
  };

  // Only return 202 Accepted to clients that opt into polling get_ai_generation_state(); older
  // deployed frontends expect a synchronous 200 response with { name, remaining }.
  const wantAsync = body.async === true;
  const waitUntil = (globalThis as EdgeRuntimeGlobal).EdgeRuntime?.waitUntil;
  if (wantAsync && typeof waitUntil === "function") {
    waitUntil(
      runGeneration(true).catch(async (err) => {
        console.error("generate-borg-name background failure:", err);
        try {
          await admin.rpc("finish_ai_generation", { p_id: start.id, p_named: false });
        } catch {
          // Best-effort settlement; reclaim_ai_generations cleans up after 3 minutes otherwise.
        }
      }),
    );
    return json(
      {
        status: "pending",
        id: start.id,
        theme: start.theme ?? prompt,
        started_at: start.started_at,
        limit: start.limit,
        remaining: start.remaining,
      },
      202,
    );
  }

  const { pair, finished } = await runGeneration(false);
  const { outcome, remaining, error: settledError } = finished;
  if (pair) {
    return json({
      id: start.id,
      name: pair.name,
      limit: start.limit,
      remaining: remaining ?? start.remaining,
    });
  }
  return json(
    {
      id: start.id,
      error: settledError ?? EMPTY_COPY[outcome ?? ""] ?? "BORG AI came up empty. Try again.",
      limit: start.limit,
      ...(typeof remaining === "number" ? { remaining } : {}),
    },
    502,
  );
});
