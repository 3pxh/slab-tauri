// Puzzle data. Everything here is on-device: the official puzzles are bundled
// with the app, and community puzzles travel inside share links (see
// puzzleLink.ts).
import { SlabData } from '../components/Slab';
import officialPuzzlesJson from '../data/officialPuzzles.json';

export interface Puzzle {
  id: string
  name: string
  content_type: string
  evaluate_fn: string
  shown_examples: any[]
  hidden_examples: any[]
  publish_date: string
  created_at?: string
  updated_at?: string
  rule_description?: string
  difficulty?: number
  colors?: string[]
}

export interface PuzzleDate {
  id: string
  publish_date: string
  difficulty: number
  shown_examples: any[]
  name: string
}

export interface GetPuzzleResponse {
  success: boolean
  puzzle: Puzzle
  timestamp: string
  message: string
}

export interface GetAllDatesResponse {
  success: boolean
  dates: string[]
  count: number
  message: string
}

export interface GetAllDatesWithDifficultyResponse {
  success: boolean
  puzzles: PuzzleDate[]
  count: number
  message: string
}

// Oldest first. Used to resolve old /puzzle/<date> links.
const PUZZLES_BY_DATE: readonly Puzzle[] = (officialPuzzlesJson as Puzzle[])
  .slice()
  .sort((a, b) => a.publish_date.localeCompare(b.publish_date));

// Play order: easiest first, then oldest first within a difficulty.
// Puzzle numbers (#1, #2, ...) follow this order.
export const OFFICIAL_PUZZLES: readonly Puzzle[] = PUZZLES_BY_DATE
  .slice()
  .sort((a, b) => (a.difficulty ?? 1) - (b.difficulty ?? 1));

export const DIFFICULTY_LABELS: Record<number, string> = {
  1: 'Warm-up',
  2: 'Easy',
  3: 'Medium',
  4: 'Hard',
  5: 'Expert',
};

const OFFICIAL_IDS = new Set(OFFICIAL_PUZZLES.map(p => p.id));

export function isOfficialPuzzleId(id: string): boolean {
  return OFFICIAL_IDS.has(id);
}

// Official puzzles are numbered from #1 in play order (see OFFICIAL_PUZZLES).
export function getOfficialPuzzleNumber(id: string): number | null {
  const index = OFFICIAL_PUZZLES.findIndex(p => p.id === id);
  return index < 0 ? null : index + 1;
}

export function getOfficialPuzzleByNumber(n: number): Puzzle | undefined {
  return Number.isInteger(n) ? OFFICIAL_PUZZLES[n - 1] : undefined;
}

// The official puzzle published most recently at or before `timestamp`.
// Kept so that old /puzzle/<date> links still open the same puzzle.
export async function getPuzzle(timestamp: string): Promise<GetPuzzleResponse> {
  const t = new Date(timestamp).getTime();
  let found: Puzzle | undefined;
  for (const p of PUZZLES_BY_DATE) {
    if (new Date(p.publish_date).getTime() <= t) found = p;
  }
  if (!found) {
    throw new Error(`No puzzle found published before the given timestamp: ${timestamp}`);
  }
  return {
    success: true,
    puzzle: found,
    timestamp,
    message: `Found puzzle published on ${found.publish_date}`,
  };
}

export async function getPuzzleByUuid(uuid: string): Promise<{ success: boolean; puzzle: Puzzle; message: string }> {
  const puzzle = OFFICIAL_PUZZLES.find(p => p.id === uuid);
  if (!puzzle) {
    throw new Error('This puzzle is not available');
  }
  return { success: true, puzzle, message: `Found puzzle: ${puzzle.name}` };
}

export async function getAllDates(): Promise<GetAllDatesResponse> {
  const dates = PUZZLES_BY_DATE.map(p => p.publish_date);
  return { success: true, dates, count: dates.length, message: `Found ${dates.length} puzzle dates` };
}

// Most recent first, as the archive expects.
export async function getAllDatesWithDifficulty(): Promise<GetAllDatesWithDifficultyResponse> {
  const puzzles = PUZZLES_BY_DATE.slice().reverse().map(p => ({
    id: p.id,
    publish_date: p.publish_date,
    difficulty: p.difficulty || 1,
    shown_examples: p.shown_examples || [],
    name: p.name || 'Untitled Puzzle',
  }));
  return { success: true, puzzles, count: puzzles.length, message: `Found ${puzzles.length} puzzles` };
}

// Serialized slab format (compact form used for storage and links)
export interface SerializedSlab {
  grid: string;
  colors: string[][];
}

// Custom data structure for puzzle progress (as stored)
export interface PuzzleProgressCustomData {
  hasWon?: boolean;
  // When every guess was used without a win (ISO time).
  failedAt?: string;
  savedSlabs?: SerializedSlab[];
  archivedSlabs?: SerializedSlab[];
  remainingGuesses?: number;
  // Optional fields for individual guessing mode
  isInIndividualGuessMode?: boolean;
  currentGuessIndex?: number;
  guessCorrectCount?: number;
  guessIncorrectCount?: number;
  slabsToGuess?: SerializedSlab[];
  lastGuessResult?: boolean | null;
}

// Custom data structure for puzzle progress (as returned to game state after deserialization)
export interface PuzzleProgressCustomDataDeserialized {
  hasWon?: boolean;
  // When every guess was used without a win (ISO time).
  failedAt?: string;
  savedSlabs?: SlabData[];
  archivedSlabs?: SlabData[];
  remainingGuesses?: number;
  // Optional fields for individual guessing mode
  isInIndividualGuessMode?: boolean;
  currentGuessIndex?: number;
  guessCorrectCount?: number;
  guessIncorrectCount?: number;
  slabsToGuess?: SlabData[];
  lastGuessResult?: boolean | null;
}

export interface PuzzleProgressBase {
  id?: string
  puzzle_id: string
  user_id?: string
  trophies: number
  attempts: number
  best_score?: number
  total_correct?: number | null
  completed_at?: string
  last_played_at: string
  created_at?: string
  updated_at?: string
}

export interface PuzzleProgress extends PuzzleProgressBase {
  custom_data?: PuzzleProgressCustomData
}

export interface PuzzleProgressDeserialized extends PuzzleProgressBase {
  custom_data?: PuzzleProgressCustomDataDeserialized
}
