import { OFFICIAL_PUZZLES, PuzzleProgress, PuzzleProgressDeserialized, SerializedSlab, isOfficialPuzzleId } from './puzzles'
import { SlabData } from '../components/Slab'
import { serializeSlab, deserializeSlab } from '../components/Slab'

// All progress lives on this device, in localStorage, keyed by puzzle id.
const STORAGE_KEY = 'slab.progress.v1'

type ProgressStore = Record<string, PuzzleProgress>

// A puzzle is failed when every guess is used without a win. Failed puzzles
// reset to fresh this long after the failure, so they can be tried again.
export const FAILED_RESET_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000

/** When the puzzle was failed, or null if it isn't failed. */
type FailureFields = Pick<PuzzleProgress, 'trophies' | 'last_played_at' | 'updated_at'> & {
  custom_data?: { hasWon?: boolean; remainingGuesses?: number; failedAt?: string }
}

export function failedAt(p: FailureFields | null | undefined): Date | null {
  if (!p || (p.trophies ?? 0) >= 1) return null
  const data = p.custom_data
  if (!data || data.hasWon || data.remainingGuesses !== 0) return null
  // Progress saved before failedAt existed falls back to when it was last played.
  const when = new Date(data.failedAt || p.last_played_at || p.updated_at || 0)
  return isNaN(when.getTime()) ? new Date(0) : when
}

/** Whole days (at least 1) until a failed puzzle resets; null if not failed. */
export function daysUntilReset(p: FailureFields | null | undefined, now = Date.now()): number | null {
  const when = failedAt(p)
  if (!when) return null
  return Math.max(1, Math.ceil((when.getTime() + FAILED_RESET_DAYS * DAY_MS - now) / DAY_MS))
}

function isExpiredFailure(p: PuzzleProgress, now: number): boolean {
  const when = failedAt(p)
  return !!when && now - when.getTime() >= FAILED_RESET_DAYS * DAY_MS
}

function readStore(): ProgressStore {
  let store: ProgressStore
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    store = parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
  // Drop failures old enough to reset, so the puzzle starts over.
  const now = Date.now()
  const expired = Object.keys(store).filter(id => isExpiredFailure(store[id], now))
  if (expired.length > 0) {
    for (const id of expired) delete store[id]
    writeStore(store)
  }
  return store
}

function writeStore(store: ProgressStore): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
}

export function clearAllProgress(): void {
  localStorage.removeItem(STORAGE_KEY)
}

/**
 * The number of the next official puzzle to play after puzzle #`after`: the
 * first one after it (wrapping around to #1) that is neither solved nor
 * failed. With no `after`, searches from #1. Null when there is none.
 */
export function nextPlayablePuzzleNumber(after = 0): number | null {
  const store = readStore()
  const n = OFFICIAL_PUZZLES.length
  for (let step = 1; step <= n; step++) {
    const index = (after + step - 1) % n
    if (index + 1 === after) continue
    const progress = store[OFFICIAL_PUZZLES[index].id]
    if ((progress?.trophies ?? 0) < 1 && failedAt(progress) === null) return index + 1
  }
  return null
}

export class PuzzleProgressService {
  private static instance: PuzzleProgressService

  private constructor() {}

  static getInstance(): PuzzleProgressService {
    if (!PuzzleProgressService.instance) {
      PuzzleProgressService.instance = new PuzzleProgressService()
    }
    return PuzzleProgressService.instance
  }

