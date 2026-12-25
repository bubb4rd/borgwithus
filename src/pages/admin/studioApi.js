import { supabase } from "../../lib/supabase";

// AI Borg Studio data. Like the dashboard, everything goes through admin-only functions
// (is_borg_admin()), defined in supabase/migrations/20261013000000_borg_ai_studio.sql and
// 20261026000000_borg_ai_durable_jobs.sql; the tables behind them have no grants.
//
//   get_borg_studio(p_ratings = 200) -> {
//     prompts:  [{ id, version, label, system_prompt, temperature, example_count, is_live,
//                  created_at, ratings: { good, bad, fixed, model_good, model_rated } }]
//                                                                      oldest version first
//     examples: [{ id, original, name, enabled, source, created_at }]    newest first
//     ratings:  [{ id, prompt_id, theme, original, name, source, verdict, reason, fixed_name,
//                  created_at }]                                         newest first, capped
//   }
//   get_borg_ai_feedback(p_days = 30) -> [{ name, original, source, rolls, last_rolled_at, likes,
//                                           dislikes }]   live AI names members reacted to
//   get_borg_ai_training_data() -> { ratings, liked, examples }
//   get_studio_runs(p_limit = 24) -> [{ id, prompt_id, slot, mode, batch_group, is_prefetch,
//                                       theme, topic, status, started_at, finished_at, ms,
//                                       result, error }]
//   promote_studio_run(p_id) -> void
//   save_borg_prompt / set_live_borg_prompt / add_borg_example / set_borg_example_enabled /
//   rate_borg_name
//
// Test batches come from the borg-ai-studio edge function (admins only, spends no credits, logs
// no rolls; see supabase/functions/borg-ai-studio/index.ts):
//   { promptId, comparePromptId?, theme, topic?, avoid, isPrefetch? }
//   Returns 202 { status: "pending", mode, batchGroup, runs } when EdgeRuntime.waitUntil is active
//   (or settled JSON synchronously in fallback environments).

/** Originals per batch, set by BATCH_SIZE in supabase/functions/_shared/borg-ai.ts. */
export const BATCH_SIZE = 8;
export const MAX_THEME_LENGTH = 120;

/** Letters and digits only, lower-cased: "Sponge Borg" and "SpongeBorg" share one key. */
export const nameKey = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, "");

function isMissingRpcError(error) {
  if (!error) return false;
  const code = String(error.code ?? "");
  const message = String(error.message ?? "");
  return code === "PGRST202" || code === "42883" || /could not find the function|does not exist/i.test(message);
}

async function rpc(name, args) {
  const { data: result, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message || "Request failed");
  return result;
}

// Member feedback is its own call so a failure there doesn't take the rest of the Studio down.
export async function fetchStudio() {
  const [result, feedback] = await Promise.all([
    rpc("get_borg_studio"),
    rpc("get_borg_ai_feedback").then(
      (rows) => ({ rows: rows ?? [], error: null }),
      (failure) => ({ rows: [], error: failure.message })
    ),
  ]);
  return {
    prompts: result?.prompts ?? [],
    examples: result?.examples ?? [],
    ratings: result?.ratings ?? [],
    feedback: feedback.rows,
    feedbackError: feedback.error,
  };
}

/**
 * Fetches the admin's durable Studio runs from Postgres. Returns null if the durable-jobs
 * migration hasn't been applied yet so the UI degrades cleanly to in-memory persistence.
 */
export async function fetchStudioRuns(limit = 24) {
  if (!supabase) return null;
  const { data: rows, error } = await supabase.rpc("get_studio_runs", { p_limit: limit });
  if (error) {
    if (isMissingRpcError(error)) return null;
    throw new Error(error.message || "Request failed");
  }
  return Array.isArray(rows) ? rows : [];
}

/** Promotes a prefetched background run into a normal persisted run when adopted. */
export async function promoteStudioRun(id) {
  if (!supabase || id == null) return;
  try {
    await supabase.rpc("promote_studio_run", { p_id: id });
  } catch {
    // Best-effort promotion; in-memory state already shows the run.
  }
}

/**
 * Fetches the passive Studio Triage Inbox (pending candidates, passive config, and 7-day supply
 * stats). Returns null if the passive-inbox migration hasn't been applied yet so the UI degrades
 * cleanly.
 */
export async function fetchInbox(limit = 60) {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("get_borg_ai_inbox", { p_limit: limit });
  if (error) {
    if (isMissingRpcError(error)) return null;
    throw new Error(error.message || "Request failed");
  }
  return {
    pendingCount: data?.pending_count ?? 0,
    config: data?.config ?? null,
    stats: data?.stats ?? null,
    items: Array.isArray(data?.items) ? data.items : [],
  };
}

export const updatePassiveConfig = (cfg) =>
  rpc("update_borg_ai_passive_config", {
    p_slipstream_enabled: cfg.slipstream_enabled,
    p_nightly_enabled: cfg.nightly_enabled,
    p_inbox_cap: cfg.inbox_cap,
    p_min_swap_score: cfg.min_swap_score,
    p_slipstream_cooldown_min: cfg.slipstream_cooldown_min,
    p_nightly_max_batches: cfg.nightly_max_batches,
    p_topic_mode: cfg.topic_mode,
    p_focus_themes: cfg.focus_themes,
  });

export const decideInboxCandidate = ({ id, action, reason = null, fixedName = null, star = false }) =>
  rpc("decide_borg_ai_candidate", {
    p_id: id,
    p_action: action,
    p_reason: reason || null,
    p_fixed_name: fixedName || null,
    p_star: Boolean(star),
  });

