import { createClient } from "npm:@supabase/supabase-js@2";
import {
  askModel,
  buildMessages,
  extractDrafts,
  isTimeoutError,
  MODEL_BUDGET_MS,
  modelServer,
  pickPair,
} from "../_shared/borg-ai.ts";
import { loadBatchSetup } from "../_shared/borg-setup.ts";
import { corsHeaders, json } from "../_shared/http.ts";

// Admin-only test batches for the AI Borg Studio. Supports single runs and two-version compare runs
// (promptId + comparePromptId, run sequentially on the same random topic when theme is blank).
// Runs are persisted in public.borg_ai_studio_runs and executed inside EdgeRuntime.waitUntil(), so
// switching admin tabs, navigating away, or reloading never cuts off a batch or discards results.
// Spends no credits and logs no rolls.

const MODEL = Deno.env.get("BORG_AI_MODEL") ?? "llama2-uncensored";
const MAX_THEME_LENGTH = 120;
const MAX_AVOID_NAMES = 300;
// In compare mode (A then B in one isolate), cap A at 100 s so a freshly warmed worker still has
// at least ~32 s for B while staying safely below Supabase's 150 s wall-clock ceiling.
const COMPARE_TOTAL_BUDGET_MS = 132_000;
const COMPARE_FIRST_BUDGET_MS = 100_000;
const COMPARE_MIN_SECOND_BUDGET_MS = 20_000;

type EdgeRuntimeGlobal = {
  EdgeRuntime?: { waitUntil?: (promise: Promise<unknown>) => void };
};

