// Community puzzles, shared without a server.
//
// A puzzle is packed into the share link itself:
//
//   https://slab17.com/p#v1.<base64url(deflate-raw(JSON))>
//
// The data sits in the URL fragment, which browsers never send to a server.
// So "posting" a puzzle is just making a link: anyone can make one, no account
// is needed, and a link can never be edited or deleted after it is shared.
//
// Because anyone can hand-craft a link, every puzzle is validated before it is
// played (validatePuzzle below), and its rule only ever runs inside the QuickJS
// sandbox (utils/sandbox.ts).

import { deserializeSlab } from '../components/Slab';
import { executeCodeSafely } from '../utils/sandbox';
import { Puzzle, SerializedSlab } from './puzzles';

const FORMAT_VERSION = 'v1';
export const SHARE_ORIGIN = 'https://slab17.com';
export const SHARE_PATH = '/p';

// Origin to put in links people share. On the web that's wherever the app is
// served (so dev builds share dev links); inside the native app the page's own
// origin isn't a web address, so use the public site.
export function shareOrigin(): string {
  if (typeof window === 'undefined' || '__TAURI_INTERNALS__' in window) return SHARE_ORIGIN;
  return /^https?:$/.test(window.location.protocol) ? window.location.origin : SHARE_ORIGIN;
}

export const LIMITS = {
  nameMax: 60,
  descriptionMax: 500,
  ruleMax: 10_000,
  shownMin: 1,
  shownMax: 30,
  hiddenMin: 3, // split into thirds across the 3 guesses (see guessBatches.ts)
  hiddenMax: 60,
  colorsMax: 7, // color indices 0..6, matching the palette
  customColorsMax: 7,
  payloadMaxChars: 16_000,
  decompressedMaxBytes: 128 * 1024,
  ruleTimeoutMs: 500,
} as const;

// What a creator provides. Slabs are in the compact serialized form.
export interface PuzzleDraft {
  name: string;
  rule_description?: string;
  difficulty: number;
  colors?: string[];
  evaluate_fn: string;
  shown_examples: SerializedSlab[];
  hidden_examples: SerializedSlab[];
}

// On-the-wire shape: short keys, slabs as "grid:colors" strings.
interface WirePuzzle {
  n: string;
  d?: string;
  k: number;
  c?: string[];
  r: string;
  s: string[];
  h: string[];
}

// ---------------------------------------------------------------------------
// Slab <-> compact string
// "aaabbb...(36 letters):ab,c,,d" — the part after ':' lists, for each color
// index, the group letters with that color.

function slabToString(slab: SerializedSlab): string {
  return `${slab.grid}:${slab.colors.map(letters => (letters || []).join('')).join(',')}`;
}

function slabFromString(value: unknown): SerializedSlab {
  if (typeof value !== 'string') throw new Error('Slab is not a string');
  const sep = value.indexOf(':');
  if (sep < 0) throw new Error('Slab is malformed');
  return {
    grid: value.slice(0, sep),
    colors: value.slice(sep + 1).split(',').map(part => part.split('').filter(Boolean)),
  };
}

// ---------------------------------------------------------------------------
// Validation

export type ValidationResult =
  | { ok: true; draft: PuzzleDraft }
  | { ok: false; errors: string[] };

const GROUP_LETTER = /^[a-zA-J]$/;
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function checkSlab(slab: SerializedSlab, label: string, errors: string[]): void {
  if (!slab || typeof slab.grid !== 'string' || !Array.isArray(slab.colors)) {
    errors.push(`${label} is not a slab`);
    return;
  }
  if (slab.grid.length !== 36 || ![...slab.grid].every(ch => GROUP_LETTER.test(ch))) {
    errors.push(`${label} must be a 6×6 grid`);
    return;
  }
  if (slab.colors.length > LIMITS.colorsMax) {
    errors.push(`${label} uses an unknown color`);
    return;
  }
  const colorOf = new Map<string, number>();
  slab.colors.forEach((letters, colorIndex) => {
    for (const letter of letters || []) {
      if (!GROUP_LETTER.test(letter) || colorOf.has(letter)) {
        errors.push(`${label} has an invalid group color`);
        return;
      }
      colorOf.set(letter, colorIndex);
    }
  });
  for (const ch of new Set(slab.grid)) {
    if (!colorOf.has(ch)) {
      errors.push(`${label} has a group with no color`);
      return;
    }
  }
}

