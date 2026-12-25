// Passive BORG AI candidate selection, topic steering, leftover harvesting, and low-priority
// batch generation shared by generate-borg-name (harvest + warm-tail slipstream) and
// borg-ai-passive (off-peak scheduled bursts & manual top-ups).

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import {
  askModel,
  avoidEntries,
  buildMessages,
  type Candidate,
  type Draft,
  extractDrafts,
  isYieldedError,
  type ModelServer,
  pickPair,
  scoreSwap,
  TOPICS,
} from "./borg-ai.ts";
import { loadBatchSetup } from "./borg-setup.ts";

export type PassiveOrigin = "harvest" | "slipstream" | "nightly";
export type PassiveTopicMode = "roam" | "mix" | "focus";

export type PassiveConfig = {
  slipstream_enabled: boolean;
  nightly_enabled: boolean;
  inbox_cap: number;
  min_swap_score: number;
  slipstream_cooldown_min: number;
  nightly_max_batches: number;
  topic_mode: PassiveTopicMode;
  focus_themes: string[];
  focus_updated_at?: string | null;
  last_slipstream_at?: string | null;
  last_nightly_at?: string | null;
  last_nightly_added?: number;
};

export type PassiveState = {
  config: PassiveConfig;
  pending_count: number;
  members_busy: boolean;
  recent_member_roll: boolean;
  recent_topics: string[];
  avoid_names: string[];
  avoid_originals: string[];
};

export type PassiveCandidateRow = {
  name: string;
  original: string;
  source: "model" | "code";
  origin: PassiveOrigin;
  prompt_id: number | null;
  theme: string;
  topic: string | null;
  swap_score: number;
};

function compact(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

/**
 * Picks clean, high-scoring swaps to enqueue in borg_ai_inbox:
 * - excludes any candidate matching `excludeNames` or `excludeOriginals` (e.g. the winner just
 *   handed to a member)
 * - keeps at most one best candidate per original (highest swap score, breaking ties in favour
 *   of the model's own swap over a code swap)
 * - filters out swaps below `minSwapScore`
 */
export function selectPassiveCandidates(
  swaps: Candidate[],
  opts: {
    minSwapScore?: number;
    excludeNames?: string[];
    excludeOriginals?: string[];
    maxItems?: number;
  } = {},
) {
  const minSwapScore = opts.minSwapScore ?? 4;
  const maxItems = opts.maxItems ?? 8;
  const skipNames = new Set((opts.excludeNames ?? []).map(compact).filter(Boolean));
  const skipOriginals = new Set((opts.excludeOriginals ?? []).map(compact).filter(Boolean));

  const bestByOriginal = new Map<string, Candidate & { score: number }>();

  for (const candidate of swaps) {
    const nameKey = compact(candidate.name);
    const origKey = compact(candidate.original);
    if (!nameKey || !origKey) continue;
    if (skipNames.has(nameKey) || skipOriginals.has(origKey)) continue;

    const score = scoreSwap(candidate);
    if (score < minSwapScore) continue;

    const existing = bestByOriginal.get(origKey);
    const beats =
      !existing ||
      score > existing.score ||
      (score === existing.score && candidate.source === "model" && existing.source !== "model");
    if (beats) bestByOriginal.set(origKey, { ...candidate, score });
  }

  return [...bestByOriginal.values()]
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.source !== b.source) return a.source === "model" ? -1 : 1;
      return a.name.localeCompare(b.name);
    })
    .slice(0, maxItems);
}

/**
 * Picks the theme or random topic for a passive batch according to the admin's steering mode:
 * - "focus": uses focus_themes when non-empty
 * - "mix": 50/50 between focus_themes and roaming TOPICS
 * - "roam": spreads evenly across TOPICS, avoiding topics seen recently in the inbox
 */
