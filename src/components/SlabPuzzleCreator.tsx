// The puzzle builder. Four steps, top to bottom:
//   1. The rule in words (plus name and difficulty)
//   2. The rule as code (with a prompt to get an AI to write it, and a
//      fix-it message when the code fails)
//   3. Slabs: build them, then sort them into Examples (shown at the start),
//      Guess slabs (hidden; players must judge them to win) and Unused
//   4. Save and share: a checklist, warnings, drafts, and the share link
import React from 'react';
import { FiAlertTriangle, FiArrowDown, FiArrowUp, FiCheck, FiChevronLeft, FiChevronsLeft, FiCopy, FiStar, FiTrash2, FiX } from 'react-icons/fi';
import AppHeader from './AppHeader';
import { Puzzle, OFFICIAL_PUZZLES, DIFFICULTY_LABELS } from '../lib/puzzles';
import { createPuzzleLink, readPuzzleLink } from '../lib/puzzleLink';
import { SavedDraft, SlabRole, getMyPuzzle, getUnfinishedPuzzle, newMyPuzzleId, puzzleStatus, saveMyPuzzle, setLastEditedPuzzle } from '../lib/myPuzzles';
import { useNavigate } from 'react-router';
import { FULL_GUESS_POOL, MIN_GUESS_POOL, guessBatchSizes } from '../lib/guessBatches';
import SlabMaker from './SlabMaker';
import SlabComponent, { SlabData, COLORS, createSlab, serializeSlab, deserializeSlab } from './Slab';
import { deepCopy, sharePuzzleLink } from '../utils';
import { executeCodeSafely } from '../utils/sandbox';
import { ShareButton } from './ShareButton';
import { sound } from '../lib/sound';

// Instructions for an AI chatbot; the creator's rule description is appended.
const RULE_CREATION_GUIDE = `SLAB RULE CREATION GUIDE FOR LLMs
=====================================

This guide explains how to create evaluation rules for the SLAB puzzle game. These rules are JavaScript functions that determine whether a given slab configuration should return true or false.

SLAB DATA STRUCTURE
-------------------
\`\`\`typescript
interface Cell {
  groupId: number;
}

interface Group {
  id: number;
  color: number; // 0-6: Gray, Red, Orange, Yellow, Green, Blue, Purple
}

interface SlabData {
  cells: Cell[][]; // 6x6 grid
  groups: Record<number, Group>;
}
\`\`\`

COLOR INDICES
-------------
- 0 = Gray (#9e9e9e)
- 1 = Red (#e53935)
- 2 = Orange (#fb8c00)
- 3 = Yellow (#fdd835)
- 4 = Green (#43a047)
- 5 = Blue (#1e88e5)
- 6 = Purple (#8e24aa)

RULE CODE REQUIREMENTS
----------------------
Your rule code should:
1. Be a block of JavaScript code (NOT a function definition)
2. Have access to a \`slab\` parameter (automatically provided)
3. Return \`true\` or \`false\`
4. Be written as JavaScript code that will be passed to \`new Function('slab', yourCode)\`
5. Not use any external libraries or APIs
6. Complete execution within half a second (no Math.random or Date)

IMPORTANT: Do NOT write \`function(slab) { ... }\` or \`(slab) => { ... }\`
The code you provide will be wrapped in a function automatically.

It must have a return statement to return a value.

Output the code for a rule that returns true if`;

// Slabs from the official puzzles, offered as ready-made material to test a rule on.
const TEST_SLAB_POOL: SlabData[] = OFFICIAL_PUZZLES.slice().reverse()
  .flatMap(p => [...p.shown_examples, ...p.hidden_examples])
  .map(s => deserializeSlab(s));
// Each "add test slabs" aims for this many of each: ★ and ✕.
const TEST_SLABS_PER_KIND = 12;

interface Entry { id: number; slab: SlabData; role: SlabRole }
// A rule's verdict on a slab, or the error it raised.
type Verdict = boolean | { error: string };

const NONDETERMINISTIC = 'The rule gave different answers when run twice on the same slab.';

let nextEntryId = 1;
const entry = (slab: SlabData, role: SlabRole = 'none'): Entry => ({ id: nextEntryId++, slab: deepCopy(slab), role });
const slabKey = (slab: SlabData) => JSON.stringify(serializeSlab(slab));

// What a slab looks like: its pieces and their colors, ignoring the internal
// group numbers (the same slab can be stored with different ones). Used to
// avoid adding duplicates.
function lookKey(slab: SlabData): string {
  const order = new Map<number, number>();
  const cells: number[] = [];
  for (const row of slab.cells) for (const cell of row) {
    if (!order.has(cell.groupId)) order.set(cell.groupId, order.size);
    cells.push(order.get(cell.groupId)!);
  }
  const colors = [...order.keys()].map(id => slab.groups[id]?.color ?? 0);
  return `${cells.join(',')}|${colors.join(',')}`;
}

// Runs the rule twice; a rule must give the same answer both times.
async function judge(code: string, slab: SlabData): Promise<Verdict> {
  const first = await executeCodeSafely(code, slab);
  if (!first.success) return { error: first.error || 'The rule failed' };
  const second = await executeCodeSafely(code, slab);
  if (!second.success) return { error: second.error || 'The rule failed' };
  if (first.result !== second.result) return { error: NONDETERMINISTIC };
  return first.result === true;
}

// A plain-language hint for a rule error, for the creator and for an AI.
function errorHint(message: string, code: string): string {
  if (message === NONDETERMINISTIC) return 'Rules must be deterministic: the same slab must always get the same answer.';
  if (/timeout/i.test(message)) return 'It took longer than half a second. Avoid very large loops.';
  if (/math\.random/i.test(message) || /Math\.random/.test(code)) return 'Rules must give the same answer every time, so Math.random is not available.';
  if (/\bDate\b/.test(code)) return 'Date is not available in rules.';
  if (/syntax/i.test(message)) return 'The code has a syntax error. It should be only the body of a function (no "function" wrapper), with every bracket closed.';
  if (/crashed|memory|stack/i.test(message)) return 'It used too much memory or recursed too deeply.';
  if (/not defined|undefined|null/i.test(message)) return 'It reads something that does not exist. Check property names against the slab format (slab.cells[row][col].groupId, slab.groups[id].color).';
  return '';
}

