// Unit tests for passive BORG AI candidate selection, topic steering, and worker priority yielding.
import { assert, assertEquals, assertRejects } from "jsr:@std/assert@1";
import {
  askModel,
  type Candidate,
  isYieldedError,
  ModelYieldedError,
  TOPICS,
} from "./borg-ai.ts";
import { pickPassiveTarget, selectPassiveCandidates } from "./borg-passive.ts";

function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

Deno.test("selectPassiveCandidates excludes winner, deduplicates by original, and filters weak swaps", () => {
  const swaps: Candidate[] = [
    { original: "Ron Burgundy", name: "Ron Borgundy", source: "model" }, // winner (excluded)
    { original: "Ron Burgundy", name: "Ron Borgundy Alt", source: "code" }, // same original as winner
    { original: "LeBron James", name: "LeBorg James", source: "code" },
    { original: "LeBron James", name: "LeBorg James", source: "model" }, // model preferred over code on tie
    { original: "Pearl Harbor", name: "Pearl Harborg", source: "model" }, // score 8
    { original: "Morgan Freeman", name: "Borgan Freeman", source: "code" }, // score 8
    { original: "Batman", name: "Borgman", source: "model" }, // weak score 3 (< 6)
  ];

  const picked = selectPassiveCandidates(swaps, {
    minSwapScore: 6,
    excludeNames: ["Ron Borgundy"],
    excludeOriginals: ["Ron Burgundy"],
    maxItems: 6,
  });

  assertEquals(
    picked.map((c) => `${c.original} -> ${c.name} (${c.source})`),
    [
      "LeBron James -> LeBorg James (model)",
      "Pearl Harbor -> Pearl Harborg (model)",
      "Morgan Freeman -> Borgan Freeman (code)",
    ],
  );
  assert(picked.every((c) => c.score >= 6));
});

Deno.test("pickPassiveTarget roams across unseen TOPICS before repeating", () => {
  const recentTopics = TOPICS.slice(0, TOPICS.length - 2);
  const remaining = new Set(TOPICS.slice(TOPICS.length - 2));
  const rng = seeded(42);

  for (let i = 0; i < 10; i++) {
    const target = pickPassiveTarget(
      { topicMode: "roam", focusThemes: ["Halloween"], recentTopics },
      rng,
    );
    assertEquals(target.theme, "");
    assert(target.topic && remaining.has(target.topic), `expected unseen topic, got ${target.topic}`);
  }
});

Deno.test("pickPassiveTarget respects focus and mix modes with graceful fallback when focus is empty", () => {
  const focusTarget = pickPassiveTarget(
    { topicMode: "focus", focusThemes: ["March Madness", "90s cartoons"], recentTopics: [] },
    () => 0.1,
  );
  assertEquals(focusTarget, { theme: "March Madness", topic: null });

  // Focus mode with empty focus list falls back cleanly to roaming TOPICS.
  const emptyFocus = pickPassiveTarget(
    { topicMode: "focus", focusThemes: [], recentTopics: [] },
    () => 0.0,
  );
  assertEquals(emptyFocus.theme, "");
  assertEquals(emptyFocus.topic, TOPICS[0]);

  // Mix mode splits 50/50 between focus themes (< 0.5) and roaming TOPICS (>= 0.5).
  const mixFocus = pickPassiveTarget(
    { topicMode: "mix", focusThemes: ["Halloween"], recentTopics: [] },
    () => 0.2,
  );
  assertEquals(mixFocus, { theme: "Halloween", topic: null });

  const mixRoam = pickPassiveTarget(
    { topicMode: "mix", focusThemes: ["Halloween"], recentTopics: [] },
    () => 0.8,
  );
  assertEquals(mixRoam.theme, "");
  assert(mixRoam.topic !== null);
});

Deno.test("askModel sends X-Priority and yields immediately on worker X-Yielded 429, but retries generic Runpod 429", async () => {
  let calls = 0;
  let seenPriority: string | null = null;
  const yieldFetch: typeof fetch = (_input, init) => {
    calls += 1;
    seenPriority = new Headers(init?.headers).get("X-Priority");
    return Promise.resolve(
      new Response(JSON.stringify({ error: "busy", yielded: true }), {
        status: 429,
        headers: { "Content-Type": "application/json", "X-Yielded": "1" },
      }),
    );
  };

  const err = await assertRejects(
    () =>
      askModel(
        { host: "http://mock-worker" },
        "borg-llama",
        [{ role: "user", content: "hi" }],
        1.0,
        30_000,
        { fetchFn: yieldFetch, priority: "low", sleep: () => Promise.resolve() },
      ),
    ModelYieldedError,
  );

  assert(isYieldedError(err));
  assertEquals(seenPriority, "low");
  assertEquals(calls, 1, "low-priority call must yield on worker X-Yielded 429 without retrying");

  // A generic 429 without X-Yielded (e.g. Runpod load balancer scaling up) still retries.
  let runpodCalls = 0;
  const runpodFetch: typeof fetch = () => {
    runpodCalls += 1;
    if (runpodCalls === 1) {
      return Promise.resolve(new Response("scaling up", { status: 429 }));
    }
    return Promise.resolve(
      new Response(JSON.stringify({ message: { content: "Ron Burgundy -> Ron Borgundy" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
  };

  const content = await askModel(
    { host: "http://mock-worker" },
    "borg-llama",
    [{ role: "user", content: "hi" }],
    1.0,
    30_000,
    { fetchFn: runpodFetch, priority: "low", sleep: () => Promise.resolve() },
  );
  assertEquals(runpodCalls, 2);
  assertEquals(content, "Ron Burgundy -> Ron Borgundy");
});