function checkShape(draft: PuzzleDraft): string[] {
  const errors: string[] = [];
  const str = (v: unknown) => typeof v === 'string';

  if (!str(draft.name) || !draft.name.trim()) errors.push('Puzzle needs a name');
  else if (draft.name.length > LIMITS.nameMax) errors.push(`Name must be at most ${LIMITS.nameMax} characters`);

  if (draft.rule_description !== undefined) {
    if (!str(draft.rule_description)) errors.push('Rule description must be text');
    else if (draft.rule_description.length > LIMITS.descriptionMax) errors.push(`Rule description must be at most ${LIMITS.descriptionMax} characters`);
  }

  if (!Number.isInteger(draft.difficulty) || draft.difficulty < 1 || draft.difficulty > 5) {
    errors.push('Difficulty must be 1–5');
  }

  if (draft.colors !== undefined) {
    if (!Array.isArray(draft.colors) || draft.colors.length > LIMITS.customColorsMax ||
        !draft.colors.every(c => str(c) && HEX_COLOR.test(c))) {
      errors.push('Custom colors must be hex colors like #1e88e5');
    }
  }

  if (!str(draft.evaluate_fn) || !draft.evaluate_fn.trim()) errors.push('Puzzle needs a rule');
  else if (draft.evaluate_fn.length > LIMITS.ruleMax) errors.push(`Rule must be at most ${LIMITS.ruleMax} characters`);

  const shown = Array.isArray(draft.shown_examples) ? draft.shown_examples : [];
  const hidden = Array.isArray(draft.hidden_examples) ? draft.hidden_examples : [];
  if (shown.length < LIMITS.shownMin || shown.length > LIMITS.shownMax) {
    errors.push(`Needs ${LIMITS.shownMin}–${LIMITS.shownMax} shown examples`);
  }
  if (hidden.length < LIMITS.hiddenMin || hidden.length > LIMITS.hiddenMax) {
    errors.push(`Needs ${LIMITS.hiddenMin}–${LIMITS.hiddenMax} hidden examples`);
  }
  shown.forEach((s, i) => checkSlab(s, `Shown example ${i + 1}`, errors));
  hidden.forEach((s, i) => checkSlab(s, `Hidden example ${i + 1}`, errors));
  return errors;
}

/**
 * Checks that a draft is a real, playable puzzle:
 *  - well-formed fields and slabs, within size limits;
 *  - the rule runs in the sandbox on every example without error or timeout,
 *    and gives the same answer when run twice (Math.random and Date are
 *    already unavailable; this catches anything else);
 *  - at least one example follows the rule and at least one does not, so
 *    there is something to discover.
 */
export async function validatePuzzle(draft: PuzzleDraft): Promise<ValidationResult> {
  const errors = checkShape(draft);
  if (errors.length > 0) return { ok: false, errors };

  const all = [...draft.shown_examples, ...draft.hidden_examples];
  let passing = 0;
  for (let i = 0; i < all.length; i++) {
    const result = await executeCodeSafely(draft.evaluate_fn, deserializeSlab(all[i]), LIMITS.ruleTimeoutMs);
    const which = i < draft.shown_examples.length
      ? `shown example ${i + 1}`
      : `hidden example ${i - draft.shown_examples.length + 1}`;
    if (!result.success) {
      return { ok: false, errors: [`Rule failed on ${which}: ${result.error}`] };
    }
    const again = await executeCodeSafely(draft.evaluate_fn, deserializeSlab(all[i]), LIMITS.ruleTimeoutMs);
    if (!again.success || again.result !== result.result) {
      return { ok: false, errors: [`Rule gave different answers for ${which} when run twice; rules must be deterministic`] };
    }
    if (result.result) passing++;
  }
  if (passing === 0) return { ok: false, errors: ['No example follows the rule'] };
  if (passing === all.length) return { ok: false, errors: ['Every example follows the rule'] };

  return { ok: true, draft };
}

