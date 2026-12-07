// The puzzle builder. Four steps, top to bottom:
//   1. The rule in words (plus name and difficulty)
//   2. The rule as code (with a prompt to get an AI to write it)
//   3. Slabs: build them, then mark each as an Example (shown at the start)
//      or a Guess slab (hidden; players must judge them to win)
//   4. Publish: a checklist, warnings, and the share link
import React from 'react';
import { FiAlertTriangle, FiArrowDown, FiArrowLeft, FiArrowUp, FiCheck, FiCopy, FiStar, FiTrash2, FiX } from 'react-icons/fi';
import AppHeader from './AppHeader';
import { Puzzle, OFFICIAL_PUZZLES, DIFFICULTY_LABELS } from '../lib/puzzles';
import { createPuzzleLink } from '../lib/puzzleLink';
import { addMyPuzzle } from '../lib/myPuzzles';
import { FULL_GUESS_POOL, MIN_GUESS_POOL, guessBatchSizes } from '../lib/guessBatches';
import SlabMaker from './SlabMaker';
import SlabComponent, { SlabData, COLORS, createSlab, serializeSlab, deserializeSlab } from './Slab';
import { deepCopy, sharePuzzleLink } from '../utils';
import { executeCodeSafely } from '../utils/sandbox';
import { ShareButton } from './ShareButton';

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

type Role = 'none' | 'example' | 'guess';
interface Entry { id: number; slab: SlabData; role: Role }
// A rule's verdict on a slab, or the error it raised.
type Verdict = boolean | { error: string };

let nextEntryId = 1;
const entry = (slab: SlabData, role: Role = 'none'): Entry => ({ id: nextEntryId++, slab: deepCopy(slab), role });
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

// TEMPORARY: the builder opens prefilled with Paprika so the interface can be
// tried end to end. Remove (or set to null) to open blank.
const PREFILL = OFFICIAL_PUZZLES.find(p => p.name === 'Paprika') ?? null;

interface Draft {
  name: string;
  description: string;
  code: string;
  difficulty: number;
  entries: Entry[];
}

function blankDraft(puzzle: Puzzle): Draft {
  return {
    name: puzzle.name || '',
    description: puzzle.rule_description || '',
    code: puzzle.evaluate_fn || '',
    difficulty: puzzle.difficulty || 1,
    entries: [],
  };
}

function prefilledDraft(p: Puzzle): Draft {
  return {
    name: `${p.name} (copy)`,
    description: p.rule_description || '',
    code: p.evaluate_fn,
    difficulty: p.difficulty || 1,
    entries: [
      ...p.shown_examples.map(s => entry(deserializeSlab(s), 'example')),
      ...p.hidden_examples.map(s => entry(deserializeSlab(s), 'guess')),
    ],
  };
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
  if (typeof verdict === 'object') return <div className={`${base} border-red-300`} title={verdict.error}><FiAlertTriangle size={13} className="text-red-500" /></div>;
  return <div className={base}>{verdict ? <FiStar size={14} className="fill-yellow-400 text-yellow-500" /> : <FiX size={14} className="text-gray-500" />}</div>;
};

const CardButton: React.FC<{ onClick: () => void; className: string; children: React.ReactNode }> = ({ onClick, className, children }) => (
  <button onClick={onClick} className={`w-full px-1.5 py-1 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1 ${className}`}>
    {children}
  </button>
);

const SlabSection: React.FC<{ title: string; count: number; accent: string; description: React.ReactNode; action?: React.ReactNode; children: React.ReactNode }> = ({ title, count, accent, description, action, children }) => (
  <div className="mt-4">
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
      {ok && <FiCheck size={12} strokeWidth={3} />}
    </span>
    <span className={ok ? 'text-gray-700' : 'text-gray-900 font-medium'}>{children}</span>
  </li>
);

const Warning: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="flex gap-2.5 px-3 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
    <FiAlertTriangle className="flex-shrink-0 mt-0.5" size={16} />
    <div>{children}</div>
  </div>
);

// ---------------------------------------------------------------------------

