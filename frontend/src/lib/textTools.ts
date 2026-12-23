// Pure text logic behind the Reading Time Calculator, Readability Checker and
// Hook Generator tools. Everything runs in the browser: the readability page
// promises that pasted text never leaves the device.

// ─── Words and reading time ──────────────────────────────────────────────────

/** Words are runs of letters/digits; apostrophes and hyphens stay inside words
 *  ("don't", "well-known"), decimals are one word ("3.5"), and punctuation or
 *  Markdown symbols don't count. */
const WORD_RE = /[\p{L}\p{N}]+(?:(?:['’\-][\p{L}\p{N}]+)|(?:(?<=\p{N})[.,]\p{N}+))*/gu;

export function countWords(text: string): number {
  return text.match(WORD_RE)?.length ?? 0;
}

export const READING_SPEEDS = [
  { key: "slow", label: "Slow reader", wpm: 200 },
  { key: "average", label: "Average reader", wpm: 238 },
  { key: "fast", label: "Fast reader", wpm: 300 },
] as const;

export const ALOUD_WPM = 150;

/** Seconds to read `words` at `wpm`, rounded to the nearest second. */
export function readingSeconds(words: number, wpm: number): number {
  if (words <= 0 || wpm <= 0) return 0;
  return Math.round((words / wpm) * 60);
}

/** "4m 12s", "45s", "1h 05m". */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;
  if (hours) return `${hours}h ${String(minutes).padStart(2, "0")}m`;
  if (minutes) return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
  return `${seconds}s`;
}

/** The blog "X min read" label: average reader, rounded up to a whole minute. */
export function minReadLabel(words: number): string {
  if (words <= 0) return "";
  const minutes = Math.max(1, Math.ceil(words / 238));
  return `${minutes} min read`;
}

// ─── Readability ─────────────────────────────────────────────────────────────

/** Syllables in one English word, by the usual vowel-group heuristic (an
 *  estimate, as in every Flesch tool: "created" counts 2, not 3). */
export function countSyllables(word: string): number {
  let w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  // Silent endings: "makes", "walked", "make" (but "-ted"/"-ded" and "-le" are voiced).
  w = w.replace(/(?:[^laeiouy]es|[^laeiouydt]ed|[^laeiouy]e)$/, (m) => m[0]);
  w = w.replace(/^y/, "");
  const groups = w.match(/[aeiouy]+/g);
  return Math.max(1, groups?.length ?? 1);
}

const ABBREVIATIONS = /\b(?:mr|mrs|ms|dr|prof|sr|jr|st|vs|etc|e\.g|i\.e|inc|ltd|co|no|fig|approx)\.$/i;

/** Split prose into sentences: on . ! ? followed by space, and on line breaks
 *  between blocks (headings and list items count as their own sentence). */
export function splitSentences(text: string): string[] {
  const sentences: string[] = [];
  const blocks = text.replace(/\r\n/g, "\n").split(/\n+/);
  for (const block of blocks) {
    const line = block.replace(/^\s*(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+|>\s*)/, "").trim();
    if (!line) continue;
    let current = "";
    const parts = line.split(/(?<=[.!?…]["'”’)\]]?)\s+/);
    for (const part of parts) {
      current = current ? `${current} ${part}` : part;
      // Don't end a sentence on "Dr." or "e.g."
      if (ABBREVIATIONS.test(current)) continue;
      if (countWords(current)) sentences.push(current.trim());
      current = "";
    }
    if (current && countWords(current)) sentences.push(current.trim());
  }
  return sentences;
}

export type ReadabilityReport = {
  words: number;
  sentences: number;
  syllables: number;
  readingEase: number;
  gradeLevel: number;
  avgSentenceLength: number;
  avgSyllablesPerWord: number;
  longSentences: { text: string; words: number }[];
  hardWords: { word: string; syllables: number; count: number }[];
  band: { label: string; tone: "good" | "ok" | "hard" };
};

export const LONG_SENTENCE_WORDS = 25;
export const HARD_WORD_SYLLABLES = 4;

function easeBand(score: number): ReadabilityReport["band"] {
  if (score >= 90) return { label: "Very easy", tone: "good" };
  if (score >= 70) return { label: "Easy", tone: "good" };
  if (score >= 60) return { label: "Plain English", tone: "good" };
  if (score >= 50) return { label: "Fairly difficult", tone: "ok" };
  if (score >= 30) return { label: "Difficult", tone: "hard" };
  return { label: "Very difficult", tone: "hard" };
}

export function analyzeReadability(text: string): ReadabilityReport | null {
  const sentenceList = splitSentences(text);
  const allWords = text.match(WORD_RE) ?? [];
  const words = allWords.length;
  if (!words || !sentenceList.length) return null;

  let syllables = 0;
  const hard = new Map<string, { word: string; syllables: number; count: number }>();
  for (const word of allWords) {
    const n = /\d/.test(word) ? 1 : countSyllables(word);
    syllables += n;
    if (n >= HARD_WORD_SYLLABLES) {
      const key = word.toLowerCase();
      const entry = hard.get(key);
      if (entry) entry.count += 1;
      else hard.set(key, { word: key, syllables: n, count: 1 });
    }
  }

  const avgSentenceLength = words / sentenceList.length;
  const avgSyllablesPerWord = syllables / words;
  const readingEase = 206.835 - 1.015 * avgSentenceLength - 84.6 * avgSyllablesPerWord;
  const gradeLevel = 0.39 * avgSentenceLength + 11.8 * avgSyllablesPerWord - 15.59;

  const longSentences = sentenceList
    .map((s) => ({ text: s, words: countWords(s) }))
    .filter((s) => s.words > LONG_SENTENCE_WORDS)
    .sort((a, b) => b.words - a.words);

  const hardWords = [...hard.values()].sort(
    (a, b) => b.count - a.count || b.syllables - a.syllables || a.word.localeCompare(b.word),
  );

  const clampedEase = Math.min(100, Math.max(0, readingEase));
  return {
    words,
    sentences: sentenceList.length,
    syllables,
    readingEase: clampedEase,
    gradeLevel: Math.max(0, gradeLevel),
    avgSentenceLength,
    avgSyllablesPerWord,
    longSentences,
    hardWords,
    band: easeBand(clampedEase),
  };
}

// ─── Hooks ───────────────────────────────────────────────────────────────────

export type HookPlatform = "short" | "long" | "blog";

export const HOOK_PLATFORMS: { key: HookPlatform; label: string; helper: string }[] = [
  { key: "short", label: "Shorts / TikTok / Reels", helper: "Under 3 seconds, works as on-screen text" },
  { key: "long", label: "Long-form YouTube", helper: "A cold open that sets up the video" },
  { key: "blog", label: "Blog intro", helper: "A written opening for a post or newsletter" },
];

type Line = (topic: string, audience: string) => string;

type Formula = {
  key: string;
  label: string;
  /** Two phrasings so "More hooks" gives a fresh set. */
  lines: [Line, Line];
  /** Second sentence added for long-form video. */
  long: Line;
  /** Second sentence added for a written intro. */
  blog: Line;
};

const who = (audience: string, fallback = "people") => audience || fallback;

const FORMULAS: Formula[] = [
  {
    key: "curiosity",
    label: "Curiosity",
    lines: [
      (t, a) => `Nobody tells ${who(a)} this about ${t}.`,
      (t) => `There's one part of ${t} almost nobody talks about.`,
    ],
    long: () => "Once you see it, you can't unsee it, and it changes how you approach everything else.",
    blog: () => "It took me far too long to notice it, so here it is up front.",
  },
  {
    key: "contrarian",
    label: "Contrarian",
    lines: [
      (t) => `Most advice about ${t} is backwards.`,
      (t, a) => `Stop following the usual advice on ${t}${a ? `, ${a}` : ""}.`,
    ],
    long: () => "Here's what actually works, and why the popular version keeps failing.",
    blog: () => "The popular version sounds right, but it quietly works against you. Here's the alternative.",
  },
  {
    key: "mistake",
    label: "Mistake",
    lines: [
      (t, a) => (a ? `${cap(a)}, you're probably getting ${t} wrong.` : `You're probably getting ${t} wrong.`),
      (t, a) => `The mistake with ${t} that costs ${who(a, "most people")} the most.`,
    ],
    long: () => "It's an easy one to make, and an easy one to fix once you know what to look for.",
    blog: () => "It's common, it's costly, and the fix takes less time than you'd think.",
  },
  {
    key: "number",
    label: "Number",
    lines: [
      (t) => `3 lessons about ${t} I wish I'd learned sooner.`,
      (t, a) => `5 tips for ${t} ${who(a, "you")} can use today.`,
    ],
    long: () => "The last one is the one most people skip, so stay for it.",
    blog: () => "Each one is short, practical and something you can try this week.",
  },
  {
    key: "result",
    label: "Result",
    lines: [
      (t) => `One small change to ${t} made all the difference.`,
      (t, a) => (a ? `How ${a} get real results from ${t}.` : `How to get real results from ${t}.`),
    ],
    long: () => "I'll show you exactly what changed, step by step, so you can copy it.",
    blog: () => "Below is exactly what changed and how to apply it yourself.",
  },
  {
    key: "question",
    label: "Question",
    lines: [
      (t, a) => `Why does ${t} feel so hard for ${who(a, "so many people")}?`,
      (t) => `What if ${t} took half the effort?`,
    ],
    long: () => "The answer is simpler than you think, and it starts with one shift.",
    blog: () => "The answer is simpler than it looks. Let's work through it.",
  },
  {
    key: "story",
    label: "Story",
    lines: [
      (t) => `I got ${t} completely wrong for years.`,
      (t) => `The day ${t} finally clicked for me.`,
    ],
    long: () => "Here's what I was doing, what I changed, and what happened next.",
    blog: () => "This is the story of what went wrong, and what I'd do differently.",
  },
  {
    key: "warning",
    label: "Warning",
    lines: [
      (t, _a) => `Don't start ${t} until you {see} this.`,
      (t, a) => `${a ? `${cap(a)}: before` : "Before"} you try ${t}, {see} this.`,
    ],
    long: () => "It'll save you weeks of trial and error.",
    blog: () => "A few minutes here can save you weeks of trial and error.",
  },
  {
    key: "myth",
    label: "Myth",
    lines: [
      (t) => `The biggest myth about ${t}, debunked.`,
      (t) => `You don't need more time for ${t}. You need a better approach.`,
    ],
    long: () => "Let's look at where the myth comes from, and what the evidence actually says.",
    blog: () => "Let's look at where it comes from and what to believe instead.",
  },
  {
    key: "transformation",
    label: "Before and after",
    lines: [
      (t) => `How I went from stuck to confident with ${t}.`,
      (t, a) => `What ${t} looks like${a ? ` for ${a}` : ""} before and after one simple fix.`,
    ],
    long: () => "I'll walk you through the before, the after, and everything in between.",
    blog: () => "Here's the before, the after, and the steps in between.",
  },
  {
    key: "secret",
    label: "Insider",
    lines: [
      (t, a) => `The shortcut for ${t} that ${who(a, "most people")} overlook.`,
      (t, a) => `What ${a ? `the best ${a}` : "experts"} know about ${t} that others don't.`,
    ],
    long: () => "It's not a hack, it's a habit, and anyone can build it.",
    blog: () => "It isn't a hack. It's a habit, and it's easy to start.",
  },
  {
    key: "challenge",
    label: "Challenge",
    lines: [
      (t) => `Try this one trick with ${t} for a week.`,
      (t) => `Give me 60 seconds and I'll change how you think about ${t}.`,
    ],
    long: () => "If it doesn't work for you, you've lost nothing. If it does, it changes everything.",
    blog: () => "If it doesn't help, you've lost nothing. If it does, it's a lasting win.",
  },
];

export const HOOK_FORMULA_COUNT = FORMULAS.length;

function cap(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/** Trim and drop trailing punctuation so the topic slots into a sentence. */
function clean(input: string): string {
  return input.trim().replace(/\s+/g, " ").replace(/[.!?,;:]+$/, "");
}

export type Hook = { formula: string; text: string };

export function generateHooks(
  topicInput: string,
  audienceInput: string,
  platform: HookPlatform,
  round = 0,
): Hook[] {
  const topic = clean(topicInput);
  const audience = clean(audienceInput);
  if (!topic) return [];
  const see = platform === "blog" ? "read" : "watch";
  return FORMULAS.map((f, i) => {
    const line = f.lines[(i + round) % 2](topic, audience).replace("{see}", see);
    const first = cap(line);
    const text =
      platform === "short"
        ? first
        : `${first} ${platform === "long" ? f.long(topic, audience) : f.blog(topic, audience)}`;
    return { formula: f.label, text };
  });
}
