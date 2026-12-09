// Level review: a tool for editing the newest official levels in the builder
// before they ship. Only in review builds (VITE_LEVEL_REVIEW=1, used for the
// Mac app); the App Store build never includes it.
//
// Each level under review is a My puzzles entry with id `review-<official id>`,
// seeded from the bundled level plus spare candidate slabs (set aside). Every
// change is written to <app data>/level-review.json (see src-tauri/src/lib.rs)
// in the format scripts/apply-level-review.ts reads.
import { invoke } from '@tauri-apps/api/core';
import spares from '../data/levelReviewSpares.json';
import { OFFICIAL_PUZZLES, Puzzle, SerializedSlab, getOfficialPuzzleNumber } from './puzzles';
import { MyPuzzle, getMyPuzzle, onMyPuzzleSaved, removeMyPuzzle, saveMyPuzzle } from './myPuzzles';

const SPARES = spares as Record<string, SerializedSlab[]>;

export const reviewId = (officialId: string) => `review-${officialId}`;

/** The levels under review, in play order. */
export const REVIEW_LEVELS: Puzzle[] = OFFICIAL_PUZZLES.filter(p => p.id in SPARES);

export const reviewEntry = (p: Puzzle): MyPuzzle | undefined => getMyPuzzle(reviewId(p.id));

function seedEntry(p: Puzzle): MyPuzzle {
  const now = new Date().toISOString();
  return {
    id: reviewId(p.id),
    name: p.name,
    difficulty: p.difficulty ?? 1,
    shownCount: p.shown_examples.length,
    hiddenCount: p.hidden_examples.length,
    created_at: now,
    draft: {
      name: p.name,
      description: p.rule_description ?? '',
      code: p.evaluate_fn,
      difficulty: p.difficulty ?? 1,
      slabs: [
        ...p.shown_examples.map(slab => ({ slab, role: 'example' as const })),
        ...p.hidden_examples.map(slab => ({ slab, role: 'guess' as const })),
        ...SPARES[p.id].map(slab => ({ slab, role: 'none' as const })),
      ],
    },
  };
}

/** The builder id for a level, seeding it from the bundled level the first time. */
export function openForReview(p: Puzzle): string {
  if (!reviewEntry(p)) saveMyPuzzle(seedEntry(p));
  return reviewId(p.id);
}

/** Throws away edits to a level; it reopens as the bundled version. */
export function resetReview(p: Puzzle): void {
  removeMyPuzzle(reviewId(p.id));
  void saveReviewFile();
}

const sameSlabs = (a: SerializedSlab[], b: SerializedSlab[]) => JSON.stringify(a) === JSON.stringify(b);
const normalize = (s: SerializedSlab): SerializedSlab => ({ grid: s.grid, colors: s.colors.map(c => c || []) });

export function buildReviewExport() {
  const levels = REVIEW_LEVELS.map(p => {
    const draft = reviewEntry(p)?.draft;
    const bySlabRole = (role: string) => draft ? draft.slabs.filter(s => s.role === role).map(s => normalize(s.slab)) : [];
    const level = draft ? {
      name: draft.name,
      rule_description: draft.description,
      evaluate_fn: draft.code,
      difficulty: draft.difficulty,
      shown_examples: bySlabRole('example'),
      hidden_examples: bySlabRole('guess'),
      spares: bySlabRole('none'),
    } : {
      name: p.name,
      rule_description: p.rule_description ?? '',
      evaluate_fn: p.evaluate_fn,
      difficulty: p.difficulty ?? 1,
      shown_examples: p.shown_examples.map(normalize),
      hidden_examples: p.hidden_examples.map(normalize),
      spares: SPARES[p.id].map(normalize),
    };
    const edited = !!draft && (
      level.name !== p.name || level.rule_description !== (p.rule_description ?? '') ||
      level.evaluate_fn !== p.evaluate_fn || level.difficulty !== p.difficulty ||
      !sameSlabs(level.shown_examples, p.shown_examples.map(normalize)) ||
      !sameSlabs(level.hidden_examples, p.hidden_examples.map(normalize)) ||
      !sameSlabs(level.spares, SPARES[p.id].map(normalize))
    );
    return { id: p.id, number: getOfficialPuzzleNumber(p.id), bundled_name: p.name, edited, ...level };
  });
  return { format: 'slab-level-review-v1', exported_at: new Date().toISOString(), levels };
}

export const isTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

/** Writes the export file. Returns its path, or null outside the app. */
export async function saveReviewFile(): Promise<string | null> {
  if (!isTauri()) return null;
  return invoke<string>('save_level_review', { contents: JSON.stringify(buildReviewExport(), null, 2) });
}

// Keep the file current as the builder autosaves.
let pending: ReturnType<typeof setTimeout> | undefined;
onMyPuzzleSaved(p => {
  if (!p.id.startsWith('review-')) return;
  clearTimeout(pending);
  pending = setTimeout(() => { void saveReviewFile(); }, 300);
});