type StudioRunRow = {
  id: number;
  prompt_id: number;
  slot: number;
  mode: "single" | "compare";
  batch_group: string;
  is_prefetch: boolean;
  theme: string;
  topic: string | null;
  status: "queued" | "pending" | "ready" | "error";
  started_at: string;
  finished_at: string | null;
  ms: number | null;
  result: Record<string, unknown> | null;
  error: string | null;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const server = modelServer();

  const authorization = req.headers.get("Authorization");
  const token = authorization?.replace(/^Bearer\s+/i, "");
  if (!authorization || !token) return json({ error: "Admins only." }, 403);

  const authClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
  });
  const [{ data: userData }, { data: isAdmin }] = await Promise.all([
    authClient.auth.getUser(token),
    authClient.rpc("is_borg_admin"),
  ]);
  const user = userData?.user ?? null;
  if (!user || isAdmin !== true) return json({ error: "Admins only." }, 403);

  let body: {
    promptId?: unknown;
    comparePromptId?: unknown;
    theme?: unknown;
    topic?: unknown;
    avoid?: unknown;
    isPrefetch?: unknown;
    async?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid request body." }, 400);
  }
  if (!Number.isInteger(body.promptId)) return json({ error: "Pick a prompt version." }, 400);
  const promptIdA = body.promptId as number;
  const hasCompare = body.comparePromptId !== undefined && body.comparePromptId !== null;
  if (hasCompare && !Number.isInteger(body.comparePromptId)) {
    return json({ error: "Pick a second prompt version." }, 400);
  }
  const promptIdB = hasCompare ? (body.comparePromptId as number) : null;
  const mode: "single" | "compare" = promptIdB !== null ? "compare" : "single";
  const isPrefetch = mode === "single" && body.isPrefetch === true;
  // Only return 202 Accepted to clients that opt into polling get_studio_runs(); older deployed
  // frontends expect a synchronous 200 payload with { pairs, ... }.
  const wantAsync = body.async === true;

  const theme = typeof body.theme === "string" ? body.theme.trim() : "";
  const forcedTopic = typeof body.topic === "string" ? body.topic.trim() : "";
  if (theme.length > MAX_THEME_LENGTH || forcedTopic.length > MAX_THEME_LENGTH) {
    return json({ error: `Keep the theme under ${MAX_THEME_LENGTH} characters.` }, 400);
  }
  const siteNames = Array.isArray(body.avoid) ? body.avoid.slice(0, MAX_AVOID_NAMES) : [];

  if (!server) {
    console.error("AI_INFERENCE_API_HOST is not set");
    return json({ error: "BORG AI is offline right now." }, 503);
  }

  const admin = createClient(supabaseUrl, serviceKey);
  const setupA = await loadBatchSetup(admin, siteNames, promptIdA);
  if (!setupA.version) return json({ error: "That prompt version doesn't exist." }, 404);
  const setupB = promptIdB !== null ? await loadBatchSetup(admin, siteNames, promptIdB) : null;
  if (promptIdB !== null && !setupB?.version) {
    return json({ error: "That prompt version doesn't exist." }, 404);
  }

  const batchGroup = crypto.randomUUID();
  const rowsToInsert = [
    {
      user_id: user.id,
      prompt_id: promptIdA,
      slot: 0,
      mode,
      batch_group: batchGroup,
      is_prefetch: isPrefetch,
      theme,
      topic: forcedTopic || null,
      status: "pending",
    },
    ...(promptIdB !== null
      ? [
          {
            user_id: user.id,
            prompt_id: promptIdB,
            slot: 1,
            mode,
            batch_group: batchGroup,
            is_prefetch: false,
            theme,
            topic: forcedTopic || null,
            status: "queued",
          },
        ]
      : []),
  ];

  const { data: insertedRows, error: insertError } = await admin
    .from("borg_ai_studio_runs")
    .insert(rowsToInsert)
    .select("id, prompt_id, slot, mode, batch_group, is_prefetch, theme, topic, status, started_at, finished_at, ms, result, error")
    .order("slot", { ascending: true });

  if (insertError || !insertedRows?.length) {
    console.error("borg_ai_studio_runs insert failed:", insertError?.message);
    return json({ error: "Could not start Studio batch. Try again." }, 500);
  }

  const runs = insertedRows as StudioRunRow[];

  const executeSlot = async (
    runId: number,
    setup: Awaited<ReturnType<typeof loadBatchSetup>>,
    slotTopic: string,
    budgetMs: number,
  ) => {
    const { messages, topic } = buildMessages({
      config: setup.config,
      prompt: theme,
      topic: slotTopic,
      repeats: [],
      attempt: 1,
    });
    const sent = {
      system: messages[0].content,
      demo: messages.length > 2 ? { user: messages[1].content, assistant: messages[2].content } : null,
      user: messages[messages.length - 1].content,
    };

    const started = Date.now();
    try {
      const raw = await askModel(server, MODEL, messages, setup.config.temperature, budgetMs);
      const ms = Date.now() - started;
      const batch = pickPair(extractDrafts(raw), setup.avoid);
      const result = {
        version: setup.version!.version,
        prompt: sent,
        raw,
        pairs: [
          ...batch.swaps.map((pair) => ({ ...pair, swap: true })),
          ...batch.tackedOn.map((pair) => ({ ...pair, swap: false })),
        ],
        dropped: batch.repeats,
        lost: batch.lost.map(({ original, name, reason }) => ({ original, name, reason })),
      };

      const { error: updateError } = await admin
        .from("borg_ai_studio_runs")
        .update({
          status: "ready",
          topic,
          ms,
          result,
          error: null,
          finished_at: new Date().toISOString(),
        })
        .eq("id", runId);
      if (updateError) console.error("borg_ai_studio_runs ready update failed:", updateError.message);

      return { ok: true as const, status: 200, topic, ms, result };
    } catch (error) {
      console.error("borg-ai-studio model error:", error);
      const timedOut = isTimeoutError(error);
      const message = timedOut
        ? `The model took over ${Math.round((Date.now() - started) / 1000)} s and was cut off. Try again, or trim the prompt.`
        : "The model server couldn't be reached. Try again.";

      const { error: updateError } = await admin
        .from("borg_ai_studio_runs")
        .update({
          status: "error",
          topic,
          result: { prompt: sent },
          error: message,
          finished_at: new Date().toISOString(),
        })
        .eq("id", runId);
      if (updateError) console.error("borg_ai_studio_runs error update failed:", updateError.message);

      return { ok: false as const, status: timedOut ? 504 : 502, topic, error: message, prompt: sent };
    }
  };

  const runWork = async () => {
    // Best-effort cleanup of Studio runs older than 14 days so history stays compact.
    const cutoff = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
    admin
      .from("borg_ai_studio_runs")
      .delete()
      .eq("user_id", user.id)
      .lt("started_at", cutoff)
      .then(() => {}, () => {});

    const startedAll = Date.now();
    const firstBudget = mode === "compare" ? COMPARE_FIRST_BUDGET_MS : MODEL_BUDGET_MS;
    const outcomeA = await executeSlot(runs[0].id, setupA, forcedTopic, firstBudget);

    if (mode !== "compare" || !setupB || !runs[1]) {
      return { outcomeA, outcomeB: null };
    }

    const sharedTopic = outcomeA.topic ?? (forcedTopic || "");
    await admin
      .from("borg_ai_studio_runs")
      .update({
        status: "pending",
        started_at: new Date().toISOString(),
        topic: sharedTopic || null,
      })
      .eq("id", runs[1].id);

    const remaining = COMPARE_TOTAL_BUDGET_MS - (Date.now() - startedAll);
    const budgetB = Math.min(MODEL_BUDGET_MS, Math.max(COMPARE_MIN_SECOND_BUDGET_MS, remaining));
    const outcomeB = await executeSlot(runs[1].id, setupB, sharedTopic, budgetB);
    return { outcomeA, outcomeB };
  };

  const waitUntil = (globalThis as EdgeRuntimeGlobal).EdgeRuntime?.waitUntil;
  if (wantAsync && typeof waitUntil === "function") {
    waitUntil(
      runWork().catch(async (err) => {
        console.error("borg-ai-studio background failure:", err);
        await admin
          .from("borg_ai_studio_runs")
          .update({
            status: "error",
            error: "The model server couldn't be reached. Try again.",
            finished_at: new Date().toISOString(),
          })
          .eq("batch_group", batchGroup)
          .in("status", ["queued", "pending"])
          .then(() => {}, () => {});
      }),
    );

    return json(
      {
        status: "pending",
        mode,
        batchGroup,
        runs,
      },
      202,
    );
  }

  // Fallback when EdgeRuntime.waitUntil isn't present (e.g. local non-EdgeRuntime test).
  const { outcomeA } = await runWork();
  if (mode === "compare") {
    const { data: settled } = await admin
      .from("borg_ai_studio_runs")
      .select("id, prompt_id, slot, mode, batch_group, is_prefetch, theme, topic, status, started_at, finished_at, ms, result, error")
      .eq("batch_group", batchGroup)
      .order("slot", { ascending: true });
    return json({ status: "settled", mode, batchGroup, runs: settled ?? runs });
  }
  if (outcomeA.ok) {
    return json({
      id: runs[0].id,
      batchGroup,
      topic: outcomeA.topic,
      ms: outcomeA.ms,
      ...outcomeA.result,
    });
  }
  return json(
    {
      id: runs[0].id,
      batchGroup,
      error: outcomeA.error,
      topic: outcomeA.topic,
      prompt: outcomeA.prompt,
    },
    outcomeA.status,
  );
});