// Set to an official puzzle to open the builder prefilled with it (for testing).
const PREFILL = null as Puzzle | null;

interface Draft {
  name: string;
  description: string;
  code: string;
  difficulty: number;
  entries: Entry[];
}

const blankDraft = (): Draft => ({ name: '', description: '', code: '', difficulty: 1, entries: [] });

function draftFromPuzzle(p: Puzzle, name = p.name): Draft {
  return {
    name,
    description: p.rule_description || '',
    code: p.evaluate_fn,
    difficulty: p.difficulty || 1,
    entries: [
      ...p.shown_examples.map(s => entry(deserializeSlab(s), 'example')),
      ...p.hidden_examples.map(s => entry(deserializeSlab(s), 'guess')),
    ],
  };
}

const toSaved = (d: Draft, colors?: string[]): SavedDraft => ({
  name: d.name, description: d.description, code: d.code, difficulty: d.difficulty, colors,
  slabs: d.entries.map(e => ({ slab: serializeSlab(e.slab), role: e.role })),
});

const fromSaved = (s: SavedDraft): Draft => ({
  name: s.name, description: s.description, code: s.code, difficulty: s.difficulty,
  entries: s.slabs.map(x => entry(deserializeSlab(x.slab), x.role)),
});

// Everything that goes into a link (not unused slabs), to tell if a link is current.
const linkKey = (d: Draft) => JSON.stringify([
  d.name.trim(), d.description.trim(), d.code.trim(), d.difficulty,
  d.entries.filter(e => e.role === 'example').map(e => slabKey(e.slab)),
  d.entries.filter(e => e.role === 'guess').map(e => slabKey(e.slab)),
]);
// Everything saved, to tell if there are unsaved changes.
const saveKey = (d: Draft) => JSON.stringify([d.name, d.description, d.code, d.difficulty, d.entries.map(e => [slabKey(e.slab), e.role])]);

// ---------------------------------------------------------------------------
// Smooth list changes: cards slide from where they were to where they are now
// (FLIP), new cards fade in, and the section that was clicked stays put on
// screen even when a section above it grows or shrinks. (WebKit, which the
// Mac and iOS apps use, has no built-in scroll anchoring.)

type Anchor = { el: Element; top: number } | null;

function useSmoothList(container: React.RefObject<HTMLElement>, anchor: React.MutableRefObject<Anchor>) {
  const last = React.useRef<Map<string, { x: number; y: number }>>(new Map());
  React.useLayoutEffect(() => {
    const root = document.getElementById('root');
    const a = anchor.current;
    if (a && root && a.el.isConnected) root.scrollTop += a.el.getBoundingClientRect().top - a.top;
    anchor.current = null;

    const scroll = root?.scrollTop ?? 0;
    const next = new Map<string, { x: number; y: number }>();
    const els = container.current?.querySelectorAll<HTMLElement>('[data-flip]') ?? [];
    els.forEach(el => {
      const r = el.getBoundingClientRect();
      // Positions without any slide still in progress.
      const t = getComputedStyle(el).transform;
      const m = t && t !== 'none' ? new DOMMatrixReadOnly(t) : null;
      const pos = { x: r.left - (m?.m41 ?? 0), y: r.top - (m?.m42 ?? 0) + scroll };
      const key = el.dataset.flip!;
      const before = last.current.get(key);
      if (before) {
        const dx = before.x - pos.x;
        const dy = before.y - pos.y;
        if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
          el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
            { duration: 280, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
        }
      } else if (last.current.size > 0) {
        el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
      }
      next.set(key, pos);
    });
    last.current = next;
  });
}

// ---------------------------------------------------------------------------

const Card: React.FC<{ n: number; title: string; children: React.ReactNode }> = ({ n, title, children }) => (
  <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4 sm:p-5">
    <h3 className="flex items-center gap-2.5 text-lg font-bold text-gray-900 mb-3">
      <span className="w-7 h-7 rounded-full bg-blue-500 text-white text-sm flex items-center justify-center">{n}</span>
      {title}
    </h3>
    {children}
  </section>
);

const Label: React.FC<{ htmlFor?: string; children: React.ReactNode; hint?: string }> = ({ htmlFor, children, hint }) => (
  <label htmlFor={htmlFor} className="block mb-1.5">
    <span className="text-sm font-semibold text-gray-800">{children}</span>
    {hint && <span className="block text-xs text-gray-500 mt-0.5">{hint}</span>}
  </label>
);

const inputClass = 'w-full px-3 py-2.5 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500';

const VerdictMark: React.FC<{ verdict: Verdict | undefined }> = ({ verdict }) => {
  if (verdict === undefined) return null;
  const base = 'w-6 h-6 rounded-full bg-white border-2 border-gray-200 shadow flex items-center justify-center';
  if (typeof verdict === 'object') return <div className={`${base} border-red-300`} title={verdict.error}><FiAlertTriangle size="0.8125rem" className="text-red-500" /></div>;
  return <div className={base}>{verdict ? <FiStar size="0.875rem" className="fill-yellow-400 text-yellow-500" /> : <FiX size="0.875rem" className="text-gray-500" />}</div>;
};

const CardButton: React.FC<{ onClick: (e: React.MouseEvent) => void; className: string; title?: string; children: React.ReactNode }> = ({ onClick, className, title, children }) => (
  <button onClick={onClick} title={title} aria-label={title} className={`w-full px-1.5 py-1 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1 ${className}`}>
    {children}
  </button>
);