  // Helper function to deserialize slabs in progress data
  private deserializeSlabsInProgress(progress: PuzzleProgress): PuzzleProgressDeserialized {
    if (!progress || !progress.custom_data) return progress as PuzzleProgressDeserialized;
    
    const deserialized: PuzzleProgressDeserialized = {
      ...progress,
      custom_data: {
        ...progress.custom_data,
        savedSlabs: undefined,
        archivedSlabs: undefined,
        slabsToGuess: undefined
      }
    };
    
    // Deserialize savedSlabs if they exist (convert from SerializedSlab[] to SlabData[])
    if (progress.custom_data.savedSlabs && Array.isArray(progress.custom_data.savedSlabs)) {
      // Check if slabs are already deserialized (have cells property) or need deserialization
      if (progress.custom_data.savedSlabs[0] && typeof progress.custom_data.savedSlabs[0] === 'object' && 'grid' in progress.custom_data.savedSlabs[0]) {
        const deserializedSlabs: SlabData[] = progress.custom_data.savedSlabs.map(deserializeSlab);
        if (deserialized.custom_data) {
          deserialized.custom_data.savedSlabs = deserializedSlabs;
        }
      } else {
        // Already deserialized, just copy over
        if (deserialized.custom_data) {
          deserialized.custom_data.savedSlabs = progress.custom_data.savedSlabs as unknown as SlabData[];
        }
      }
    }
    
    // Deserialize archivedSlabs if they exist (convert from SerializedSlab[] to SlabData[])
    if (progress.custom_data.archivedSlabs && Array.isArray(progress.custom_data.archivedSlabs)) {
      // Check if slabs are already deserialized (have cells property) or need deserialization
      if (progress.custom_data.archivedSlabs[0] && typeof progress.custom_data.archivedSlabs[0] === 'object' && 'grid' in progress.custom_data.archivedSlabs[0]) {
        const deserializedSlabs: SlabData[] = progress.custom_data.archivedSlabs.map(deserializeSlab);
        if (deserialized.custom_data) {
          deserialized.custom_data.archivedSlabs = deserializedSlabs;
        }
      } else {
        // Already deserialized, just copy over
        if (deserialized.custom_data) {
          deserialized.custom_data.archivedSlabs = progress.custom_data.archivedSlabs as unknown as SlabData[];
        }
      }
    }
    
    // Deserialize slabsToGuess if they exist
    if (progress.custom_data.slabsToGuess && Array.isArray(progress.custom_data.slabsToGuess)) {
      // Check if slabs are already deserialized (have cells property) or need deserialization
      if (progress.custom_data.slabsToGuess[0] && typeof progress.custom_data.slabsToGuess[0] === 'object' && 'grid' in progress.custom_data.slabsToGuess[0]) {
        const deserializedSlabs: SlabData[] = progress.custom_data.slabsToGuess.map(deserializeSlab);
        if (deserialized.custom_data) {
          deserialized.custom_data.slabsToGuess = deserializedSlabs;
        }
      } else {
        // Already deserialized, just copy over
        if (deserialized.custom_data) {
          deserialized.custom_data.slabsToGuess = progress.custom_data.slabsToGuess as unknown as SlabData[];
        }
      }
    }
    
    return deserialized;
  }

  async getProgress(puzzleId: string): Promise<PuzzleProgressDeserialized | null> {
    const data = readStore()[puzzleId]
    return data ? this.deserializeSlabsInProgress(data) : null
  }

  // Helper function to serialize slabs in progress data
  private serializeSlabsInProgress(progress: Omit<PuzzleProgressDeserialized, 'id' | 'user_id' | 'created_at' | 'updated_at'>): Omit<PuzzleProgress, 'id' | 'user_id' | 'created_at' | 'updated_at'> {
    const serialized: Omit<PuzzleProgress, 'id' | 'user_id' | 'created_at' | 'updated_at'> = {
      ...progress,
      custom_data: {
        ...progress.custom_data,
        savedSlabs: undefined,
        archivedSlabs: undefined,
        slabsToGuess: undefined
      }
    };
    
    // Serialize savedSlabs if they exist (convert from SlabData[] to SerializedSlab[])
    if (progress.custom_data?.savedSlabs && Array.isArray(progress.custom_data.savedSlabs)) {
      const serializedSlabs: SerializedSlab[] = progress.custom_data.savedSlabs.map(serializeSlab);
      if (serialized.custom_data) {
        serialized.custom_data.savedSlabs = serializedSlabs;
      }
    }
    
    // Serialize archivedSlabs if they exist (convert from SlabData[] to SerializedSlab[])
    if (progress.custom_data?.archivedSlabs && Array.isArray(progress.custom_data.archivedSlabs)) {
      const serializedSlabs: SerializedSlab[] = progress.custom_data.archivedSlabs.map(serializeSlab);
      if (serialized.custom_data) {
        serialized.custom_data.archivedSlabs = serializedSlabs;
      }
    }
    
    // Serialize slabsToGuess if they exist
    if (progress.custom_data?.slabsToGuess && Array.isArray(progress.custom_data.slabsToGuess)) {
      const serializedSlabs: SerializedSlab[] = progress.custom_data.slabsToGuess.map(serializeSlab);
      if (serialized.custom_data) {
        serialized.custom_data.slabsToGuess = serializedSlabs;
      }
    }
    
    return serialized;
  }

  async saveProgress(progress: Omit<PuzzleProgressDeserialized, 'id' | 'user_id' | 'created_at' | 'updated_at'>): Promise<PuzzleProgressDeserialized> {
    const now = new Date().toISOString()
    const store = readStore()
    const existing = store[progress.puzzle_id]
    const data: PuzzleProgress = {
      ...this.serializeSlabsInProgress(progress),
      last_played_at: now,
      created_at: existing?.created_at ?? now,
      updated_at: now,
    }
    // Stamp the moment the puzzle becomes failed; the reset counts from it.
    // (Every save carries the existing custom_data forward, so the stamp sticks.)
    if (data.custom_data && !data.custom_data.failedAt && failedAt(data)) {
      data.custom_data.failedAt = now
    }
    store[progress.puzzle_id] = data
    writeStore(store)
    return this.deserializeSlabsInProgress(data)
  }

