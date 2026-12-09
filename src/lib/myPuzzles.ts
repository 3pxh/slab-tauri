// Puzzles this device has made: drafts saved from the builder, and the share
// links made from them. A published puzzle *is* its link, so removing an entry
// here does not (and cannot) unshare a link someone already has.
import type { SerializedSlab } from './puzzles';

const STORAGE_KEY = 'slab.myPuzzles.v1';

export type SlabRole = 'none' | 'example' | 'guess';

/** Everything the builder needs to reopen a puzzle, including unused slabs. */
export interface SavedDraft {
  name: string;
  description: string;
  code: string;
  difficulty: number;
  colors?: string[];
  slabs: { slab: SerializedSlab; role: SlabRole }[];
}

export interface MyPuzzle {
  id: string;
  name: string;
  difficulty: number;
  /** The share link, once one has been made. Drafts have none. */
  url?: string;
  shownCount: number;
  hiddenCount: number;
  created_at: string;
  updated_at?: string;
  /** Builder state. Entries saved before drafts existed only have a url. */
  draft?: SavedDraft;
  /** Identifies the content the link was made from (see the builder). */
  linkedKey?: string;
  /** Saved changes that the link doesn't include yet. */
  linkStale?: boolean;
}

export type MyPuzzleStatus = 'draft' | 'linked' | 'stale';

export function puzzleStatus(p: MyPuzzle): MyPuzzleStatus {
  if (!p.url) return 'draft';
  return p.linkStale ? 'stale' : 'linked';
}

export function getMyPuzzles(): MyPuzzle[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getMyPuzzle(id: string): MyPuzzle | undefined {
  return getMyPuzzles().find(p => p.id === id);
}

const savedListeners = new Set<(puzzle: MyPuzzle) => void>();

/** Calls `fn` after every save (used by level review to keep its file current). */
export function onMyPuzzleSaved(fn: (puzzle: MyPuzzle) => void): void {
  savedListeners.add(fn);
}

/** Adds or replaces an entry and moves it to the top of the list. */
export function saveMyPuzzle(puzzle: MyPuzzle): void {
  const rest = getMyPuzzles().filter(p => p.id !== puzzle.id);
  localStorage.setItem(STORAGE_KEY, JSON.stringify([puzzle, ...rest]));
  savedListeners.forEach(fn => fn(puzzle));
}

/** Official levels being edited in level review, not the player's own puzzles. */
export const isReviewId = (id: string) => id.startsWith('review-');

export function removeMyPuzzle(id: string): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(getMyPuzzles().filter(p => p.id !== id)));
}

export function clearMyPuzzles(): void {
  localStorage.removeItem(STORAGE_KEY);
}

// The puzzle last edited in the builder, so "Make a puzzle" can offer to continue it.
const LAST_EDITED_KEY = 'slab.myPuzzles.lastEdited';

export function setLastEditedPuzzle(id: string): void {
  localStorage.setItem(LAST_EDITED_KEY, id);
}

/** The puzzle last edited, if it still has work not in a link (a draft, or changed since linking). */
export function getUnfinishedPuzzle(): MyPuzzle | undefined {
  const id = localStorage.getItem(LAST_EDITED_KEY);
  const p = id ? getMyPuzzle(id) : undefined;
  return p && !isReviewId(p.id) && puzzleStatus(p) !== 'linked' ? p : undefined;
}

export function newMyPuzzleId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