export function pickPassiveTarget(
  opts: {
    topicMode: PassiveTopicMode;
    focusThemes: string[];
    recentTopics: string[];
  },
  random = Math.random,
): { theme: string; topic: string | null } {
  const focus = (opts.focusThemes ?? []).map((t) => t.trim()).filter(Boolean);
  const useFocus =
    focus.length > 0 &&
    (opts.topicMode === "focus" || (opts.topicMode === "mix" && random() < 0.5));

  if (useFocus) {
    const picked = focus[Math.floor(random() * focus.length)];
    return { theme: picked, topic: null };
  }

  const recentSet = new Set((opts.recentTopics ?? []).map((t) => t.toLowerCase()));
  const freshTopics = TOPICS.filter((t) => !recentSet.has(t.toLowerCase()));
  const pool = freshTopics.length > 0 ? freshTopics : TOPICS;
  const picked = pool[Math.floor(random() * pool.length)];
  return { theme: "", topic: picked };
}

/**
 * Harvests unused high-scoring swaps from a member roll into borg_ai_inbox.
 * Pure DB insert — costs 0 extra GPU and never throws.
 */
export async function harvestRollLeftovers(
  admin: SupabaseClient,
  opts: {
    swaps: Candidate[];
    winner: Candidate | null;
    promptId: number | null;
    theme: string;
    topic: string | null;
    minSwapScore?: number;
  },
): Promise<number> {
  if (!opts.swaps.length) return 0;
  try {
    // Pass down to the DB's live min_swap_score check (table minimum is 3) so admin setting
    // changes apply immediately to harvests too without an extra round-trip.
    const chosen = selectPassiveCandidates(opts.swaps, {
      minSwapScore: opts.minSwapScore ?? 3,
      excludeNames: opts.winner ? [opts.winner.name] : [],
      excludeOriginals: opts.winner ? [opts.winner.original] : [],
      maxItems: 8,
    });
    if (!chosen.length) return 0;

    const items: PassiveCandidateRow[] = chosen.map((c) => ({
      name: c.name,
      original: c.original,
      source: c.source,
      origin: "harvest",
      prompt_id: opts.promptId,
      theme: opts.theme,
      topic: opts.theme ? null : opts.topic,
      swap_score: c.score,
    }));

    const { data, error } = await admin.rpc("enqueue_borg_ai_candidates", { p_items: items });
    if (error) {
      console.error("enqueue_borg_ai_candidates (harvest) failed:", error.message);
      return 0;
    }
    return typeof data === "number" ? data : 0;
  } catch (err) {
    console.error("harvestRollLeftovers error:", err);
    return 0;
  }
}

export type PassiveBatchOutcome = {
  added: number;
  yielded: boolean;
  error?: string;
  drafts: number;
  swaps: number;
  droppedLowScore: number;
  theme: string;
  topic: string | null;
  generatedNames: string[];
  generatedOriginals: string[];
};

const MIN_RETRY_BATCH_BUDGET_MS = 14_000;

/**
 * Runs a single low-priority passive batch using the live prompt version, feeding inbox avoid
 * lists so dismissed/pending candidates aren't regenerated. If attempt 1 produces fewer than 2
 * usable candidates (typically because the model echoed known names) and budget remains, runs one
 * quick retry listing the repeats — matching generate-borg-name's own retry loop.
 */