type SlabPuzzleCreatorProps = {
  onHome: () => void;
  onViewPuzzles: () => void;
  puzzle: Puzzle;
};

const SlabPuzzleCreator: React.FC<SlabPuzzleCreatorProps> = ({ onHome, onViewPuzzles, puzzle }) => {
  const [draft, setDraft] = React.useState<Draft>(() =>
    PREFILL && !puzzle.evaluate_fn ? prefilledDraft(PREFILL) : blankDraft(puzzle)
  );
  const [isPrefilled, setIsPrefilled] = React.useState(() => !!PREFILL && !puzzle.evaluate_fn);
  const { name, description, code, difficulty, entries } = draft;
  const update = (patch: Partial<Draft>) => setDraft(d => ({ ...d, ...patch }));
  const setEntries = (fn: (e: Entry[]) => Entry[]) => setDraft(d => ({ ...d, entries: fn(d.entries) }));

  const [verdicts, setVerdicts] = React.useState<Map<string, Verdict>>(new Map());
  const [ruleStatus, setRuleStatus] = React.useState<'empty' | 'checking' | 'ok' | { error: string }>('empty');
  const [promptCopied, setPromptCopied] = React.useState(false);
  const [promptFallback, setPromptFallback] = React.useState<string | null>(null);
  // Test slabs from the official puzzles: which have been added, and the
  // current rule's verdict on each (cleared when the code changes).
  const poolUsedRef = React.useRef<Set<number>>(new Set());
  const poolVerdictsRef = React.useRef<{ code: string; verdicts: Map<number, boolean | null> }>({ code: '', verdicts: new Map() });
  const [isFindingTests, setIsFindingTests] = React.useState(false);
  const [testNote, setTestNote] = React.useState<string | null>(null);
  const [isCreating, setIsCreating] = React.useState(false);
  const [createErrors, setCreateErrors] = React.useState<string[]>([]);
  const [createdUrl, setCreatedUrl] = React.useState<string | null>(null);

  // Any edit makes a previously created link stale.
  React.useEffect(() => { setCreatedUrl(null); }, [draft]);

  // Check the rule (on a blank slab) and judge every slab whenever the code
  // changes, after a short pause in typing.
  const codeRef = React.useRef(code);
  codeRef.current = code;
  React.useEffect(() => {
    if (!code.trim()) { setRuleStatus('empty'); setVerdicts(new Map()); return; }
    setRuleStatus('checking');
    const timer = setTimeout(async () => {
      const probe = await executeCodeSafely(code, createSlab());
      if (codeRef.current !== code) return;
      setRuleStatus(probe.success ? 'ok' : { error: probe.error || 'The rule failed' });
      setVerdicts(new Map());
    }, 400);
    return () => clearTimeout(timer);
  }, [code]);

  // Judge slabs that don't have a verdict for the current code yet.
  React.useEffect(() => {
    if (ruleStatus !== 'ok') return;
    const missing = entries.filter(e => !verdicts.has(slabKey(e.slab)));
    if (missing.length === 0) return;
    let cancelled = false;
    (async () => {
      const found = new Map<string, Verdict>();
      for (const e of missing) {
        const r = await executeCodeSafely(code, e.slab);
        found.set(slabKey(e.slab), r.success ? r.result : { error: r.error || 'error' });
      }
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
    // New test slabs go first, so they're at the top of Unused.
    setEntries(prev => [
      ...picked.filter(i => !prev.some(e => lookKey(e.slab) === lookKey(TEST_SLAB_POOL[i]))).map(i => entry(TEST_SLAB_POOL[i])),
      ...prev,
    ]);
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

  const setRole = (id: number, role: Role) =>
    setEntries(prev => prev.map(e => (e.id === id ? { ...e, role } : e)));

  // Guess slabs are revealed in list order, so they can be moved earlier.
  const moveEarlier = (id: number) => setEntries(prev => {
    const guessIdx = prev.map((e, i) => (e.role === 'guess' ? i : -1)).filter(i => i >= 0);
    const pos = guessIdx.findIndex(i => prev[i].id === id);
    if (pos <= 0) return prev;
    const next = [...prev];
    const [a, b] = [guessIdx[pos - 1], guessIdx[pos]];
    [next[a], next[b]] = [next[b], next[a]];
    return next;
  });

  const removeEntry = (id: number) => setEntries(prev => prev.filter(e => e.id !== id));

  const copyPrompt = async () => {
    const text = `${RULE_CREATION_GUIDE} ${description.trim()}`;
    try {
      await navigator.clipboard.writeText(text);
      setPromptCopied(true);
      setTimeout(() => setPromptCopied(false), 2500);
    } catch {
      setPromptFallback(text);
    }
  };

  // --- What's ready, and what to warn about --------------------------------
  const examples = entries.filter(e => e.role === 'example');
  const guesses = entries.filter(e => e.role === 'guess');
  const usedGuesses = guesses.slice(0, FULL_GUESS_POOL);
  const batches = guessBatchSizes(guesses.length);
  const stars = (list: Entry[]) => list.filter(e => verdictOf(e.slab) === true).length;
  const judged = (list: Entry[]) => list.filter(e => typeof verdictOf(e.slab) === 'boolean').length;
  const erroring = entries.filter(e => typeof verdictOf(e.slab) === 'object' && (e.role !== 'none')).length;

  const ready = {
    name: name.trim().length > 0,
    rule: ruleStatus === 'ok',
    examples: examples.length >= 1,
    guesses: guesses.length >= MIN_GUESS_POOL,
  };
  const canCreate = ready.name && ready.rule && ready.examples && ready.guesses && erroring === 0 && !isCreating;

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

  const handleCreate = async () => {
    setIsCreating(true);
    try {
      const result = await createPuzzleLink({
        name: name.trim(),
        rule_description: description.trim() || undefined,
        difficulty,
        colors: puzzle.colors,
        evaluate_fn: code.trim(),
        shown_examples: examples.map(e => serializeSlab(e.slab)),
        hidden_examples: guesses.map(e => serializeSlab(e.slab)),
      });
      if (!result.ok) { setCreateErrors(result.errors); return; }
      setCreateErrors([]);
      setCreatedUrl(result.url);
      addMyPuzzle({
        id: result.puzzle.id,
        name: result.puzzle.name,
        difficulty: result.puzzle.difficulty ?? 1,
        url: result.url,
        shownCount: examples.length,
        hiddenCount: guesses.length,
        created_at: new Date().toISOString(),
      });
    } catch (error) {
      setCreateErrors([error instanceof Error ? error.message : 'Failed to create puzzle']);
    } finally {
      setIsCreating(false);
    }
  };

  // --- Slab list -------------------------------------------------------------
  const unused = entries.filter(e => e.role === 'none');
  const toExample = 'bg-blue-50 text-blue-700 hover:bg-blue-100';
  const toGuess = 'bg-orange-50 text-orange-700 hover:bg-orange-100';
  const aside = 'bg-white text-gray-600 hover:bg-gray-200';

  const renderCard = (e: Entry, guessNumber?: number) => (
    <div key={e.id} className="w-[92px] flex flex-col gap-1">
      <div className="relative w-[92px] h-[92px] mb-0.5">
        <SlabComponent slab={e.slab} size="small" className="w-full h-full" colors={puzzle.colors?.length ? puzzle.colors : COLORS} colorblindMode="none" getColorblindOverlay={() => null} />
        <div className="absolute -top-2 -right-2"><VerdictMark verdict={verdictOf(e.slab)} /></div>
        {guessNumber !== undefined && (
          <div className="absolute -top-2 -left-2 min-w-6 h-6 px-1.5 rounded-full bg-orange-500 text-white text-xs font-bold flex items-center justify-center shadow">{guessNumber}</div>
        )}
        {e.role === 'none' && (
          <button
            onClick={() => removeEntry(e.id)}
            className="absolute bottom-1 right-1 w-6 h-6 rounded-full bg-white/90 text-gray-600 shadow flex items-center justify-center opacity-70 hover:opacity-100"
            title="Delete slab"
            aria-label="Delete slab"
          >
            <FiTrash2 size={12} />
          </button>
        )}
      </div>
      {e.role === 'example' && <>
        <CardButton onClick={() => setRole(e.id, 'guess')} className={toGuess}><FiArrowDown size={12} /> Guess</CardButton>
        <CardButton onClick={() => setRole(e.id, 'none')} className={aside}>Set aside</CardButton>
      </>}
      {e.role === 'guess' && <>
        <CardButton onClick={() => setRole(e.id, 'example')} className={toExample}><FiArrowUp size={12} /> Example</CardButton>
        <CardButton onClick={() => setRole(e.id, 'none')} className={aside}>Set aside</CardButton>
        {guessNumber !== undefined && guessNumber > 1 && (
          <button onClick={() => moveEarlier(e.id)} className="text-xs text-gray-500 hover:text-gray-800 flex items-center justify-center gap-1">
            <FiArrowLeft size={12} /> Earlier
          </button>
        )}
      </>}
      {e.role === 'none' && <>
        <CardButton onClick={() => setRole(e.id, 'example')} className={toExample}><FiArrowUp size={12} /> Example</CardButton>
        <CardButton onClick={() => setRole(e.id, 'guess')} className={toGuess}><FiArrowUp size={12} /> Guess</CardButton>
      </>}
    </div>
  );

  const empty = (text: string) => <p className="text-sm text-gray-500 text-center py-6">{text}</p>;
  const row = (list: Entry[], number?: (i: number) => number) => (
    <div className="flex flex-wrap gap-x-3 gap-y-2">{list.map((e, i) => renderCard(e, number?.(i)))}</div>
  );

  return (
    <div className="w-full max-w-2xl mx-auto p-4 pb-16">
      <AppHeader onBack={onHome} showBackButton={true} />

      <div className="flex items-center justify-between gap-3 mb-1">
        <h2 className="text-2xl font-bold text-gray-900">Make a puzzle</h2>
        <button onClick={onViewPuzzles} className="px-3 py-1.5 text-sm font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100">
          My puzzles
        </button>
      </div>
      <p className="text-gray-600 mb-4">Invent a secret rule, pick slabs that show it off, and share the link with friends.</p>

      {isPrefilled && (
        <div className="mb-4 flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-blue-50 border border-blue-200 text-sm text-blue-900">
          <span>Prefilled with <strong>{PREFILL?.name}</strong> so you can try the builder.</span>
          <button
            onClick={() => { setDraft(blankDraft(puzzle)); setIsPrefilled(false); setTestNote(null); poolUsedRef.current = new Set(); }}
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
            disabled={!description.trim()}
            className="mb-3 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gray-900 text-white text-sm font-semibold hover:bg-gray-800 disabled:bg-gray-300 disabled:cursor-not-allowed"
            title={description.trim() ? undefined : 'Write the rule in words first'}
          >
            {promptCopied ? <FiCheck size={15} /> : <FiCopy size={15} />}
            {promptCopied ? 'Prompt copied' : 'Copy AI prompt'}
          </button>
          <textarea
            id="evaluation-fn" rows={6} spellCheck={false} value={code} onChange={e => update({ code: e.target.value })}
            className={`${inputClass} font-mono text-sm`}
            placeholder={'// Return true if the slab follows the rule\nreturn Object.values(slab.groups).some(g => g.color === 5);'}
          />
          <div className="mt-2 text-sm">
            {ruleStatus === 'empty' && <span className="text-gray-500">Paste or write the rule's code above.</span>}
            {ruleStatus === 'checking' && <span className="text-gray-500">Checking…</span>}
            {ruleStatus === 'ok' && <span className="text-green-700 font-semibold flex items-center gap-1.5"><FiCheck /> The rule runs. Slabs below show its ★ / ✕.</span>}
            {typeof ruleStatus === 'object' && <span className="text-red-600 font-medium flex items-start gap-1.5"><FiAlertTriangle className="mt-0.5 flex-shrink-0" /> {ruleStatus.error}</span>}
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
              colors={puzzle.colors?.length ? puzzle.colors : COLORS}
            />
          </div>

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
            {guesses.length === 0 ? empty('Move slabs here with “Guess”.') : guesses.length < MIN_GUESS_POOL ? row(guesses, i => i + 1) : (
              <div className="space-y-4">
                {batches.map((size, b) => {
                  const start = batches.slice(0, b).reduce((a, x) => a + x, 0);
                  return (
                    <div key={b}>
                      <div className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-2">Guess {b + 1} · {size} slab{size === 1 ? '' : 's'}</div>
                      {row(guesses.slice(start, start + size), i => start + i + 1)}
                    </div>
                  );
                })}
                {guesses.length > FULL_GUESS_POOL && (
                  <div className="opacity-60">
                    <div className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-2">Never shown</div>
                    {row(guesses.slice(FULL_GUESS_POOL), i => FULL_GUESS_POOL + i + 1)}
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
        </Card>

        <Card n={4} title="Publish">
          <ul className="space-y-2 text-sm mb-4">
            <ChecklistItem ok={ready.name}>A name</ChecklistItem>
            <ChecklistItem ok={ready.rule}>Rule code that runs</ChecklistItem>
            <ChecklistItem ok={ready.examples}>
              At least 1 example <span className="text-gray-500">({examples.length} chosen{judged(examples) ? `: ${stars(examples)} ★, ${judged(examples) - stars(examples)} ✕` : ''})</span>
            </ChecklistItem>
            <ChecklistItem ok={ready.guesses}>
              At least {MIN_GUESS_POOL} guess slabs <span className="text-gray-500">
                ({guesses.length} chosen{ready.guesses ? `, so each guess shows ${batches.join(' / ')}` : ''}; {FULL_GUESS_POOL} recommended)
              </span>
            </ChecklistItem>
            {erroring > 0 && <ChecklistItem ok={false}>The rule fails on {erroring} chosen slab{erroring === 1 ? '' : 's'} (marked ⚠)</ChecklistItem>}
          </ul>

          {warnings.length > 0 && <div className="space-y-2 mb-4">{warnings.map((w, i) => <Warning key={i}>{w}</Warning>)}</div>}

          <button
            onClick={handleCreate}
            disabled={!canCreate}
            className="w-full bg-blue-500 hover:bg-blue-600 disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-semibold py-3.5 rounded-xl shadow-sm"
          >
            {isCreating ? 'Checking the puzzle…' : 'Create puzzle link'}
          </button>

          {createErrors.length > 0 && (
            <div className="mt-3 p-3 rounded-xl text-sm bg-red-50 text-red-800 border border-red-200">
              <div className="font-semibold mb-1">This isn't a playable puzzle yet:</div>
              <ul className="list-disc pl-5">{createErrors.map(err => <li key={err}>{err}</li>)}</ul>
            </div>
          )}
          {createdUrl && (
            <div className="mt-3 space-y-3">
              <div className="p-3 rounded-xl text-sm bg-green-50 text-green-900 border border-green-200">
                <strong>Puzzle created!</strong> The link <em>is</em> the puzzle: anyone with it can play. It's also saved under My puzzles on this device.
              </div>
              <ShareButton onClick={() => sharePuzzleLink(createdUrl, name)} title="Share puzzle" ariaLabel="Share puzzle" size={20} variant="button" className="w-full" />
            </div>
          )}
        </Card>
      </div>

      {promptFallback && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[80vh] flex flex-col">
            <div className="p-4 border-b border-gray-200 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold">AI prompt</h3>
                <p className="text-sm text-gray-600">Copying didn't work here. Select the text and copy it yourself.</p>
              </div>
              <button onClick={() => setPromptFallback(null)} className="p-1 text-gray-500 hover:text-gray-800" aria-label="Close"><FiX size={22} /></button>
            </div>
            <textarea value={promptFallback} readOnly onFocus={e => e.currentTarget.select()} className="flex-1 m-4 min-h-[300px] p-3 border border-gray-300 rounded-xl font-mono text-sm resize-none" />
          </div>
        </div>
      )}
    </div>
  );
};

export default SlabPuzzleCreator;