  async getAllProgress(): Promise<PuzzleProgress[]> {
    return this.getAllProgressNow()
  }

  // Synchronous read, for screens that should render complete on first paint.
  getAllProgressNow(): PuzzleProgress[] {
    return Object.values(readStore())
      .sort((a, b) => (b.last_played_at || '').localeCompare(a.last_played_at || ''))
  }

  async deleteProgress(puzzleId: string): Promise<void> {
    const store = readStore()
    delete store[puzzleId]
    writeStore(store)
  }

  // Number of official puzzles solved (at least one trophy).
  async getSolvedPuzzlesCount(): Promise<number> {
    return Object.values(readStore())
      .filter(p => isOfficialPuzzleId(p.puzzle_id) && p.trophies >= 1)
      .length
  }

  // Helper methods for common operations
  async incrementAttempts(puzzleId: string): Promise<PuzzleProgressDeserialized> {
    const existing = await this.getProgress(puzzleId)
    
    const progress = {
      puzzle_id: puzzleId,
      trophies: existing?.trophies || 0,
      attempts: (existing?.attempts || 0) + 1,
      best_score: existing?.best_score,
      total_correct: existing?.total_correct ?? null,
      completed_at: existing?.completed_at,
      last_played_at: new Date().toISOString(),
      custom_data: existing?.custom_data || {}
    }

    return await this.saveProgress(progress)
  }

  async addTrophy(puzzleId: string): Promise<PuzzleProgressDeserialized> {
    const existing = await this.getProgress(puzzleId)
    
    const progress = {
      puzzle_id: puzzleId,
      trophies: (existing?.trophies || 0) + 1,
      attempts: existing?.attempts || 0,
      best_score: existing?.best_score,
      total_correct: existing?.total_correct ?? null,
      completed_at: existing?.completed_at,
      last_played_at: new Date().toISOString(),
      custom_data: existing?.custom_data || {}
    }

    return await this.saveProgress(progress)
  }

  async markCompleted(puzzleId: string, score?: number): Promise<PuzzleProgressDeserialized> {
    const existing = await this.getProgress(puzzleId)
    
    const progress = {
      puzzle_id: puzzleId,
      trophies: existing?.trophies || 0,
      attempts: existing?.attempts || 0,
      best_score: score && (!existing?.best_score || score > existing.best_score) ? score : existing?.best_score,
      total_correct: existing?.total_correct ?? null,
      completed_at: new Date().toISOString(),
      last_played_at: new Date().toISOString(),
      custom_data: existing?.custom_data || {}
    }

    return await this.saveProgress(progress)
  }

  async updateCustomData(puzzleId: string, customData: Record<string, any>): Promise<PuzzleProgressDeserialized> {
    const existing = await this.getProgress(puzzleId)
    
    // Preserve hasWon if it's already true (once won, always won)
    const existingHasWon = existing?.custom_data?.hasWon || false;
    const newHasWon = customData.hasWon;
    // If hasWon is already true, preserve it even if new data says false
    const finalHasWon = existingHasWon ? true : (newHasWon || false);
    
    const progress = {
      puzzle_id: puzzleId,
      trophies: existing?.trophies || 0,
      attempts: existing?.attempts || 0,
      best_score: existing?.best_score,
      total_correct: existing?.total_correct ?? null,
      completed_at: existing?.completed_at,
      last_played_at: new Date().toISOString(),
      custom_data: { ...(existing?.custom_data || {}), ...customData, hasWon: finalHasWon }
    }

    return await this.saveProgress(progress)
  }

  async addToTotalCorrect(puzzleId: string, correctCount: number): Promise<PuzzleProgressDeserialized> {
    const existing = await this.getProgress(puzzleId)
    
    const progress = {
      puzzle_id: puzzleId,
      trophies: existing?.trophies || 0,
      attempts: existing?.attempts || 0,
      best_score: existing?.best_score,
      total_correct: (existing?.total_correct ?? 0) + correctCount,
      completed_at: existing?.completed_at,
      last_played_at: new Date().toISOString(),
      custom_data: existing?.custom_data || {}
    }

    return await this.saveProgress(progress)
  }
}

// Export singleton instance
export const puzzleProgressService = PuzzleProgressService.getInstance()