export async function runPassiveBatch(
  admin: SupabaseClient,
  server: ModelServer,
  model: string,
  opts: {
    origin: "slipstream" | "nightly";
    config: PassiveConfig;
    recentTopics: string[];
    avoidNames: string[];
    avoidOriginals: string[];
    slotsLeft: number;
    budgetMs: number;
    isColdStart?: boolean;
  },
): Promise<PassiveBatchOutcome> {
  const target = pickPassiveTarget({
    topicMode: opts.config.topic_mode,
    focusThemes: opts.config.focus_themes,
    recentTopics: opts.recentTopics,
  });

  const setup = await loadBatchSetup(admin, opts.avoidNames, null);
  const avoid = {
    names: [...setup.avoid.names],
    originals: [...setup.avoid.originals, ...avoidEntries(opts.avoidOriginals)],
  };

  const deadline = Date.now() + opts.budgetMs;
  const repeats: Draft[] = [];
  const collectedSwaps: Candidate[] = [];
  let totalDrafts = 0;
  let usedTopic = target.topic;

  for (let attempt = 1; attempt <= 2; attempt++) {
    const remaining = deadline - Date.now();
    if (attempt > 1 && remaining < MIN_RETRY_BATCH_BUDGET_MS) break;

    const { messages, topic } = buildMessages({
      config: setup.config,
      prompt: target.theme,
      topic: target.topic,
      repeats,
      attempt,
    });
    usedTopic = topic ?? target.topic;

    let raw: string;
    try {
      const attemptTimeoutMs =
        attempt === 1 && opts.isColdStart
          ? Math.min(remaining, 95_000)
          : Math.min(remaining, 45_000);
      raw = await askModel(server, model, messages, setup.config.temperature, remaining, {
        priority: "low",
        attemptTimeoutMs,
      });
    } catch (err) {
      if (isYieldedError(err)) {
        return {
          added: 0,
          yielded: true,
          drafts: totalDrafts,
          swaps: collectedSwaps.length,
          droppedLowScore: 0,
          theme: target.theme,
          topic: usedTopic,
          generatedNames: [],
          generatedOriginals: [],
        };
      }
      if (collectedSwaps.length > 0) break;
      return {
        added: 0,
        yielded: false,
        error: err instanceof Error ? err.message : String(err),
        drafts: totalDrafts,
        swaps: 0,
        droppedLowScore: 0,
        theme: target.theme,
        topic: usedTopic,
        generatedNames: [],
        generatedOriginals: [],
      };
    }

    const drafts = extractDrafts(raw);
    totalDrafts += drafts.length;
    const batch = pickPair(drafts, avoid);
    collectedSwaps.push(...batch.swaps);
    repeats.push(...batch.repeats, ...batch.tackedOn);

    // Feed newly collected swaps into avoid so attempt 2 won't repeat attempt 1's fresh finds.
    for (const c of batch.swaps) {
      avoid.names.push(...avoidEntries([c.name]));
      avoid.originals.push(...avoidEntries([c.original]));
    }

    const passingSoFar = selectPassiveCandidates(collectedSwaps, {
      minSwapScore: opts.config.min_swap_score,
      maxItems: Math.min(opts.slotsLeft, 8),
    });
    if (passingSoFar.length >= 2) break;
  }

  const allUniqueSwaps = selectPassiveCandidates(collectedSwaps, {
    minSwapScore: 1,
    maxItems: 16,
  });
  const chosen = selectPassiveCandidates(collectedSwaps, {
    minSwapScore: opts.config.min_swap_score,
    maxItems: Math.min(opts.slotsLeft, 8),
  });
  const droppedLowScore = Math.max(0, allUniqueSwaps.length - chosen.length);

  const generatedNames = chosen.map((c) => c.name);
  const generatedOriginals = chosen.map((c) => c.original);
  if (!chosen.length) {
    return {
      added: 0,
      yielded: false,
      drafts: totalDrafts,
      swaps: allUniqueSwaps.length,
      droppedLowScore,
      theme: target.theme,
      topic: usedTopic,
      generatedNames,
      generatedOriginals,
    };
  }

  const items: PassiveCandidateRow[] = chosen.map((c) => ({
    name: c.name,
    original: c.original,
    source: c.source,
    origin: opts.origin,
    prompt_id: setup.version?.id ?? null,
    theme: target.theme,
    topic: target.theme ? null : usedTopic,
    swap_score: c.score,
  }));

  const { data, error } = await admin.rpc("enqueue_borg_ai_candidates", { p_items: items });
  if (error) {
    console.error(`enqueue_borg_ai_candidates (${opts.origin}) failed:`, error.message);
    return {
      added: 0,
      yielded: false,
      error: error.message,
      drafts: totalDrafts,
      swaps: allUniqueSwaps.length,
      droppedLowScore,
      theme: target.theme,
      topic: usedTopic,
      generatedNames,
      generatedOriginals,
    };
  }

  return {
    added: typeof data === "number" ? data : 0,
    yielded: false,
    drafts: totalDrafts,
    swaps: allUniqueSwaps.length,
    droppedLowScore,
    theme: target.theme,
    topic: usedTopic,
    generatedNames,
    generatedOriginals,
  };
}

