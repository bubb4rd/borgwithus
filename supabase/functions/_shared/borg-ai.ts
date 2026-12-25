// Prompt building, the model call and name filtering for BORG AI, shared by generate-borg-name
// (member rolls) and borg-ai-studio (admin test batches). Uses no Deno or Supabase APIs.

// Every line of the prompt costs model read time and is one more thing for a 7B model to echo
// back, so a request carries only the system prompt, a short format demo and the theme.
export const BATCH_SIZE = 8;
export const MAX_FORMAT_EXAMPLES = 5;
const FORMAT_EXAMPLES = 5;
const MAX_USED_IN_PROMPT = 8;
// Supabase cuts off an unanswered edge function at 150 s, and Runpod's load balancer holds a
// cold-start request for up to 120 s while a worker boots from zero. Keeping the total model
// budget at 120 s leaves 30 s to settle credits and return JSON. A single HTTP attempt caps at
// 95 s so a stalled cold-start connection still leaves ~25 s for an immediate retry against the
// now-warm worker.
export const MODEL_BUDGET_MS = 120_000;
const ATTEMPT_TIMEOUT_MS = 95_000;
const MIN_RETRY_MS = 10_000;
const RETRY_BASE_DELAY_MS = 2_000;
const RETRY_MAX_DELAY_MS = 5_000;
const MAX_TRANSPORT_ATTEMPTS = 25;
const RETRYABLE_STATUSES = new Set([408, 429, 502, 503, 504]);
/** The user turn of the format demo; its examples come from every topic. */
export const DEMO_THEME = "Theme: anything goes";

/** A BORG name and the real name or phrase it riffs on. */
export type Pair = { original: string; name: string };

/** One line of the model's reply: the original it picked and its BORG name, null when unusable. */
export type Draft = { original: string; name: string | null };

/** A BORG name on offer and who made it: the model's own line, or the code's swap of its original. */
export type Candidate = Pair & { source: "model" | "code" };

export const STYLE_PAIRS: Pair[] = [
  { original: "Ron Burgundy", name: "Ron Borgundy" },
  { original: "LeBron James", name: "LeBorg James" },
  { original: "Pablo Escobar", name: "Pablo Escoborg" },
  { original: "Playboi Carti", name: "Playborg Carti" },
  { original: "SpongeBob", name: "SpongeBorg" },
  { original: "Heisenberg", name: "Heisenborg" },
  { original: "Morgan Freeman", name: "Borgan Freeman" },
  { original: "Mark Zuckerberg", name: "Mark Zuckerborg" },
  { original: "Pearl Harbor", name: "Pearl Harborg" },
  { original: "Kareem Abdul-Jabbar", name: "Kareem Abdul-Jaborg" },
  { original: "Brown vs. Board of Education", name: "Brown vs. Borg of Education" },
  { original: "Osama Bin Laden", name: "Osama Borg Laden" },
  { original: "Holy shit its Jason Bourne", name: "Holy shit its Jason Borg" },
  { original: "Born in the USA", name: "Borg in the USA" },
];

// Picked at random when the member leaves the theme blank, so blank rolls don't all start from
// the same prompt and land on the same handful of names. Biased toward phrase-rich, party-jug
// cultural categories whose iconic references carry strong borg-like sounds (bor, bur, ber, bar,
// org, board, born, ford, george, boy, bob, bro) instead of dry single-noun trivia; Studio ratings
// store the topic (borg_ai_ratings.topic), so keep or cut topics by their rating there.
export const TOPICS = [
  "NBA players",
  "NFL players and teams",
  "soccer stars",
  "hip-hop and rap",
  "pop stars",
  "classic rock songs and bands",
  "90s movies",
  "iconic movie quotes",
  "horror movies",
  "Disney and Pixar",
  "cartoon characters",
  "The Simpsons",
  "TV shows and sitcoms",
  "reality TV",
  "video games",
  "Pokemon",
  "Star Wars",
  "Lord of the Rings and Harry Potter",
  "Marvel and DC heroes",
  "villains",
  "US presidents and political scandals",
  "famous court cases and US history",
  "crime and true crime",
  "college and drinking culture",
  "fast food chains and junk food",
  "drinks and booze",
  "car brands and trucks",
  "tech companies and CEOs",
  "board games and arcade classics",
  "2000s nostalgia and internet culture",
  "viral memes and slang",
];

