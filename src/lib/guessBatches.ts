// How a puzzle's hidden slabs are split across its guesses.
//
// A puzzle has 3 guesses. Its hidden slabs (at most the first 15 count) are
// split into even thirds, in order: 15 slabs → 5/5/5, 10 → 3/3/4, 3 → 1/1/1.
// Every official puzzle has exactly 15, so each guess shows 5.

export const GUESSES_PER_PUZZLE = 3;
export const FULL_GUESS_POOL = 15;
export const MIN_GUESS_POOL = GUESSES_PER_PUZZLE;

const usable = (hiddenCount: number) => Math.min(Math.max(0, hiddenCount), FULL_GUESS_POOL);

/** How many slabs guess number `attemptIndex` (0, 1 or 2) shows. */
export function guessBatchSize(hiddenCount: number, attemptIndex: number): number {
  const n = usable(hiddenCount);
  const a = Math.min(Math.max(0, attemptIndex), GUESSES_PER_PUZZLE - 1);
  return Math.floor(((a + 1) * n) / GUESSES_PER_PUZZLE) - Math.floor((a * n) / GUESSES_PER_PUZZLE);
}

/** The batch size of every guess, e.g. [3, 3, 4] for 10 hidden slabs. */
export function guessBatchSizes(hiddenCount: number): number[] {
  return Array.from({ length: GUESSES_PER_PUZZLE }, (_, a) => guessBatchSize(hiddenCount, a));
}

/** The best possible score after `attempts` guesses (sum of their batch sizes). */
export function maxGuessScore(hiddenCount: number, attempts: number): number {
  let total = 0;
  for (let a = 0; a < Math.min(attempts, GUESSES_PER_PUZZLE); a++) total += guessBatchSize(hiddenCount, a);
  return total;
}