export const undoInboxCandidate = (id) => rpc("undo_borg_ai_candidate", { p_id: id });

export const clearInbox = () => rpc("clear_borg_ai_inbox");

/** Triggers a manual low-priority top-up burst via the borg-ai-passive edge function. */
export async function triggerPassiveBurst({ maxBatches } = {}) {
  const { data: payload, error } = await supabase.functions.invoke("borg-ai-passive", {
    body: {
      force: true,
      ...(typeof maxBatches === "number" ? { maxBatches } : {}),
    },
  });
  const body = error ? await error.context?.json?.().catch(() => null) : payload;
  if (error && !body?.status) {
    throw new Error(body?.error ?? "Couldn't run passive top-up. Try again.");
  }
  return body ?? { status: "ok", added: 0, batches: 0 };
}

/** "borg" fused into a word (LeBorg, Heisenborg). */
export const FUSED_BORG = /\w+borg|borg\w+/i;

/**
 * True when `name` works as a BORG example: either "borg" is fused into a word (Heisenborg) or
 * standalone "Borg" replaces a word inside a multi-word phrase (Brown vs. Borg of Education,
 * Borg in the USA), matching `isUsableName` in supabase/functions/_shared/borg-ai.ts.
 */
export function isUsableExampleName(name) {
  if (typeof name !== "string") return false;
  if (FUSED_BORG.test(name)) return true;
  return /\bborg\b/i.test(name) && name.trim().split(/[\s-]+/).filter(Boolean).length >= 2;
}

/**
 * Every name on the board an example can be made from (BorgsContext rows), one per name.
 */
export function boardPool(rows) {
  const pool = new Map();
  for (const row of rows) {
    const key = nameKey(row.name);
    if (key && isUsableExampleName(row.name) && !pool.has(key)) pool.set(key, { ...row, key });
  }
  return [...pool.values()];
}

export const savePrompt = ({ label, systemPrompt, temperature, exampleCount }) =>
  rpc("save_borg_prompt", {
    p_label: label,
    p_system_prompt: systemPrompt,
    p_temperature: temperature,
    p_example_count: exampleCount,
  });

export const setLivePrompt = (id) => rpc("set_live_borg_prompt", { p_id: id });

export async function fetchTrainingData() {
  const result = await rpc("get_borg_ai_training_data");
  return { ratings: result?.ratings ?? [], liked: result?.liked ?? [], examples: result?.examples ?? [] };
}

export const addExample = ({ original, name }) => rpc("add_borg_example", { p_original: original, p_name: name });

export const setExampleEnabled = (id, enabled) =>
  rpc("set_borg_example_enabled", { p_id: id, p_enabled: enabled });

export const rateName = ({ id, promptId, theme, topic, original, name, source, verdict, reason, fixedName }) =>
  rpc("rate_borg_name", {
    p_id: id ?? null,
    p_prompt_id: promptId,
    p_theme: theme,
    p_original: original,
    p_name: name,
    p_source: source ?? null,
    p_verdict: verdict,
    p_reason: reason || null,
    p_fixed_name: fixedName || null,
    p_topic: topic ?? null,
  });

/**
 * Starts a single or compare Studio test batch. Handles both durable 202 background responses and
 * synchronous fallback responses seamlessly.
 */
export async function startStudioBatch({
  promptId,
  comparePromptId = null,
  theme,
  topic = null,
  avoid,
  isPrefetch = false,
}) {
  const requestBody = {
    promptId,
    theme,
    topic,
    avoid,
    async: true,
    ...(comparePromptId != null ? { comparePromptId } : {}),
    ...(isPrefetch ? { isPrefetch: true } : {}),
  };
  const { data: payload, error } = await supabase.functions.invoke("borg-ai-studio", {
    body: requestBody,
  });
  // Non-2xx responses still carry { error, prompt?, topic? } in the body.
  const body = error ? await error.context?.json?.().catch(() => null) : payload;

  if (!error && body?.status === "pending" && Array.isArray(body?.runs)) {
    return {
      async: true,
      mode: body.mode === "compare" ? "compare" : "single",
      batchGroup: body.batchGroup ?? null,
      runs: body.runs,
    };
  }

  if (!error && body?.status === "settled" && Array.isArray(body?.runs)) {
    return {
      async: false,
      mode: body.mode === "compare" ? "compare" : "single",
      batchGroup: body.batchGroup ?? null,
      runs: body.runs,
    };
  }

  if (!Array.isArray(body?.pairs)) {
    // A timed-out batch still says what was sent, so the prompt can be trimmed.
    throw Object.assign(new Error(body?.error ?? "BORG AI couldn't be reached. Try again."), {
      prompt: body?.prompt ?? null,
      topic: body?.topic ?? null,
    });
  }

  return {
    async: false,
    mode: "single",
    id: body.id ?? null,
    batchGroup: body.batchGroup ?? null,
    batch: {
      pairs: body.pairs,
      dropped: body.dropped ?? [],
      lost: body.lost ?? [],
      topic: body.topic ?? null,
      prompt: body.prompt ?? null,
      raw: body.raw ?? "",
      ms: body.ms ?? null,
    },
  };
}

/** Legacy helper kept for synchronous callers/tests. */
export async function generateBatch({ promptId, theme, topic, avoid }) {
  const started = await startStudioBatch({ promptId, theme, topic, avoid });
  if (started.batch) return started.batch;
  throw new Error("Batch is running in the background.");
}