/**
 * Warm-tail slipstream: runs inside generate-borg-name's waitUntil AFTER the member's result has
 * already settled. Claims a cooldown-gated slot, confirms no member is pending, and runs up to 2
 * quick low-priority batches on the already-warm GPU (re-checking member activity before batch 2).
 */
export async function maybeRunSlipstream(
  admin: SupabaseClient,
  server: ModelServer,
  model: string,
  opts: { startedAtMs: number; maxWallMs?: number },
): Promise<{ ran: boolean; added: number; reason: string }> {
  const maxWallMs = opts.maxWallMs ?? 120_000;
  const remaining = maxWallMs - (Date.now() - opts.startedAtMs);
  if (remaining < 18_000) {
    return { ran: false, added: 0, reason: "low_wall_budget" };
  }

  try {
    const { data: claim, error: claimError } = await admin.rpc("claim_passive_slot", {
      p_kind: "slipstream",
      p_force: false,
    });
    if (claimError || !claim) {
      if (claimError) console.error("claim_passive_slot (slipstream) failed:", claimError.message);
      return { ran: false, added: 0, reason: "claim_error" };
    }
    const slot = claim as {
      allowed: boolean;
      reason: string;
      slots_left: number;
      config: PassiveConfig;
    };
    if (!slot.allowed) {
      return { ran: false, added: 0, reason: slot.reason };
    }

    let totalAdded = 0;
    const sessionNames: string[] = [];
    const sessionOriginals: string[] = [];
    const sessionTopics: string[] = [];
    const maxWarmBatches = slot.slots_left >= 6 ? 2 : 1;

    for (let i = 0; i < maxWarmBatches; i++) {
      const leftWall = maxWallMs - (Date.now() - opts.startedAtMs);
      if (leftWall < 16_000) break;

      const { data: stateData, error: stateError } = await admin.rpc("get_borg_ai_passive_state");
      if (stateError || !stateData) {
        if (stateError) console.error("get_borg_ai_passive_state failed:", stateError.message);
        break;
      }
      const state = stateData as PassiveState;
      if (state.members_busy) {
        return { ran: i > 0, added: totalAdded, reason: "members_busy" };
      }

      const slotsLeft = Math.max(0, state.config.inbox_cap - state.pending_count);
      if (slotsLeft <= 0) break;

      const batchBudget = Math.min(24_000, Math.max(14_000, leftWall));
      const outcome = await runPassiveBatch(admin, server, model, {
        origin: "slipstream",
        config: slot.config,
        recentTopics: [...sessionTopics, ...(state.recent_topics ?? [])],
        avoidNames: [...sessionNames, ...(state.avoid_names ?? [])],
        avoidOriginals: [...sessionOriginals, ...(state.avoid_originals ?? [])],
        slotsLeft,
        budgetMs: batchBudget,
        isColdStart: false,
      });

      totalAdded += outcome.added;
      sessionNames.push(...outcome.generatedNames);
      sessionOriginals.push(...outcome.generatedOriginals);
      if (outcome.topic) sessionTopics.unshift(outcome.topic);

      if (outcome.yielded) return { ran: true, added: totalAdded, reason: "yielded" };
      if (outcome.error) break;
    }

    return { ran: true, added: totalAdded, reason: "ok" };
  } catch (err) {
    console.error("maybeRunSlipstream error:", err);
    return { ran: false, added: 0, reason: "exception" };
  }
}
