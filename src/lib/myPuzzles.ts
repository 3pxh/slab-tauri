// Puzzles this device has created. A puzzle *is* its link, so this is just a
// local list of links for the creator's convenience; removing an entry here
// does not (and cannot) unshare a link someone already has.

const STORAGE_KEY = 'slab.myPuzzles.v1';

export interface MyPuzzle {
  id: string;
  name: string;
  difficulty: number;
  url: string;
  shownCount: number;
  hiddenCount: number;
  created_at: string;
}

export function getMyPuzzles(): MyPuzzle[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function addMyPuzzle(puzzle: MyPuzzle): void {
  const rest = getMyPuzzles().filter(p => p.id !== puzzle.id);
  localStorage.setItem(STORAGE_KEY, JSON.stringify([puzzle, ...rest]));
}

export function removeMyPuzzle(id: string): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(getMyPuzzles().filter(p => p.id !== id)));
}

export function clearMyPuzzles(): void {
  localStorage.removeItem(STORAGE_KEY);
}
