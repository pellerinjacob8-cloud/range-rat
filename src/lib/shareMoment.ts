import { passed, type SavedBlockScore, type SavedBlockScores } from "@/lib/blockScores";
import type { PracticeBlock } from "@/lib/practicePlan";

// When the Share card on the end screen steps forward: a new best on this
// saved session, every scored block passed, or the first session ever.
export type ShareMoment = "best" | "pass" | "first";

// Blocks passed, then total hits. The same order as Best on the session cards.
function rank(blocks: SavedBlockScore[]): number {
  return blocks.filter(passed).length * 1000 + blocks.reduce((n, b) => n + b.hits, 0);
}

export function shareMoment({ blocks, scores, history, first }: {
  blocks: PracticeBlock[];
  scores: SavedBlockScore[];
  history: { scores: SavedBlockScores }[]; // scored sessions, this one included
  first: boolean;
}): ShareMoment | null {
  if (scores.length > 0) {
    // This session's own entry holds the very same list of scores.
    const source = history.find((h) => h.scores.blocks === scores)?.scores.source;
    const earlier = source ? history.filter((h) => h.scores.source === source && h.scores.blocks !== scores) : [];
    if (earlier.length > 0 && earlier.every((h) => rank(scores) > rank(h.scores.blocks))) return "best";
    if (scores.every(passed) && scores.length === blocks.filter((b) => b.score).length) return "pass";
  }
  return first ? "first" : null;
}