const SlabSection: React.FC<{ title: string; count: number; accent: string; description: React.ReactNode; action?: React.ReactNode; children: React.ReactNode }> = ({ title, count, accent, description, action, children }) => (
  <div className="mt-4" data-section={title}>
    <div className="flex items-start justify-between gap-3 mb-2">
      <div>
        <h4 className="font-bold text-gray-900 flex items-center gap-2">
          <span className={`w-2.5 h-2.5 rounded-full ${accent}`} />
          {title} <span className="text-gray-400 font-semibold tabular-nums">{count}</span>
        </h4>
        <p className="text-sm text-gray-600 mt-0.5">{description}</p>
      </div>
      {action}
    </div>
    <div className="p-2.5 rounded-xl bg-gray-100">{children}</div>
  </div>
);

const ChecklistItem: React.FC<{ ok: boolean; children: React.ReactNode }> = ({ ok, children }) => (
  <li className="flex items-start gap-2.5">
    <span className={`mt-0.5 w-5 h-5 rounded-full flex-shrink-0 flex items-center justify-center ${ok ? 'bg-green-500 text-white' : 'border-2 border-gray-300'}`}>
      {ok && <FiCheck size="0.75rem" strokeWidth={3} />}
    </span>
    <span className={ok ? 'text-gray-700' : 'text-gray-900 font-medium'}>{children}</span>
  </li>
);

const Warning: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="flex gap-2.5 px-3 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
    <FiAlertTriangle className="flex-shrink-0 mt-0.5" size="1rem" />
    <div>{children}</div>
  </div>
);

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------

type SlabPuzzleCreatorProps = {
  onHome: () => void;
  onViewPuzzles: () => void;
  puzzle: Puzzle;
  /** A saved puzzle (from My puzzles) to edit. */
  editId?: string | null;
};