export const SYSTEM_PROMPT = `You pick famous names and phrases for a BORG pun game. A BORG name swaps one sound in the original for "borg" so it still sounds like the original out loud: Ron Burgundy -> Ron Borgundy, Morgan Freeman -> Borgan Freeman, Heisenberg -> Heisenborg, Born in the USA -> Borg in the USA.
- Only pick originals that already contain a sound close to "borg": bor, bur, ber, bar, burg, berg, por, mor, org, bro, board, born, ford, george, bond. Swap exactly that sound.
- Instantly recognisable originals: sports, rap, memes, movies, TV, games, fast food, history, internet culture. Crude and dark humour is fine.
- Every line a different original.
Reply with {count} lines: Original -> BORG name
No numbering, quotes or explanation.`;

/**
 * What a prompt version controls. `{count}` in the system prompt stands for BATCH_SIZE;
 * `formatCount` pairs from `formatExamples` (at most MAX_FORMAT_EXAMPLES) make up the format demo.
 */
export type PromptConfig = {
  systemPrompt: string;
  temperature: number;
  formatExamples: Pair[];
  formatCount: number;
};

export const BUILT_IN_PROMPT: PromptConfig = {
  systemPrompt: SYSTEM_PROMPT,
  temperature: 1.25,
  formatExamples: STYLE_PAIRS,
  formatCount: FORMAT_EXAMPLES,
};

/**
 * The PromptConfig for a get_borg_ai_prompt() result, or null when it names no version. With the
 * example pool switched off entirely, the built-in pairs still show the model the format.
 */
export function storedPrompt(stored: unknown): (PromptConfig & { id: number; version: number }) | null {
  const { prompt, examples } = (stored ?? {}) as {
    prompt?: { id: number; version: number; system_prompt: string; temperature: number | string; example_count: number } | null;
    examples?: Pair[];
  };
  if (!prompt) return null;
  return {
    id: prompt.id,
    version: prompt.version,
    systemPrompt: prompt.system_prompt,
    temperature: Number(prompt.temperature),
    formatExamples: examples?.length ? examples : STYLE_PAIRS,
    formatCount: prompt.example_count,
  };
}

