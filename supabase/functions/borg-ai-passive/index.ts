import { createClient } from "npm:@supabase/supabase-js@2";
import { modelServer } from "../_shared/borg-ai.ts";
import {
  type PassiveConfig,
  type PassiveState,
  runPassiveBatch,
} from "../_shared/borg-passive.ts";
import { corsHeaders, json } from "../_shared/http.ts";

// Off-peak passive burst generator for the AI Borg Studio Inbox.
// Triggered either by:
//   1. Scheduled GitHub Actions cron with header `X-Passive-Secret: <secret>`
//      (respects nightly_enabled, inbox_cap, cooldown, and member activity checks).
//   2. A signed-in admin clicking "Top up" in Studio Inbox
//      (bypasses nightly_enabled/cooldown via force=true, while still yielding immediately to
//      active member rolls and respecting inbox_cap).

const MODEL = Deno.env.get("BORG_AI_MODEL") ?? "llama2-uncensored";
// Keep total isolate runtime safely under Supabase's 150 s ceiling.
const BURST_TOTAL_BUDGET_MS = 122_000;
// First batch gets enough budget to ride a Runpod cold start; subsequent batches run warm.
const FIRST_BATCH_BUDGET_MS = 95_000;
const WARM_BATCH_BUDGET_MS = 32_000;
const MIN_NEXT_BATCH_MS = 14_000;

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i] ^ bb[i];
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const cronSecret = Deno.env.get("BORG_PASSIVE_CRON_SECRET") || "";
  const server = modelServer();

  // Authenticate either via shared cron secret or admin JWT.
  const providedSecret = req.headers.get("X-Passive-Secret") ?? "";
  let caller: "cron" | "admin" | null = null;

  if (cronSecret && providedSecret && timingSafeEqual(providedSecret, cronSecret)) {
    caller = "cron";
  } else {
    const authorization = req.headers.get("Authorization");
    const token = authorization?.replace(/^Bearer\s+/i, "");
    if (authorization && token) {
      const authClient = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authorization } },
      });
      const [{ data: userData }, { data: isAdmin }] = await Promise.all([
        authClient.auth.getUser(token),
        authClient.rpc("is_borg_admin"),
      ]);
      if (userData?.user && isAdmin === true) caller = "admin";
    }
  }

  if (!caller) return json({ error: "Unauthorized." }, 403);

  let body: { force?: unknown; maxBatches?: unknown } = {};
  try {
    const text = await req.text();
    if (text.trim()) body = JSON.parse(text);
  } catch {
    return json({ error: "Invalid request body." }, 400);
  }

  if (!server) {
    console.error("AI_INFERENCE_API_HOST is not set");
    return json({ error: "BORG AI is offline right now." }, 503);
  }

  const admin = createClient(supabaseUrl, serviceKey);
  const force = caller === "admin" && body.force !== false;

  const { data: claim, error: claimError } = await admin.rpc("claim_passive_slot", {
    p_kind: "nightly",
    p_force: force,
  });
  if (claimError || !claim) {
    console.error("claim_passive_slot (nightly) failed:", claimError?.message);
    return json({ error: "Could not start passive burst." }, 500);
  }

  const slot = claim as {
    allowed: boolean;
    reason: string;
    slots_left: number;
    pending_count: number;
    config: PassiveConfig;
  };

  if (!slot.allowed) {
    return json({
      status: "skipped",
      reason: slot.reason,
      added: 0,
      batches: 0,
      pending_count: slot.pending_count,
    });
  }

  const requestedBatches =
    typeof body.maxBatches === "number" && Number.isInteger(body.maxBatches)
      ? Math.max(1, Math.min(8, body.maxBatches))
      : slot.config.nightly_max_batches;
  const maxBatches = Math.min(requestedBatches, slot.config.nightly_max_batches);

  const startedAt = Date.now();
  let totalAdded = 0;
  let totalDrafts = 0;
  let totalSwaps = 0;
  let totalDroppedLowScore = 0;
  let batchesRun = 0;
  let yielded = false;
  let lastError: string | null = null;
  const sessionNames: string[] = [];
  const sessionOriginals: string[] = [];
  const sessionTopics: string[] = [];

  for (let i = 0; i < maxBatches; i++) {
    const remainingWall = BURST_TOTAL_BUDGET_MS - (Date.now() - startedAt);
    if (remainingWall < MIN_NEXT_BATCH_MS) break;

    const { data: stateData, error: stateError } = await admin.rpc("get_borg_ai_passive_state");
    if (stateError || !stateData) {
      lastError = stateError?.message ?? "Could not read passive state.";
      break;
    }
    const state = stateData as PassiveState;

    // Yield immediately between batches if any member is rolling (or just rolled during cron).
    if (state.members_busy || (caller === "cron" && state.recent_member_roll)) {
      yielded = true;
      break;
    }

    const slotsLeft = Math.max(0, state.config.inbox_cap - state.pending_count);
    if (slotsLeft <= 0) break;

    const batchBudget =
      i === 0
        ? Math.min(FIRST_BATCH_BUDGET_MS, remainingWall)
        : Math.min(WARM_BATCH_BUDGET_MS, remainingWall);

    const outcome = await runPassiveBatch(admin, server, MODEL, {
      origin: "nightly",
      config: state.config,
      recentTopics: [...sessionTopics, ...(state.recent_topics ?? [])],
      avoidNames: [...sessionNames, ...(state.avoid_names ?? [])],
      avoidOriginals: [...sessionOriginals, ...(state.avoid_originals ?? [])],
      slotsLeft,
      budgetMs: batchBudget,
      isColdStart: i === 0,
    });

    batchesRun += 1;
    totalAdded += outcome.added;
    totalDrafts += outcome.drafts;
    totalSwaps += outcome.swaps;
    totalDroppedLowScore += outcome.droppedLowScore;
    sessionNames.push(...outcome.generatedNames);
    sessionOriginals.push(...outcome.generatedOriginals);
    if (outcome.topic) sessionTopics.unshift(outcome.topic);

    if (outcome.yielded) {
      yielded = true;
      break;
    }
    if (outcome.error) {
      lastError = outcome.error;
      // Stop on cold-start connection failure; otherwise keep trying remaining warm batches.
      if (i === 0 && outcome.drafts === 0) break;
    }
  }

  await admin.rpc("record_passive_nightly_result", { p_added: totalAdded }).then(
    () => {},
    (e) => console.error("record_passive_nightly_result failed:", e),
  );

  return json({
    status: yielded ? "yielded" : lastError && totalAdded === 0 && totalDrafts === 0 ? "error" : "ok",
    added: totalAdded,
    batches: batchesRun,
    drafts: totalDrafts,
    swaps: totalSwaps,
    dropped_low_score: totalDroppedLowScore,
    yielded,
    ms: Date.now() - startedAt,
    ...(lastError ? { error: lastError } : {}),
  });
});