// ---------------------------------------------------------------------------
// Encoding

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('Link is corrupted');
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function deflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// Inflates with a hard cap on output size, so a tiny link can't expand into
// something huge.
async function inflate(bytes: Uint8Array, maxBytes: number): Promise<Uint8Array> {
  const reader = new Blob([bytes]).stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
    .getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error('Puzzle is too large');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.length; }
  return out;
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function draftToWire(draft: PuzzleDraft): WirePuzzle {
  const wire: WirePuzzle = {
    n: draft.name.trim(),
    k: draft.difficulty,
    r: draft.evaluate_fn,
    s: draft.shown_examples.map(slabToString),
    h: draft.hidden_examples.map(slabToString),
  };
  const description = draft.rule_description?.trim();
  if (description) wire.d = description;
  if (draft.colors && draft.colors.length > 0) wire.c = draft.colors;
  return wire;
}

function wireToDraft(wire: any): PuzzleDraft {
  if (!wire || typeof wire !== 'object') throw new Error('Link is corrupted');
  return {
    name: wire.n,
    rule_description: wire.d,
    difficulty: wire.k,
    colors: wire.c,
    evaluate_fn: wire.r,
    shown_examples: Array.isArray(wire.s) ? wire.s.map(slabFromString) : [],
    hidden_examples: Array.isArray(wire.h) ? wire.h.map(slabFromString) : [],
  };
}

// A community puzzle's id is derived from its content, so the same link always
// maps to the same saved progress.
async function draftToPuzzle(draft: PuzzleDraft, json: string): Promise<Puzzle> {
  const id = `c-${(await sha256Hex(json)).slice(0, 20)}`;
  return {
    id,
    name: draft.name,
    content_type: 'slab_puzzle',
    evaluate_fn: draft.evaluate_fn,
    shown_examples: draft.shown_examples,
    hidden_examples: draft.hidden_examples,
    publish_date: '1970-01-01T00:00:00.000Z',
    rule_description: draft.rule_description,
    difficulty: draft.difficulty,
    colors: draft.colors,
  };
}

/** Validates a draft and, if it is a real puzzle, returns its share link. */
export async function createPuzzleLink(draft: PuzzleDraft): Promise<
  { ok: true; url: string; puzzle: Puzzle } | { ok: false; errors: string[] }
> {
  const validation = await validatePuzzle(draft);
  if (!validation.ok) return validation;

  const json = JSON.stringify(draftToWire(validation.draft));
  const payload = `${FORMAT_VERSION}.${toBase64Url(await deflate(new TextEncoder().encode(json)))}`;
  if (payload.length > LIMITS.payloadMaxChars) {
    return { ok: false, errors: ['Puzzle is too large to share as a link'] };
  }
  const puzzle = await draftToPuzzle(wireToDraft(JSON.parse(json)), json);
  return { ok: true, url: `${shareOrigin()}${SHARE_PATH}#${payload}`, puzzle };
}

/**
 * Reads and validates a puzzle from a link fragment (with or without '#').
 * Throws with a user-facing message if the link is not a valid puzzle.
 */
export async function readPuzzleLink(fragment: string): Promise<Puzzle> {
  const payload = fragment.replace(/^#/, '');
  if (!payload) throw new Error('This link has no puzzle in it');
  if (payload.length > LIMITS.payloadMaxChars) throw new Error('Puzzle is too large');

  const dot = payload.indexOf('.');
  const version = dot < 0 ? '' : payload.slice(0, dot);
  if (version !== FORMAT_VERSION) {
    throw new Error('This puzzle link needs a newer version of Slab');
  }

  let json: string;
  let wire: unknown;
  try {
    const bytes = await inflate(fromBase64Url(payload.slice(dot + 1)), LIMITS.decompressedMaxBytes);
    json = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    wire = JSON.parse(json);
  } catch (error) {
    if (error instanceof Error && error.message === 'Puzzle is too large') throw error;
    throw new Error('This puzzle link is incomplete or corrupted');
  }

  const validation = await validatePuzzle(wireToDraft(wire));
  if (!validation.ok) {
    throw new Error(`This link isn't a valid puzzle: ${validation.errors[0]}`);
  }
  return draftToPuzzle(validation.draft, json);
}