// Letters and digits only, padded so `includes` matches whole words:
// " ron borgundy bears " contains the existing name " ron borgundy ".
function wordKey(name: string) {
  return ` ${name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
}

// Letters and digits only, no spaces: "Sponge Borg" and "SpongeBorg" share one key.
function compactKey(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

const CHATTER = /\b(here'?s|here is|sure|okay|i can|i'm|let me|how about|name:|borg name)\b/i;

function cleanCandidate(text: string) {
  return text
    .replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/gu, "")
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/^(?:\s*(?:[*\-•>#]+|\d+[.)]))*\s*/, "")
    .replace(/^["'“”‘’`]+|["'“”‘’`]+$/g, "")
    .replace(/[.!?,;:]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function splitWords(text: string) {
  return text.trim().split(/[\s-]+/).map(compactKey).filter(Boolean);
}

/**
 * True when `name` looks like a usable BORG name: either "borg" is fused into a word (LeBorg,
 * Heisenborg) or standalone "Borg" replaces a whole word inside a multi-word phrase (Osama Borg
 * Laden, Brown vs. Borg of Education). When `original` is supplied, standalone "Borg" must keep the
 * original's word count so tacked-on words ("Hulk -> Hulk Borg") are rejected immediately.
 */
export function isUsableName(name: string, original?: string) {
  if (name.length < 3 || name.length > 60) return false;
  if (name.split(" ").length > 6) return false;
  if (CHATTER.test(name)) return false;
  if (/\w+borg|borg\w+/i.test(name)) return true;
  if (!/\bborg\b/i.test(name)) return false;
  const words = splitWords(name);
  if (words.length < 2) return false;
  if (original !== undefined) return words.length === splitWords(original).length;
  return true;
}

const ARROW = /\s*(?:-+>|→|=>|[–—]>)\s*/;

// Some replies label each side instead of using an arrow, on two lines ("Original: Halo" then
// "BORG name: Halborg") or one ("Original: Halo, BORG name: Halborg"). Each such pair is rewritten
// as "Halo -> Halborg" before the arrow parsing below.
const LABELLED_PAIR =
  /^[^\S\n]*(?:[*\-•>#]+[^\S\n]*|\d+[.)][^\S\n]*)?\**original\**[^\S\n]*[:=–—-][^\S\n]*([^\n|]+?)[^\S\n]*(?:[\n|,;][^\S\n]*)+\**(?:borg(?:ed)?(?:[^\S\n]+name)?|name)\**[^\S\n]*[:=–—-][^\S\n]*([^\n|]+)/gim;

// Models list "Original -> Name" pairs one per line, or on one line split by "|" or commas, and
// pad them with chatter, quotes, labels ("Original: …") and asides ("Name (Theme)"). Lines
// without an arrow count when a single spaced dash splits them ("Donald Trump - Don Borgump"),
// and labelled pairs count as above. The original is what follows the last label; for the name,
// the shortest fragment that still reads as a borg name wins, or null when none does (code can
// still swap the original). Returns one draft per usable original, without repeats.
export function extractDrafts(raw: string) {
  const drafts = new Map<string, Draft>();
  const text = raw.replace(LABELLED_PAIR, "$1 -> $2");
  for (const entry of text.split(/\r?\n|\||,\s+/)) {
    let sides = entry.split(ARROW);
    if (sides.length === 1) sides = entry.split(/\s+[-–—]\s+/);
    if (sides.length !== 2) continue;
    const original = cleanCandidate(sides[0].split(/:\s+/).at(-1)!);
    // Originals are real names: one holding "borg" is the model getting confused, and "Original"
    // is it echoing the format line.
    if (
      original.length < 2 ||
      original.length > 60 ||
      /borg/i.test(original) ||
      compactKey(original) === "original" ||
      drafts.has(compactKey(original))
    ) {
      continue;
    }
    const candidates = [...sides[1].matchAll(/["“]([^"”]{3,60})["”]/g)].map((match) => match[1]);
    candidates.push(sides[1], ...sides[1].split(/:\s+|[!?]\s+|\s+[-–—]\s+/));
    const name = candidates
      .map(cleanCandidate)
      .filter((candidate) => isUsableName(candidate, original))
      .sort((a, b) => a.length - b.length)[0];
    drafts.set(compactKey(original), { original, name: name ?? null });
  }
  return [...drafts.values()];
}

export type AvoidEntry = { words: string; compact: string };

export function avoidEntries(names: unknown[]): AvoidEntry[] {
  return names
    .filter((name): name is string => typeof name === "string" && /[a-z0-9]/i.test(name))
    .map((name) => ({ words: wordKey(name), compact: compactKey(name) }));
}

// Whether a and b are at most `max` single-letter edits apart (Levenshtein), bailing out as soon
// as every path is over budget.
function withinEdits(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  let cur = new Array<number>(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < rowMin) rowMin = cur[j];
    }
    if (rowMin > max) return false;
    [prev, cur] = [cur, prev];
  }
  return prev[b.length] <= max;
}

const INFLECTION = /^(?:s|es|ed|er|ers|ing)$/;

// Catches inflectional variants that exceed the Levenshtein edit budget ("Waterborg" vs
// "Waterborging", "Heisenborg" vs "Heisenborger") without colliding on short roots like "borg".
function isInflectionOf(a: string, b: string) {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 6 && long.startsWith(short) && INFLECTION.test(long.slice(short.length));
}

/**
 * True when `name` repeats an existing name: one contains the other as whole words
 * ("Ron Borgundy Bears" and "Ron Borgundy"), one is an inflectional variant of the other
 * ("Waterborg" and "Waterborging"), or it is a respelling, one edit per 5 letters of the shorter
 * name, at least one ("Borgan Freemon" for "Borgan Freeman", "Sponge Borgs" for "SpongeBorg").
 */
export function isNearDuplicate(name: string, avoid: AvoidEntry[]) {
  const words = wordKey(name);
  const compact = compactKey(name);
  return avoid.some(
    (entry) =>
      words.includes(entry.words) ||
      entry.words.includes(words) ||
      isInflectionOf(compact, entry.compact) ||
      withinEdits(compact, entry.compact, Math.max(1, Math.floor(Math.min(compact.length, entry.compact.length) / 5))),
  );
}

function sample<T>(items: T[], count: number, random: () => number) {
  const pool = [...items];
  const picked: T[] = [];
  while (picked.length < count && pool.length) {
    picked.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
  }
  return picked;
}

// Function words that should never be swapped wholesale for "Borg" ("Lord of the Rings" should
// swap "Lord", never "of").
const WHOLE_WORD_STOP = new Set([
  "a", "an", "and", "are", "as", "at", "be", "but", "by", "do", "for", "from", "go", "has", "had",
  "her", "his", "how", "in", "is", "it", "its", "my", "no", "nor", "not", "of", "off", "on", "one",
  "or", "our", "out", "own", "per", "so", "the", "to", "too", "up", "us", "was", "we", "who", "why",
  "you",
]);

// Whole 1-syllable words that read effortlessly as standalone "Borg" (like the classics "Brown vs.
// Borg of Education", "Borg in the USA", "Osama Borg Laden", "Holy shit its Jason Borg").
const TIER1_WHOLE =
  /^(?:board|born|bourne|ford|george|bond|bob|boy|boi|bro|bros|war|lord|door|more|four|porn|core|pork|fork|york|stork|cork|corn|horn|torn|worn|morn|thor|gore|bore|sore|lore|shore|store|floor|score|snore|spore|swore|whore|boar|roar|soar|pour|tour|your|court|short|sport|port|fort|sort|mort|north|worth|forth|horse|force|course|source|org|orb|orc|ward|cord|sword|word|bird|third|nerd|herd|turd|curd|bar|car|far|jar|star|scar|tar|burr|fur|purr|blur|slur|sir|borgs?)$/;
const TIER2_WHOLE =
  /^(?:ball|bald|call|fall|hall|mall|tall|wall|all|small|bad|bag|big|bog|bug|bin|bill|rob|job|mob|sob|dog|fog|hog|log|god|rod|pod|nod|mod|odd|pro|bow|low|row|show|snow|blow|flow|glow|grow|know|slow|throw|bone|cone|done|gone|lone|none|phone|stone|tone|zone|boss|loss|moss|toss|cross|gross|bull|full|pull|pool|cool|fool|tool|bowl|soul|goal|hole|pole|role|roll|toll|bark|dark|mark|park|shark|spark|barn|darn|yarn|bart|cart|dart|fart|heart|part|smart|start|art|warner)$/;

// Subword sounds ranked by how closely they match "borg" out loud.
const TIER1_PART =
  /^(?:[bp]{1,2}[ou]r[gkdbtn]?|[a-z]?or[gkdbtn]?|[bp]{1,2}ar[gkdb]?|[a-z]?oor|org|mort|morg|bron|bob|boi|boy|bro|boar|bour|pour|pork|fork|york|lord|ford|born|bird|burg|berg|storm)$/;
const TIER2_PART =
  /^(?:[a-z]?[aeiu]r[gkdbt]?|[a-z]?o[bgdkmnrt]|b[au][gb]|god|buck|kab|bab|bad|bag|ball|bin|bill|bug|pog|dog|hog|log|fog|bacc|reag|trig|[a-z]*r[aeiouy]*g)$/;
const TIER3_PART = /^(?:ba|bo|ob|ab|by)$/;

// Unstressed word-ending suffixes (-ter, -her, -der, -ker, -ler, -ner, -per, -mar, -gar, -hard,
// -on, -ton, -son) that only hit TIER2_PART and sound tacked on at the end of a word (Dexborg,
// Godfatborg, Potborg, Neyborg, Twitborg, Stormtrooborgs, Londborg). True TIER1 endings (-bor,
// -bar, -burg, -berg, -or, -bob, -bron) are matched before this check.
const UNSTRESSED_END = /^(?:[a-z]?[aeiu]r[gkdbt]?|[a-z]?o[nmt])$/;

// Consonant starts that crash against the "-rg" ending of "borg" inside a word (e.g. Borgror,
// Borgkok, Caborgnet's cousins Hiborgscus / Chewborgcca / Eborgcist / Borgjing / Borgsche).
const BAD_RIGHT_JOIN = /^(?:r|[gkqxcj]|sc|sh|ch|sch|([b-df-hj-np-tv-z])\1)/;

function scoreWordSwap(ow: string, nw: string, multiWord: boolean) {
  let best = 0;
  for (let at = nw.indexOf("borg"); at !== -1; at = nw.indexOf("borg", at + 1)) {
    const left = nw.slice(0, at);
    const right = nw.slice(at + 4);
    if (ow.length <= left.length + right.length || !ow.startsWith(left) || !ow.endsWith(right)) continue;
    const swapped = ow.slice(left.length, ow.length - right.length);
    if (swapped.length < 2 || swapped.length > 6 || swapped === "borg") continue;

    if (!left && !right) {
      if (!multiWord || WHOLE_WORD_STOP.has(swapped)) continue;
      if (TIER1_WHOLE.test(swapped)) best = Math.max(best, 8);
      else if (TIER2_WHOLE.test(swapped)) best = Math.max(best, 6);
      else if (swapped.length >= 3 && /(?:^[bp]|or|ur|er|ar|org|ob|og|od|oi|oy|all$)/.test(swapped)) {
        best = Math.max(best, 4);
      }
      continue;
    }

    const rCore = right.replace(/s$/, "");
    if (left && !/[aeiouy]/.test(left)) continue;
    if (rCore && (!/[aeiouy]/.test(rCore) || BAD_RIGHT_JOIN.test(right))) continue;

    const atWordEnd = Boolean(left) && (!right || right === "s");
    const joinBonus = !right || right === "s" || /^[aeiouy]/.test(right) ? 2 : 0;
    if (TIER1_PART.test(swapped)) {
      best = Math.max(best, 6 + joinBonus);
    } else if (TIER2_PART.test(swapped)) {
      if (atWordEnd && UNSTRESSED_END.test(swapped)) continue;
      best = Math.max(best, 4 + joinBonus);
    } else if (
      TIER3_PART.test(swapped) &&
      (!right || /^[aeiouy]|^(?:by|ma|ston|hem)/.test(right))
    ) {
      best = Math.max(best, 3);
    }
  }
  return best;
}

/**
 * Phonetic quality score (0–8) for a BORG sound swap; 0 means it is NOT a clean swap.
 * Accepts both fused swaps (Ron Burgundy -> Ron Borgundy, LeBron James -> LeBorg James) and
 * whole-word swaps in multi-word phrases (Brown vs. Board of Education -> Brown vs. Borg of
 * Education, Bond, James Bond -> Borg, James Borg), while rejecting tacked-on borgs, single-letter
 * replacements, weak non-matching vowels (Beijing -> Borgjing) and consonant crashes (Hiborgscus,
 * Chewborgcca, American Borgror Story).
 */
export function scoreSwap({ original, name }: Pair) {
  const origWords = splitWords(original);
  const nameWords = splitWords(name);
  if (origWords.length !== nameWords.length || !origWords.length) return 0;
  const diffs: [string, string][] = [];
  for (let i = 0; i < origWords.length; i++) {
    if (origWords[i] !== nameWords[i]) diffs.push([origWords[i], nameWords[i]]);
  }
  if (!diffs.length || diffs.length > 2) return 0;
  let worst = Infinity;
  for (const [ow, nw] of diffs) {
    const score = scoreWordSwap(ow, nw, origWords.length >= 2);
    if (score === 0) return 0;
    if (score < worst) worst = score;
  }
  return worst;
}

/** True when `name` is `original` with one (or a repeated) borg-like sound swapped cleanly. */
export function swapsSound(pair: Pair) {
  return scoreSwap(pair) > 0;
}

// Whole words or subword sounds `codeSwap` may replace with "borg". Unlike the old loose `b[aeiouy]+`
// branch, bare ba/be/bi/bu without an r, o or closing labial/velar consonant are excluded so
// Beijing/Cabinet/Hibiscus/Banana never turn into Borgjing/Caborgnet/Hiborgscus/Borgnana.
const SWAPPABLE =
  /\b(?:board|born|bourne|ford|george|bond|boy|boi|bob|ball|bro|bros|war|lord|door|more|four|porn|bar|bird|word)\b|[bp]{1,2}[aeiouy]*r[gkdbtn]?|[a-z]?oor|[b-df-hj-np-tv-z]?[ouea]r[gkdb]?|m?org|mort|storm|god|b(?:oi|oy|o[bdgklmnrt]?|u[grb]|a[bg])/gi;
const MIN_CODE_SWAP_SCORE = 5;

/**
 * The code's own BORG name for `original`: every borg-like sound (fused syllable or whole 1-syllable
 * word in a multi-word phrase) is scored by `scoreSwap`, preferring clean, high-similarity swaps
 * and word-initial hits. Weak swaps (below `MIN_CODE_SWAP_SCORE`), swaps that leave too little of
 * the original ("Ford -> Borg", "Thor -> Tborg") and consonant crashes return null.
 */
export function codeSwap(original: string) {
  const length = compactKey(original).length;
  let best: { name: string; score: number } | null = null;
  for (const match of original.matchAll(SWAPPABLE)) {
    const at = match.index!;
    const sound = match[0];
    const kept = length - compactKey(sound).length;
    if (kept < 3 || kept * 2 < length) continue;
    const head = original.slice(0, at).match(/[a-z]*$/i)![0];
    const borg = sound[0] === sound[0].toUpperCase() ? "Borg" : "borg";
    const name = original.slice(0, at) + borg + original.slice(at + sound.length);
    if (!isUsableName(name, original)) continue;
    const swapScore = scoreSwap({ original, name });
    if (swapScore < MIN_CODE_SWAP_SCORE) continue;
    // Tie-break on word start and b/p + r/o similarity so "Sarah Jessica Parker" picks "Borger"
    // over "Borgah".
    const low = sound.toLowerCase();
    const tie =
      (/^[bp]/.test(low) ? 0.4 : 0) +
      (/[aeiouy]r/.test(low) ? 0.3 : 0) +
      (low.includes("o") ? 0.2 : 0) +
      (head ? 0 : 0.1);
    const total = swapScore + tie;
    if (!best || total > best.score) best = { name, score: total };
  }
  return best?.name ?? null;
}

export type Avoid = { names: AvoidEntry[]; originals: AvoidEntry[] };

/**
 * Why an original the model picked offers no name at all: it repeats a known original, its only
 * names repeat known ones, or the model wrote no usable name and the code couldn't swap it.
 */
export type LostReason = "known-original" | "known-name" | "no-name";

/**
 * Turns a batch of drafts into BORG names. Each fresh original (one that repeats nothing in
 * `avoid` or earlier in the batch) offers up to two swaps, the model's own when it really swaps a
 * sound (`swapsSound`) and the code's (`codeSwap`), plus the model's name as a tacked-on fallback
 * when it doesn't. Names that repeat a known one are skipped. `pair` is a random swap, else a
 * random tacked-on name (a weak name beats an empty roll), else null. `repeats` holds drafts whose
 * original or model name was already known; `lost` holds every draft that offers nothing, and why.
 */
export function pickPair(drafts: Draft[], avoid: Avoid, random = Math.random) {
  const swaps: Candidate[] = [];
  const tackedOn: Candidate[] = [];
  const repeats: Draft[] = [];
  const lost: (Draft & { reason: LostReason })[] = [];
  const taken: Avoid = { names: [], originals: [] };
  const isKnownName = (name: string) => isNearDuplicate(name, avoid.names) || isNearDuplicate(name, taken.names);
  for (const draft of drafts) {
    const { original, name } = draft;
    if (isNearDuplicate(original, avoid.originals) || isNearDuplicate(original, taken.originals)) {
      repeats.push(draft);
      lost.push({ ...draft, reason: "known-original" });
      continue;
    }
    const modelName = name && !isKnownName(name) ? name : null;
    if (name && !modelName) repeats.push(draft);
    const offered: Candidate[] = [];
    if (modelName && swapsSound({ original, name: modelName })) {
      offered.push({ original, name: modelName, source: "model" });
    }
    const coded = codeSwap(original);
    const codedKnown = coded !== null && isKnownName(coded);
    if (coded && !codedKnown && compactKey(coded) !== compactKey(modelName ?? "")) {
      offered.push({ original, name: coded, source: "code" });
    }
    swaps.push(...offered);
    if (modelName && !offered.some((pair) => pair.name === modelName)) {
      tackedOn.push({ original, name: modelName, source: "model" });
      offered.push({ original, name: modelName, source: "model" });
    }
    if (!offered.length) {
      lost.push({ ...draft, reason: (name && !modelName) || codedKnown ? "known-name" : "no-name" });
      continue;
    }
    taken.originals.push(...avoidEntries([original]));
    taken.names.push(...avoidEntries(offered.map((pair) => pair.name)));
  }
  // Rank real swaps best-first (Studio lists strongest candidates at the top) and pick randomly
  // among the top scoring tier (within 1 point of the best swap) so a great pun isn't beaten by a
  // weak one while still keeping variety across rolls.
  swaps.sort((a, b) => scoreSwap(b) - scoreSwap(a));
  let pool: Candidate[];
  if (swaps.length) {
    const topScore = scoreSwap(swaps[0]);
    pool = swaps.filter((candidate) => scoreSwap(candidate) >= topScore - 1);
  } else {
    pool = tackedOn;
  }
  return { pair: pool.length ? pool[Math.floor(random() * pool.length)] : null, swaps, tackedOn, repeats, lost };
}

export type PromptInput = {
  config: PromptConfig;
  /** The member's theme, already trimmed; empty for a random topic. */
  prompt: string;
  /** The topic to use when the theme is empty, instead of a random one (Studio comparisons). */
  topic?: string | null;
  /** Drafts this request already threw out as repeats; listed to the model on retries only. */
  repeats: Draft[];
  attempt: number;
};

/** Where the swap sits in a BORG name: at its start (Borgan Freeman), its end (Heisenborg) or between. */
export function swapPosition(name: string): "start" | "middle" | "end" {
  const key = compactKey(name);
  if (key.startsWith("borg")) return "start";
  return /borgs?$/.test(key) ? "end" : "middle";
}

/**
 * Up to `count` pairs for the format demo: real sound swaps only (`swapsSound`), taken in turn
 * from start, middle and end swaps so the model sees borg land in different places. The built-in
 * pairs stand in when no pair in `pairs` is a real swap.
 */
export function formatDemo(pairs: Pair[], count: number, random = Math.random) {
  const swaps = pairs.filter(swapsSound);
  const groups = new Map<string, Pair[]>();
  for (const pair of sample(swaps.length ? swaps : STYLE_PAIRS, Infinity, random)) {
    const position = swapPosition(pair.name);
    groups.set(position, [...(groups.get(position) ?? []), pair]);
  }
  const turns = sample([...groups.values()], groups.size, random);
  const picked: Pair[] = [];
  while (picked.length < count && turns.some((group) => group.length)) {
    for (const group of turns) {
      if (picked.length < count && group.length) picked.push(group.shift()!);
    }
  }
  return picked;
}

/**
 * The chat messages for one batch, and the random topic picked when the theme is blank. The
 * format examples go in as an earlier exchange (a "Theme: anything goes" turn answered with
 * example lines), which Llama 2 chat models copy more reliably than a list in the request. The
 * names a retry must not repeat are only listed from attempt 2, from this request's repeats:
 * `pickPair` already checks every batch against the site's names in code.
 */
export function buildMessages({ config, prompt, topic: forcedTopic, repeats, attempt }: PromptInput, random = Math.random) {
  const topic = prompt ? null : forcedTopic || sample(TOPICS, 1, random)[0];
  const messages = [{ role: "system", content: config.systemPrompt.replaceAll("{count}", String(BATCH_SIZE)) }];
  const demo = formatDemo(config.formatExamples, Math.min(config.formatCount, MAX_FORMAT_EXAMPLES), random);
  if (demo.length) {
    messages.push(
      { role: "user", content: DEMO_THEME },
      { role: "assistant", content: demo.map(({ original, name }) => `${original} -> ${name}`).join("\n") },
    );
  }
  const lines: string[] = [];
  if (attempt > 1) {
    const originals = repeats.map(({ original }) => original);
    const names = repeats.flatMap(({ name }) => (name ? [name] : []));
    if (originals.length) lines.push(`Used originals: ${originals.slice(0, MAX_USED_IN_PROMPT).join(" | ")}`);
    if (names.length) lines.push(`Used names: ${names.slice(0, MAX_USED_IN_PROMPT).join(" | ")}`);
  }
  lines.push(prompt ? `Theme from the user: ${prompt}` : `Theme: ${topic}`);
  if (attempt > 1) {
    lines.push("Reply with ONLY the new lines, each in the form: Original -> BORG name");
  }
  messages.push({ role: "user", content: lines.join("\n") });
  return { topic, messages };
}

/** Where the Ollama model runs. `apiKey` is sent as a Bearer token (Runpod requires one). */
export type ModelServer = { host: string; apiKey?: string };

/** AI_INFERENCE_API_HOST and the optional AI_INFERENCE_API_KEY, or null when no host is set. */
export function modelServer(): ModelServer | null {
  const host = Deno.env.get("AI_INFERENCE_API_HOST")?.replace(/\/$/, "");
  if (!host) return null;
  return { host, apiKey: Deno.env.get("AI_INFERENCE_API_KEY") || undefined };
}

export class ModelHttpError extends Error {
  constructor(
    public readonly status: number,
    body: string,
  ) {
    super(`Model request failed (${status}): ${body.slice(0, 200)}`);
    this.name = "ModelHttpError";
  }
}

export class ModelYieldedError extends Error {
  constructor(message = "Model worker yielded to higher-priority traffic") {
    super(message);
    this.name = "ModelYieldedError";
  }
}

/** True when `error` came from a request timeout (AbortSignal timeout or upstream 504). */
export function isTimeoutError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "TimeoutError") ||
    (error instanceof ModelHttpError && error.status === 504)
  );
}

/** True when a low-priority passive request yielded to higher-priority traffic. */
export function isYieldedError(error: unknown): boolean {
  return error instanceof ModelYieldedError;
}

export type AskModelOptions = {
  fetchFn?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  attemptTimeoutMs?: number;
  minRetryMs?: number;
  retryBaseDelayMs?: number;
  priority?: "high" | "low";
};

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Asks the model within `timeoutMs` (at most MODEL_BUDGET_MS), retrying transient cold-start
 * errors (408/429/502/503/504, network drops, or a first-attempt timeout while enough budget
 * remains for a warm retry). Low-priority passive requests yield immediately on 429/X-Yielded
 * instead of retrying so they never queue against live member rolls.
 */
export async function askModel(
  server: ModelServer,
  model: string,
  messages: { role: string; content: string }[],
  temperature: number,
  timeoutMs = MODEL_BUDGET_MS,
  opts: AskModelOptions = {},
) {
  const fetchFn = opts.fetchFn ?? fetch;
  const sleep = opts.sleep ?? defaultSleep;
  const now = opts.now ?? Date.now;
  const attemptTimeoutMs = opts.attemptTimeoutMs ?? ATTEMPT_TIMEOUT_MS;
  const minRetryMs = opts.minRetryMs ?? MIN_RETRY_MS;
  const retryBaseDelayMs = opts.retryBaseDelayMs ?? RETRY_BASE_DELAY_MS;
  const priority = opts.priority === "low" ? "low" : "high";

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Priority": priority,
  };
  if (server.apiKey) headers.Authorization = `Bearer ${server.apiKey}`;
  const body = JSON.stringify({
    model,
    stream: false,
    // A batch of 8 pairs (including longer phrases like "Brown vs. Board of Education") fits in
    // ~175 tokens; the cap stops a rambling model from running into the timeout. keep_alive keeps
    // it loaded between rolls instead of the default 5 minutes, so a quiet spell doesn't cost the
    // next member a cold start.
    keep_alive: "30m",
    options: { temperature, num_predict: 190 },
    messages,
  });

  const started = now();
  const deadline = started + Math.min(timeoutMs, MODEL_BUDGET_MS);
  let lastError: unknown;

  for (let attempt = 1; attempt <= MAX_TRANSPORT_ATTEMPTS; attempt++) {
    const remaining = deadline - now();
    if (remaining < 1_000) {
      throw lastError ?? new DOMException("Model request timed out", "TimeoutError");
    }

    const attemptMs = Math.min(remaining, attemptTimeoutMs);
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(new DOMException("Model request timed out", "TimeoutError")),
      attemptMs,
    );
    let timedOut = false;
    try {
      const response = await fetchFn(`${server.host}/api/chat`, {
        method: "POST",
        headers,
        signal: controller.signal,
        body,
      });

      if (!response.ok) {
        const text = await response.text();
        const workerYielded =
          response.headers.get("X-Yielded") === "1" ||
          (response.status === 429 && /"yielded"\s*:\s*true/.test(text));
        if (priority === "low" && workerYielded) {
          throw new ModelYieldedError(text || "Worker busy with higher-priority traffic.");
        }
        const error = new ModelHttpError(response.status, text);
        if (!RETRYABLE_STATUSES.has(response.status)) throw error;
        lastError = error;
        timedOut = response.status === 504;
      } else {
        const output: { message?: { content?: unknown } } = await response.json();
        return typeof output.message?.content === "string" ? output.message.content : "";
      }
    } catch (error) {
      if (error instanceof ModelYieldedError) throw error;
      if (error instanceof ModelHttpError && !RETRYABLE_STATUSES.has(error.status)) throw error;
      lastError = error;
      timedOut = error instanceof DOMException && error.name === "TimeoutError";
    } finally {
      clearTimeout(timer);
    }

    const leftAfter = deadline - now();
    if (attempt >= MAX_TRANSPORT_ATTEMPTS || leftAfter < minRetryMs) {
      throw lastError;
    }

    const reason = lastError instanceof Error ? lastError.message : String(lastError);
    console.warn(
      `askModel attempt ${attempt} failed after ${Math.round((now() - started) / 1000)} s (${reason}); retrying with ${Math.round(leftAfter / 1000)} s left`,
    );

    // On a timeout/504, retry immediately so a worker that just finished booting is hit before
    // Runpod's idle timeout terminates it. For 502/503/network blips, back off gently.
    if (!timedOut) {
      const delay = Math.min(retryBaseDelayMs * attempt, RETRY_MAX_DELAY_MS, Math.max(0, leftAfter - minRetryMs));
      if (delay > 0) await sleep(delay);
    }
  }

  throw lastError ?? new DOMException("Model request timed out", "TimeoutError");
}