const SlabPuzzleCreator: React.FC<SlabPuzzleCreatorProps> = ({ onHome, onViewPuzzles, puzzle, editId }) => {
  const editing = React.useMemo(() => (editId ? getMyPuzzle(editId) ?? null : null), [editId]);
  const colors = editing?.draft?.colors ?? puzzle.colors;

  const [draft, setDraft] = React.useState<Draft>(() => {
    if (editing?.draft) return fromSaved(editing.draft);
    if (editing) return blankDraft(); // link-only entry: loaded below
    return PREFILL ? draftFromPuzzle(PREFILL, `${PREFILL.name} (copy)`) : blankDraft();
  });
  const [isPrefilled, setIsPrefilled] = React.useState(() => !editing && !!PREFILL);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const { name, description, code, difficulty, entries } = draft;
  const update = (patch: Partial<Draft>) => setDraft(d => ({ ...d, ...patch }));
  const setEntries = (fn: (e: Entry[]) => Entry[]) => setDraft(d => ({ ...d, entries: fn(d.entries) }));

  // Saving: the saved entry's id, what was last saved, and its link.
  const [savedId, setSavedId] = React.useState<string | null>(editing?.id ?? null);
  const [savedKey, setSavedKey] = React.useState<string | null>(() => (editing?.draft ? saveKey(fromSaved(editing.draft)) : null));
  const [link, setLink] = React.useState<{ url: string; key: string | null } | null>(
    editing?.url ? { url: editing.url, key: editing.linkedKey ?? null } : null
  );

  // Entries saved before drafts existed only have their link: rebuild from it.
  // Nothing is autosaved until that has loaded.
  const [loaded, setLoaded] = React.useState(() => !(editing && !editing.draft));
  React.useEffect(() => {
    if (!editing || editing.draft || !editing.url) return;
    (async () => {
      try {
        const p = await readPuzzleLink(new URL(editing.url!).hash);
        const d = draftFromPuzzle(p);
        setDraft(d);
        setSavedKey(saveKey(d));
        setLink({ url: editing.url!, key: linkKey(d) });
        setLoaded(true);
      } catch (error) {
        setLoadError(error instanceof Error ? error.message : 'Could not open this puzzle');
      }
    })();
  }, [editing]);

  const [verdicts, setVerdicts] = React.useState<Map<string, Verdict>>(new Map());
  const [ruleStatus, setRuleStatus] = React.useState<'empty' | 'checking' | 'ok' | { error: string }>('empty');
  const [promptCopied, setPromptCopied] = React.useState(false);
  const [feedbackCopied, setFeedbackCopied] = React.useState(false);
  const [copyFallback, setCopyFallback] = React.useState<{ title: string; text: string } | null>(null);
  // Test slabs from the official puzzles: which have been added, and the
  // current rule's verdict on each (cleared when the code changes).
  const poolUsedRef = React.useRef<Set<number>>(new Set());
  const poolVerdictsRef = React.useRef<{ code: string; verdicts: Map<number, boolean | null> }>({ code: '', verdicts: new Map() });
  const [isFindingTests, setIsFindingTests] = React.useState(false);
  const [testNote, setTestNote] = React.useState<string | null>(null);
  const [isCreating, setIsCreating] = React.useState(false);
  const [createErrors, setCreateErrors] = React.useState<string[]>([]);

  const listRef = React.useRef<HTMLDivElement>(null);
  const anchorRef = React.useRef<Anchor>(null);
  useSmoothList(listRef, anchorRef);
  // Keep the section the click came from in place on screen.
  const anchored = (fn: () => void) => (ev: React.MouseEvent) => {
    const section = (ev.currentTarget as Element).closest('[data-section]');
    if (section) anchorRef.current = { el: section, top: section.getBoundingClientRect().top };
    fn();
  };

  // Check the rule on a blank slab whenever the code changes, after a short
  // pause in typing. Every slab is then judged (twice, for determinism).
  const codeRef = React.useRef(code);
  codeRef.current = code;
  React.useEffect(() => {
    if (!code.trim()) { setRuleStatus('empty'); setVerdicts(new Map()); return; }
    setRuleStatus('checking');
    const timer = setTimeout(async () => {
      const probe = await judge(code, createSlab());
      if (codeRef.current !== code) return;
      setRuleStatus(typeof probe === 'object' ? probe : 'ok');
      setVerdicts(new Map());
    }, 400);
    return () => clearTimeout(timer);
  }, [code]);

  React.useEffect(() => {
    if (ruleStatus !== 'ok') return;
    const missing = entries.filter(e => !verdicts.has(slabKey(e.slab)));
    if (missing.length === 0) return;
    let cancelled = false;
    (async () => {
      const found = new Map<string, Verdict>();
      for (const e of missing) found.set(slabKey(e.slab), await judge(code, e.slab));
      if (!cancelled && codeRef.current === code) setVerdicts(prev => new Map([...prev, ...found]));
    })();
    return () => { cancelled = true; };
  }, [entries, verdicts, ruleStatus, code]);

  const verdictOf = (slab: SlabData) => verdicts.get(slabKey(slab));

  const addSlab = (slab: SlabData) => {
    setEntries(prev => (prev.some(e => lookKey(e.slab) === lookKey(slab)) ? prev : [entry(slab), ...prev]));
  };

  // Add test slabs, aiming for an even split of ★ and ✕ under the current rule.
  const addTestSlabs = async () => {
    if (ruleStatus !== 'ok' || isFindingTests) return;
    sound.tap();
    setIsFindingTests(true);
    setTestNote(null);
    if (poolVerdictsRef.current.code !== code) poolVerdictsRef.current = { code, verdicts: new Map() };
    const cache = poolVerdictsRef.current.verdicts;
    const used = poolUsedRef.current;
    const seen = new Set(entries.map(e => lookKey(e.slab)));
    const starIdx: number[] = [];
    const xIdx: number[] = [];
    for (let i = 0; i < TEST_SLAB_POOL.length; i++) {
      if (starIdx.length >= TEST_SLABS_PER_KIND && xIdx.length >= TEST_SLABS_PER_KIND) break;
      if (used.has(i)) continue;
      // Skip slabs that look like one already in the builder or already picked.
      const key = lookKey(TEST_SLAB_POOL[i]);
      if (seen.has(key)) { used.add(i); continue; }
      if (!cache.has(i)) {
        const r = await executeCodeSafely(code, TEST_SLAB_POOL[i]);
        if (codeRef.current !== code) { setIsFindingTests(false); return; }
        cache.set(i, r.success ? r.result === true : null);
      }
      const v = cache.get(i);
      if (v === true && starIdx.length < TEST_SLABS_PER_KIND) { starIdx.push(i); seen.add(key); }
      if (v === false && xIdx.length < TEST_SLABS_PER_KIND) { xIdx.push(i); seen.add(key); }
    }
    // Alternate ★ and ✕ so the new slabs read as a mix.
    const picked: number[] = [];
    for (let k = 0; k < Math.max(starIdx.length, xIdx.length); k++) {
      if (k < starIdx.length) picked.push(starIdx[k]);
      if (k < xIdx.length) picked.push(xIdx[k]);
    }
    picked.forEach(i => used.add(i));
    // Keep the Unused header where it is while the new slabs appear under it.
    const section = listRef.current?.querySelector('[data-section="Unused"]');
    if (section) anchorRef.current = { el: section, top: section.getBoundingClientRect().top };
    // New test slabs go first, so they're at the top of Unused.
    setEntries(prev => [
      ...picked.filter(i => !prev.some(e => lookKey(e.slab) === lookKey(TEST_SLAB_POOL[i]))).map(i => entry(TEST_SLAB_POOL[i])),
      ...prev,
    ]);
    if (picked.length > 0) sound.arrive(picked.length);
    if (picked.length === 0) {
      setTestNote('No test slabs left to add.');
    } else if (starIdx.length < TEST_SLABS_PER_KIND || xIdx.length < TEST_SLABS_PER_KIND) {
      const short = starIdx.length < xIdx.length ? '★' : '✕';
      setTestNote(`Ran out of ${short} test slabs: added ${starIdx.length} ★ and ${xIdx.length} ✕. Build more ${short} slabs yourself.`);
    } else {
      setTestNote(`Added ${starIdx.length} ★ and ${xIdx.length} ✕ test slabs to Unused.`);
    }
    setIsFindingTests(false);
  };

  // Sections run Examples, Guess slabs, Unused from top to bottom.
  const ORDER: Record<SlabRole, number> = { example: 0, guess: 1, none: 2 };
  const setRole = (id: number, role: SlabRole) => {
    const from = entries.find(e => e.id === id)?.role;
    if (from) sound.move(ORDER[role] < ORDER[from]);
    setEntries(prev => prev.map(e => (e.id === id ? { ...e, role } : e)));
  };

  const removeEntry = (id: number) => {
    sound.remove();
    setEntries(prev => prev.filter(e => e.id !== id));
  };

  // --- Guess order -------------------------------------------------------------
  const examples = entries.filter(e => e.role === 'example');
  const guesses = entries.filter(e => e.role === 'guess');
  const unused = entries.filter(e => e.role === 'none');
  const batches = guessBatchSizes(guesses.length);
  // Where each row of guess slabs starts: one row per guess, then any never shown.
  const rowStarts = guesses.length < MIN_GUESS_POOL
    ? [0]
    : [...batches.map((_, b) => batches.slice(0, b).reduce((a, x) => a + x, 0)), ...(guesses.length > FULL_GUESS_POOL ? [FULL_GUESS_POOL] : [])];

  // Guess slabs are revealed in this order. Moves one slab to position `to`.
  const moveGuess = (id: number, to: number) => { sound.move(true); setEntries(prev => {
    const order = prev.filter(e => e.role === 'guess');
    const from = order.findIndex(e => e.id === id);
    if (from < 0 || from === to) return prev;
    const [moved] = order.splice(from, 1);
    order.splice(to, 0, moved);
    let k = 0;
    return prev.map(e => (e.role === 'guess' ? order[k++] : e));
  }); };
  // To the start of its row; if it's already first, to the start of the row before.
  const moveToRowStart = (id: number, pos: number) => {
    const row = rowStarts.filter(s => s <= pos).pop() ?? 0;
    const target = pos === row ? (rowStarts.filter(s => s < row).pop() ?? 0) : row;
    moveGuess(id, target);
  };

  // --- Rule problems -----------------------------------------------------------
  const failing = entries.find(e => typeof verdictOf(e.slab) === 'object');
  const problem: { message: string; slab: SlabData | null } | null =
    typeof ruleStatus === 'object' ? { message: ruleStatus.error, slab: null }
    : failing ? { message: (verdictOf(failing.slab) as { error: string }).error, slab: failing.slab }
    : null;
  const failingCount = entries.filter(e => typeof verdictOf(e.slab) === 'object').length;

  // A quiet cue when the rule starts failing, and a chime when it's fixed.
  const problemKey = problem ? problem.message : ruleStatus === 'ok' ? 'ok' : null;
  const lastProblemKeyRef = React.useRef<string | null | undefined>(undefined);
  React.useEffect(() => {
    if (problemKey === null) return; // still checking: compare against the last real result
    const last = lastProblemKeyRef.current;
    lastProblemKeyRef.current = problemKey;
    if (last === undefined) return; // the first result when the builder opens
    if (problemKey !== 'ok' && problemKey !== last) sound.problem();
    else if (problemKey === 'ok' && last !== 'ok') sound.check();
  }, [problemKey]);

  const feedbackText = problem ? [
    `I'm making a puzzle for the game Slab. The rule code below has a problem. Please fix it and reply with only the corrected code.`,
    '',
    `The rule, in words: ${description.trim() || '(not written yet)'}`,
    `Problem: ${problem.message}`,
    errorHint(problem.message, code),
    problem.slab ? `It happened on this slab (JSON): ${JSON.stringify(problem.slab)}` : 'It happened even on a blank slab (36 separate gray cells).',
    '',
    'The code:',
    code,
    '',
    'Reminder: the code is the body of a function that receives `slab` and must return true or false. It must give the same answer every time for the same slab, cannot use Math.random, Date or any browser APIs, and must finish within half a second.',
  ].filter((line, i, all) => line !== '' || all[i - 1] !== '').join('\n') : '';

  const [promptNeedsRule, setPromptNeedsRule] = React.useState(false);
  const copyPrompt = async () => {
    if (!description.trim()) {
      setPromptNeedsRule(true);
      const field = document.getElementById('rule-description');
      field?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      field?.focus({ preventScroll: true });
      return;
    }
    setPromptNeedsRule(false);
    const text = `${RULE_CREATION_GUIDE} ${description.trim()}`;
    if (await copyText(text)) { setPromptCopied(true); setTimeout(() => setPromptCopied(false), 2500); }
    else setCopyFallback({ title: 'AI prompt', text });
  };
  const copyFeedback = async () => {
    if (await copyText(feedbackText)) { setFeedbackCopied(true); setTimeout(() => setFeedbackCopied(false), 2500); }
    else setCopyFallback({ title: 'Message for the AI', text: feedbackText });
  };

  // --- What's ready, and what to warn about --------------------------------
  const usedGuesses = guesses.slice(0, FULL_GUESS_POOL);
  const stars = (list: Entry[]) => list.filter(e => verdictOf(e.slab) === true).length;
  const judged = (list: Entry[]) => list.filter(e => typeof verdictOf(e.slab) === 'boolean').length;

  const ready = {
    name: name.trim().length > 0,
    rule: ruleStatus === 'ok' && failingCount === 0,
    examples: examples.length >= 1,
    guesses: guesses.length >= MIN_GUESS_POOL,
  };
  const canCreate = ready.name && ready.rule && ready.examples && ready.guesses && !isCreating;

  const warnings: React.ReactNode[] = [];
  if (ready.guesses && guesses.length < FULL_GUESS_POOL) {
    warnings.push(<>
      <strong>Easier than usual:</strong> with {guesses.length} guess slabs, each guess shows only {batches.join(' / ')} slab{batches[0] === 1 ? '' : 's'},
      so lucky guesses win more often. Official puzzles use {FULL_GUESS_POOL} (5 per guess).
    </>);
  }
  if (guesses.length > FULL_GUESS_POOL) {
    warnings.push(<>Only the first {FULL_GUESS_POOL} guess slabs are used. The other {guesses.length - FULL_GUESS_POOL} will never be shown.</>);
  }
  if (ruleStatus === 'ok' && judged(usedGuesses) === usedGuesses.length && usedGuesses.length >= MIN_GUESS_POOL) {
    const s = stars(usedGuesses);
    if (s === 0 || s === usedGuesses.length) {
      warnings.push(<>Every guess slab gets {s === 0 ? 'an ✕' : 'a ★'}, so players could win by always answering {s === 0 ? '✕' : '★'}. Mix in some of each.</>);
    }
  }
  if (ruleStatus === 'ok' && examples.length >= 2 && judged(examples) === examples.length) {
    const s = stars(examples);
    if (s === 0 || s === examples.length) warnings.push(<>All your examples get {s === 0 ? 'an ✕' : 'a ★'}. Players usually need one of each to get started.</>);
  }

  // --- Saving and publishing ---------------------------------------------------
  const currentSaveKey = saveKey(draft);
  const isDirty = savedKey !== currentSaveKey;
  const linkCurrent = !!link && link.key === linkKey(draft);

  // The draft as the builder opened (blank or prefilled). It isn't saved until
  // something changes, so just opening the builder doesn't make drafts.
  const initialKeyRef = React.useRef(currentSaveKey);
  const mountedRef = React.useRef(true);
  React.useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const persist = (extra: { url?: string; linkedKey?: string } = {}) => {
    const id = savedId ?? newMyPuzzleId();
    const existing = getMyPuzzle(id);
    const url = extra.url ?? existing?.url;
    const linkedKey = extra.linkedKey ?? existing?.linkedKey;
    const now = new Date().toISOString();
    saveMyPuzzle({
      id,
      name: name.trim() || 'Untitled puzzle',
      difficulty,
      url,
      shownCount: examples.length,
      hiddenCount: guesses.length,
      created_at: existing?.created_at ?? now,
      updated_at: now,
      draft: toSaved(draft, colors),
      linkedKey,
      linkStale: url ? linkedKey !== linkKey(draft) : undefined,
    });
    setLastEditedPuzzle(id);
    if (!mountedRef.current) return;
    setSavedId(id);
    setSavedKey(currentSaveKey);
    setIsPrefilled(false);
    // Reloading the page reopens this puzzle.
    if (!savedId) window.history.replaceState(window.history.state, '', `/create?edit=${encodeURIComponent(id)}`);
  };

  // Autosave: shortly after changes stop, and right away when leaving the
  // builder or when the app goes to the background.
  const shouldSave = loaded && isDirty && (!!savedId || currentSaveKey !== initialKeyRef.current);
  const persistRef = React.useRef(persist);
  persistRef.current = persist;
  const shouldSaveRef = React.useRef(shouldSave);
  shouldSaveRef.current = shouldSave;
  React.useEffect(() => {
    if (!shouldSave) return;
    const timer = setTimeout(() => persistRef.current(), 700);
    return () => clearTimeout(timer);
  }, [shouldSave, currentSaveKey]);
  React.useEffect(() => {
    const flush = () => { if (shouldSaveRef.current) persistRef.current(); };
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onHide);
      flush();
    };
  }, []);

  // Offer to continue the puzzle last worked on, if it isn't finished.
  const navigate = useNavigate();
  const [unfinished, setUnfinished] = React.useState(() => (editing ? undefined : getUnfinishedPuzzle()));

  const handleCreate = async () => {
    setIsCreating(true);
    try {
      const result = await createPuzzleLink({
        name: name.trim(),
        rule_description: description.trim() || undefined,
        difficulty,
        colors,
        evaluate_fn: code.trim(),
        shown_examples: examples.map(e => serializeSlab(e.slab)),
        hidden_examples: guesses.map(e => serializeSlab(e.slab)),
      });
      if (!result.ok) { sound.problem(); setCreateErrors(result.errors); return; }
      sound.success();
      setCreateErrors([]);
      const key = linkKey(draft);
      setLink({ url: result.url, key });
      persist({ url: result.url, linkedKey: key });
    } catch (error) {
      setCreateErrors([error instanceof Error ? error.message : 'Failed to create puzzle']);
    } finally {
      setIsCreating(false);
    }
  };

  // --- Slab cards ----------------------------------------------------------------
  const toExample = 'bg-blue-50 text-blue-700 hover:bg-blue-100';
  const toGuess = 'bg-orange-50 text-orange-700 hover:bg-orange-100';
  const aside = 'bg-white text-gray-600 hover:bg-gray-200';
  const small = 'bg-white text-gray-600 hover:bg-gray-200';

  const renderCard = (e: Entry, guessPos?: number) => (
    <div key={e.id} data-flip={e.id} className="w-[92px] flex flex-col gap-1">
      <div className="relative w-[92px] h-[92px] mb-0.5">
        <SlabComponent slab={e.slab} size="small" className="w-full h-full" colors={colors?.length ? colors : COLORS} colorblindMode="none" getColorblindOverlay={() => null} />
        <div className="absolute -top-2 -right-2"><VerdictMark verdict={verdictOf(e.slab)} /></div>
        {e.role === 'none' && (
          <button
            onClick={anchored(() => removeEntry(e.id))}
            className="absolute bottom-1 right-1 w-6 h-6 rounded-full bg-white/90 text-gray-600 shadow flex items-center justify-center opacity-70 hover:opacity-100"
            title="Delete slab"
            aria-label="Delete slab"
          >
            <FiTrash2 size="0.75rem" />
          </button>
        )}
      </div>
      {e.role === 'example' && <>
        <CardButton onClick={anchored(() => setRole(e.id, 'guess'))} className={toGuess}><FiArrowDown size="0.75rem" /> Guess</CardButton>
        <CardButton onClick={anchored(() => setRole(e.id, 'none'))} className={aside}>Set aside</CardButton>
      </>}
      {e.role === 'guess' && <>
        <CardButton onClick={anchored(() => setRole(e.id, 'example'))} className={toExample}><FiArrowUp size="0.75rem" /> Example</CardButton>
        <CardButton onClick={anchored(() => setRole(e.id, 'none'))} className={aside}>Set aside</CardButton>
        {guessPos !== undefined && guessPos > 0 && (
          <div className="flex gap-1">
            <CardButton onClick={anchored(() => moveToRowStart(e.id, guessPos))} className={small} title="Move to the start of this guess (or of the previous guess)">
              <FiChevronsLeft size="0.875rem" />
            </CardButton>
            <CardButton onClick={anchored(() => moveGuess(e.id, guessPos - 1))} className={small} title="Move one earlier">
              <FiChevronLeft size="0.875rem" />
            </CardButton>
          </div>
        )}
      </>}
      {e.role === 'none' && <>
        <CardButton onClick={anchored(() => setRole(e.id, 'example'))} className={toExample}><FiArrowUp size="0.75rem" /> Example</CardButton>
        <CardButton onClick={anchored(() => setRole(e.id, 'guess'))} className={toGuess}><FiArrowUp size="0.75rem" /> Guess</CardButton>
      </>}
    </div>
  );

  const empty = (text: string) => <p className="text-sm text-gray-500 text-center py-6">{text}</p>;
  const row = (list: Entry[], firstPos?: number) => (
    <div className="flex flex-wrap gap-x-3 gap-y-2">{list.map((e, i) => renderCard(e, firstPos === undefined ? undefined : firstPos + i))}</div>
  );

  const saveStatus = shouldSave ? 'Saving…' : savedId ? 'Saved to My puzzles' : 'Saves automatically once you start';

  return (
    <div className="w-full max-w-2xl mx-auto p-4 pb-16">
      <AppHeader onBack={onHome} showBackButton={true} />

      <div className="flex items-center justify-between gap-3 mb-1">
        <h2 className="text-2xl font-bold text-gray-900">{editing ? 'Edit puzzle' : 'Make a puzzle'}</h2>
        <button onClick={onViewPuzzles} className="px-3 py-1.5 text-sm font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100">
          My puzzles
        </button>
      </div>
      <p className="text-gray-600 mb-4">Invent a secret rule, pick slabs that show it off, and share the link with friends.</p>

      {loadError && (
        <div className="mb-4 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">{loadError}</div>
      )}

      {unfinished && !savedId && (
        <div className="mb-4 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
          <div>
            You were working on <strong>{unfinished.name}</strong>
            {puzzleStatus(unfinished) === 'stale' ? ', which has changes its link doesn’t include yet.' : ', a draft.'} Pick up where you left off?
          </div>
          <div className="mt-2.5 flex gap-2">
            <button
              onClick={() => navigate(`/create?edit=${encodeURIComponent(unfinished.id)}`)}
              className="px-3 py-1.5 rounded-lg bg-amber-500 text-white font-semibold hover:bg-amber-600"
            >
              Continue it
            </button>
            <button onClick={() => setUnfinished(undefined)} className="px-3 py-1.5 rounded-lg bg-white border border-amber-200 font-semibold hover:bg-amber-100">
              Start a new one
            </button>
          </div>
        </div>
      )}

      {isPrefilled && (
        <div className="mb-4 flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-blue-50 border border-blue-200 text-sm text-blue-900">
          <span>Prefilled with <strong>{PREFILL?.name}</strong> so you can try the builder.</span>
          <button
            onClick={() => {
              const blank = blankDraft();
              initialKeyRef.current = saveKey(blank);
              setDraft(blank); setIsPrefilled(false); setTestNote(null); poolUsedRef.current = new Set();
            }}
            className="flex-shrink-0 px-3 py-1.5 rounded-lg bg-white border border-blue-200 font-semibold hover:bg-blue-100"
          >
            Start blank
          </button>
        </div>
      )}

      <div className="space-y-4">
        <Card n={1} title="The rule">
          <div className="space-y-4">
            <div>
              <Label htmlFor="puzzle-name">Puzzle name</Label>
              <input id="puzzle-name" type="text" value={name} onChange={e => update({ name: e.target.value })} className={inputClass} placeholder="e.g. Raindrop" />
            </div>
            <div>
              <Label htmlFor="rule-description" hint="Players see this after they finish.">The rule, in words</Label>
              <textarea
                id="rule-description" rows={2} value={description} onChange={e => update({ description: e.target.value })} className={inputClass}
                placeholder="e.g. There must be a blue piece with exactly 2 cells."
              />
            </div>
            <div>
              <Label>Difficulty</Label>
              <div className="grid grid-cols-5 gap-1.5">
                {[1, 2, 3, 4, 5].map(d => (
                  <button
                    key={d}
                    onClick={() => update({ difficulty: d })}
                    className={`py-2 rounded-xl text-sm font-semibold transition-colors ${difficulty === d ? 'bg-blue-500 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
                  >
                    {DIFFICULTY_LABELS[d]}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </Card>

        <Card n={2} title="Rule code">
          <p className="text-sm text-gray-600 mb-3">
            The game judges slabs with a few lines of JavaScript. Not a coder? Copy the prompt (it includes your rule), paste it into any AI chat,
            and paste the code it writes below.
          </p>
          <button
            onClick={copyPrompt}
            className="mb-3 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gray-900 text-white text-sm font-semibold hover:bg-gray-800"
          >
            {promptCopied ? <FiCheck size="0.9375rem" /> : <FiCopy size="0.9375rem" />}
            {promptCopied ? 'Prompt copied' : 'Copy AI prompt'}
          </button>
          {promptNeedsRule && !description.trim() && (
            <p className="-mt-1 mb-3 text-sm text-amber-700">Write the rule in words above first. The prompt includes it.</p>
          )}
          <textarea
            id="evaluation-fn" rows={6} spellCheck={false} value={code} onChange={e => update({ code: e.target.value })}
            className={`${inputClass} font-mono text-sm`}
            placeholder={'// Return true if the slab follows the rule\nreturn Object.values(slab.groups).some(g => g.color === 5);'}
          />
          <div className="mt-2 text-sm" aria-live="polite">
            {ruleStatus === 'empty' && <span className="text-gray-500">Paste or write the rule's code above.</span>}
            {ruleStatus === 'checking' && <span className="text-gray-500">Checking…</span>}
            {ruleStatus === 'ok' && !problem && <span className="text-green-700 font-semibold flex items-center gap-1.5"><FiCheck /> The rule runs. Slabs below show its ★ / ✕.</span>}
            {problem && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-900">
                <div className="font-semibold flex items-start gap-1.5">
                  <FiAlertTriangle className="mt-0.5 flex-shrink-0" />
                  {typeof ruleStatus === 'object' ? "The rule doesn't run" : `The rule fails on ${failingCount} slab${failingCount === 1 ? '' : 's'} (marked ⚠ below)`}
                </div>
                <div className="mt-1 font-mono text-xs break-words">{problem.message}</div>
                {errorHint(problem.message, code) && <div className="mt-1.5">{errorHint(problem.message, code)}</div>}
                <button
                  onClick={copyFeedback}
                  className="mt-2.5 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white border border-red-200 text-red-900 font-semibold hover:bg-red-100"
                >
                  {feedbackCopied ? <FiCheck size="0.875rem" /> : <FiCopy size="0.875rem" />}
                  {feedbackCopied ? 'Copied. Paste it to your AI' : 'Copy a fix-it message for your AI'}
                </button>
              </div>
            )}
          </div>
        </Card>

        <Card n={3} title="Slabs">
          <p className="text-sm text-gray-600">Build a slab and press <strong>Evaluate Slab</strong>. It lands in Unused, below, with the rule's verdict.</p>
          <div className="-mx-4 sm:mx-0">
            <SlabMaker
              onCreate={addSlab}
              onEvaluate={async s => {
                if (ruleStatus !== 'ok') return false;
                const r = await executeCodeSafely(code, s);
                return r.success && r.result === true;
              }}
              colors={colors?.length ? colors : COLORS}
            />
          </div>

          <div ref={listRef} data-sound="list">
            <SlabSection
              title="Examples" count={examples.length} accent="bg-blue-500"
              description="Shown, already judged, when the puzzle starts. Include a ★ and an ✕."
            >
              {examples.length ? row(examples) : empty('Move slabs here with “Example”.')}
            </SlabSection>

            <SlabSection
              title="Guess slabs" count={guesses.length} accent="bg-orange-500"
              description="Hidden. To win, players judge them, a third per guess, in this order."
            >
              {guesses.length === 0 ? empty('Move slabs here with “Guess”.') : guesses.length < MIN_GUESS_POOL ? row(guesses, 0) : (
                <div className="space-y-4">
                  {batches.map((size, b) => {
                    const start = rowStarts[b];
                    return (
                      <div key={b}>
                        <div className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-2">Guess {b + 1} · {size} slab{size === 1 ? '' : 's'}</div>
                        {row(guesses.slice(start, start + size), start)}
                      </div>
                    );
                  })}
                  {guesses.length > FULL_GUESS_POOL && (
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-2">Never shown</div>
                      <div className="opacity-60">{row(guesses.slice(FULL_GUESS_POOL), FULL_GUESS_POOL)}</div>
                    </div>
                  )}
                </div>
              )}
            </SlabSection>

            <SlabSection
              title="Unused" count={unused.length} accent="bg-gray-400"
              description="Slabs you've built or added. Move the good ones up."
              action={
                <button
                  onClick={addTestSlabs}
                  disabled={ruleStatus !== 'ok' || isFindingTests}
                  title={ruleStatus === 'ok' ? 'Add test slabs from the official puzzles, half ★ and half ✕' : 'Add working rule code first'}
                  className="flex-shrink-0 px-3 py-1.5 rounded-lg text-sm font-semibold bg-white border border-gray-300 text-gray-800 hover:bg-gray-50 disabled:text-gray-400 disabled:cursor-not-allowed"
                >
                  {isFindingTests ? 'Finding…' : '+ Test slabs'}
                </button>
              }
            >
              {testNote && (
                <div className={`mb-2.5 px-3 py-2 rounded-lg text-sm ${testNote.startsWith('Added') ? 'bg-white text-gray-700' : 'bg-amber-50 text-amber-900 border border-amber-200'}`}>{testNote}</div>
              )}
              {unused.length ? row(unused) : empty(ruleStatus === 'ok' ? 'Build slabs above, or add test slabs: an even mix of ★ and ✕ from the official puzzles.' : 'Build slabs above. Once the rule code works, you can also add test slabs.')}
            </SlabSection>
          </div>
        </Card>

        <Card n={4} title="Save and share">
          <ul className="space-y-2 text-sm mb-4">
            <ChecklistItem ok={ready.name}>A name</ChecklistItem>
            <ChecklistItem ok={ready.rule}>Rule code that runs on every slab</ChecklistItem>
            <ChecklistItem ok={ready.examples}>
              At least 1 example <span className="text-gray-500">({examples.length} chosen{judged(examples) ? `: ${stars(examples)} ★, ${judged(examples) - stars(examples)} ✕` : ''})</span>
            </ChecklistItem>
            <ChecklistItem ok={ready.guesses}>
              At least {MIN_GUESS_POOL} guess slabs <span className="text-gray-500">
                ({guesses.length} chosen{ready.guesses ? `, so each guess shows ${batches.join(' / ')}` : ''}; {FULL_GUESS_POOL} recommended)
              </span>
            </ChecklistItem>
          </ul>

          {warnings.length > 0 && <div className="space-y-2 mb-4">{warnings.map((w, i) => <Warning key={i}>{w}</Warning>)}</div>}

          <div className="flex items-center justify-between gap-3 mb-3 px-3 py-2.5 rounded-xl bg-gray-50 text-sm">
            <div>
              <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-bold mr-2 ${
                !link ? 'bg-amber-100 text-amber-800' : linkCurrent ? 'bg-green-100 text-green-800' : 'bg-orange-100 text-orange-800'
              }`}>
                {!link ? 'Draft' : linkCurrent ? 'Linked' : 'Link out of date'}
              </span>
              <span className="text-gray-600">{saveStatus}</span>
            </div>
          </div>

          <button
            onClick={handleCreate}
            disabled={!canCreate || linkCurrent}
            className="w-full bg-blue-500 hover:bg-blue-600 disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-semibold py-3.5 rounded-xl shadow-sm"
          >
            {isCreating ? 'Checking the puzzle…' : linkCurrent ? 'Link is up to date' : link ? 'Create a new link with these changes' : 'Create puzzle link'}
          </button>
          <p className="mt-2 text-xs text-gray-500 text-center">Links already shared keep the version they were made from.</p>

          {createErrors.length > 0 && (
            <div className="mt-3 p-3 rounded-xl text-sm bg-red-50 text-red-800 border border-red-200">
              <div className="font-semibold mb-1">This isn't a playable puzzle yet:</div>
              <ul className="list-disc pl-5">{createErrors.map(err => <li key={err}>{err}</li>)}</ul>
            </div>
          )}
          {link && linkCurrent && (
            <div className="mt-3 space-y-3">
              <div className="p-3 rounded-xl text-sm bg-green-50 text-green-900 border border-green-200">
                <strong>Ready to share!</strong> The link <em>is</em> the puzzle: anyone with it can play.
              </div>
              <ShareButton onClick={() => sharePuzzleLink(link.url, name)} title="Share puzzle" ariaLabel="Share puzzle" size={20} variant="button" className="w-full" />
            </div>
          )}
        </Card>
      </div>

      {copyFallback && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[80vh] flex flex-col">
            <div className="p-4 border-b border-gray-200 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold">{copyFallback.title}</h3>
                <p className="text-sm text-gray-600">Copying didn't work here. Select the text and copy it yourself.</p>
              </div>
              <button onClick={() => setCopyFallback(null)} className="p-1 text-gray-500 hover:text-gray-800" aria-label="Close"><FiX size="1.375rem" /></button>
            </div>
            <textarea value={copyFallback.text} readOnly onFocus={e => e.currentTarget.select()} className="flex-1 m-4 min-h-[300px] p-3 border border-gray-300 rounded-xl font-mono text-sm resize-none" />
          </div>
        </div>
      )}
    </div>
  );
};

export default SlabPuzzleCreator;
