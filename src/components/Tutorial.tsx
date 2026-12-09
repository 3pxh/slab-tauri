// The tutorial: a hands-on practice puzzle.
//
// New players tend to miss three ideas, so each gets its own step:
//   1. A hidden rule judges every slab (★ or ✕), and the job is to find it.
//   2. You learn the rule by building slabs and having them judged:
//      every judged slab is evidence that can rule ideas out.
//   3. Knowing isn't winning: you prove it by guessing 5 unseen slabs.
// The slab editor is taught first, with a checklist, so nobody gets stuck on it.
import React from 'react';
import { FiArrowLeft, FiArrowRight, FiCheck, FiLock, FiPlay, FiRotateCcw, FiStar, FiX } from 'react-icons/fi';
import { analytics } from '../utils/analytics';
import SlabComponent, { SlabData, COLORS, Group, areSlabsEqual } from './Slab';
import SlabMaker from './SlabMaker';
import IndividualSlabGuesser from './IndividualSlabGuesser';
import '../slabAnimations.css';
import SoundToggle from './SoundToggle';
import { sound } from '../lib/sound';

interface TutorialProps {
  onFirstPuzzle: () => void;
  onHome: () => void;
}

// ---------------------------------------------------------------------------
// The practice puzzle. Its rule ("has an orange piece") and the candidate
// ideas below are deliberately unlike the rules of the early real puzzles.

const ORANGE = 2;

// Build a slab from 6 rows of 6 characters. Each letter is one piece; '.' is
// a gray cell on its own. `colors` gives letters their color (default gray).
function makeSlab(rows: string[], colors: Record<string, number> = {}): SlabData {
  const ids = new Map<string, number>();
  const groups: Record<number, Group> = {};
  let nextId = 0;
  const cells = rows.map(row => row.split('').map(ch => {
    let id: number;
    if (ch === '.') {
      id = nextId++;
      groups[id] = { id, color: 0 };
    } else {
      if (!ids.has(ch)) {
        ids.set(ch, nextId);
        groups[nextId] = { id: nextId, color: colors[ch] ?? 0 };
        nextId++;
      }
      id = ids.get(ch)!;
    }
    return { groupId: id };
  }));
  return { cells, groups };
}

// Pieces actually on the slab, with their size and color.
function pieces(slab: SlabData): { size: number; color: number }[] {
  const sizes = new Map<number, number>();
  for (const row of slab.cells) for (const cell of row) sizes.set(cell.groupId, (sizes.get(cell.groupId) ?? 0) + 1);
  return [...sizes].map(([id, size]) => ({ size, color: slab.groups[id]?.color ?? 0 }));
}

const followsRule = (slab: SlabData) => pieces(slab).some(p => p.color === ORANGE);

// Ideas that all fit the two starting examples. Only one is the real rule;
// the player's own slabs rule the others out.
const IDEAS: { label: string; test: (slab: SlabData) => boolean }[] = [
  { label: 'It has a big piece (4+ cells)', test: s => pieces(s).some(p => p.size >= 4) },
  { label: 'It has an orange piece', test: followsRule },
  { label: 'It uses 2 or more colors (not counting gray)', test: s => new Set(pieces(s).map(p => p.color).filter(c => c !== 0)).size >= 2 },
];

const EXAMPLES: SlabData[] = [
  makeSlab(['oooo..', 'o.....', 'o..pp.', '......', '......', '......'], { o: ORANGE, p: 6 }),
  makeSlab(['......', '......', '......', '......', '......', '......']),
];

// The practice guess: each slab tells at least one wrong idea apart from the rule.
const GUESS_SLABS: SlabData[] = [
  makeSlab(['..yyy.', '..yyy.', 'oooo..', 'oo....', 'oo....', '......'], { o: ORANGE, y: 3 }),
  makeSlab(['bbb...', 'bbb...', 'bbb...', '...ggg', '...ggg', '...ggg'], { b: 5, g: 4 }),
  makeSlab(['......', '......', '...o..', '......', '......', '......'], { o: ORANGE }),
  makeSlab(['rr....', 'rr..yy', '....yy', '.pp...', '.pp...', '......'], { r: 1, y: 3, p: 6 }),
  makeSlab(['aaabbb', 'aaabbb', 'cccddd', 'cccddd', '......', '......']),
];

// ---------------------------------------------------------------------------
// Small pieces of UI

const Mark: React.FC<{ star: boolean; size?: number }> = ({ star, size = 18 }) => (
  <div
    className="w-7 h-7 rounded-full bg-white border-2 border-gray-200 shadow flex items-center justify-center"
    aria-label={star ? 'star' : 'no star'}
  >
    {star ? <FiStar size={`${(size - 2) / 16}rem`} className="fill-yellow-400 text-yellow-500" /> : <FiX size={`${(size - 2) / 16}rem`} className="text-gray-500" />}
  </div>
);

const JudgedSlab: React.FC<{ slab: SlabData; star: boolean; label?: string; size?: string }> = ({ slab, star, label, size = 'w-20 h-20' }) => (
  <div className="flex flex-col items-center gap-1">
    <div className={`relative ${size}`}>
      <SlabComponent slab={slab} size="small" className="w-full h-full" colors={COLORS} colorblindMode="none" getColorblindOverlay={() => null} />
      <div className="absolute -top-2.5 -right-2.5"><Mark star={star} /></div>
    </div>
    {label && <div className="text-xs text-gray-500">{label}</div>}
  </div>
);

const Star: React.FC<{ size?: number }> = ({ size = 16 }) => (
  <FiStar size={`${size / 16}rem`} className="inline fill-yellow-400 text-yellow-500 -mt-0.5" aria-label="star" />
);
const Cross: React.FC<{ size?: number }> = ({ size = 16 }) => (
  <FiX size={`${size / 16}rem`} className="inline text-gray-500 -mt-0.5" aria-label="X" />
);

const Check: React.FC<{ done: boolean; children: React.ReactNode }> = ({ done, children }) => (
  <li className="flex items-start gap-3">
    <span
      className={`mt-0.5 w-6 h-6 rounded-full flex-shrink-0 flex items-center justify-center border-2 transition-colors ${
        done ? 'bg-green-500 border-green-500 text-white' : 'border-gray-300 text-transparent'
      }`}
    >
      <FiCheck size="0.875rem" strokeWidth={3} />
    </span>
    <span className={`text-base leading-snug ${done ? 'text-gray-400 line-through' : 'text-gray-800'}`}>{children}</span>
  </li>
);

// ---------------------------------------------------------------------------
// Steps

const IntroStep: React.FC = () => (
  <>
    <StepHeading kicker="How Slab works">Every puzzle hides a rule</StepHeading>
    <p className="tutorial-body">
      A secret rule looks at any slab and gives it a <Star /> if it follows the rule, or an <Cross /> if it doesn't.
    </p>
    <div className="my-6 flex flex-col gap-4">
      {[{ slab: EXAMPLES[0], star: true }, { slab: EXAMPLES[1], star: false }].map(({ slab, star }, i) => (
        <div key={i} className="flex items-center justify-center gap-3">
          <div className="w-20 h-20">
            <SlabComponent slab={slab} size="small" className="w-full h-full" colors={COLORS} colorblindMode="none" getColorblindOverlay={() => null} />
          </div>
          <FiArrowRight className="text-gray-400" size="1.25rem" />
          <div className="px-3 py-2 rounded-xl bg-gray-800 text-white text-sm font-semibold flex items-center gap-1.5">
            <FiLock size="0.875rem" /> Secret rule
          </div>
          <FiArrowRight className="text-gray-400" size="1.25rem" />
          <Mark star={star} size={20} />
        </div>
      ))}
    </div>
    <p className="tutorial-body">
      Your goal is to <strong>work out the rule</strong>, then <strong>prove it</strong>. Every puzzle has a different rule.
      This tutorial walks you through a practice puzzle.
    </p>
  </>
);

interface BuildProgress { joined: boolean; painted: boolean; split: boolean }

const BuildStep: React.FC<{ progress: BuildProgress; onProgress: (p: BuildProgress) => void }> = ({ progress, onProgress }) => {
  // A count, not the slab: the editor may reuse its cell arrays between edits.
  const prevCountRef = React.useRef<number | null>(null);
  const progressRef = React.useRef(progress);
  progressRef.current = progress;

  const handleChange = React.useCallback((slab: SlabData) => {
    const now = pieces(slab);
    const prevCount = prevCountRef.current;
    prevCountRef.current = now.length;
    const next = { ...progressRef.current };
    if (now.some(p => p.size >= 3)) next.joined = true;
    if (now.some(p => p.color !== 0)) next.painted = true;
    // A double-tap breaks a piece apart, so the piece count goes up.
    if (prevCount !== null && next.joined && now.length > prevCount) next.split = true;
    const p = progressRef.current;
    if (next.joined !== p.joined || next.painted !== p.painted || next.split !== p.split) {
      // Let the move's own sound land first.
      setTimeout(() => sound.check(), 180);
      onProgress(next);
    }
  }, [onProgress]);

  const allDone = progress.joined && progress.painted && progress.split;
  return (
    <>
      <StepHeading kicker="Step 1 · The tools">Build a slab</StepHeading>
      <p className="tutorial-body">
        A slab is a 6×6 grid split into colored pieces. You'll build your own to test ideas. Try each move:
      </p>
      <ul className="mt-4 space-y-2.5">
        <Check done={progress.joined}><strong>Join:</strong> drag across a few cells to make them one piece</Check>
        <Check done={progress.painted}><strong>Paint:</strong> tap a color below, then tap a piece</Check>
        <Check done={progress.split}><strong>Split:</strong> double-tap a piece to break it back into cells</Check>
      </ul>
      <div className="-mx-4 mt-1">
        <SlabMaker onCreate={() => {}} colors={COLORS} colorblindMode="none" hideControls onChange={handleChange} />
      </div>
      <p className={`text-sm text-center ${allDone ? 'text-green-700 font-semibold' : 'text-gray-500'}`}>
        {allDone ? "That's everything. You can build any slab now!" : <>Made a mess? <FiRotateCcw className="inline -mt-0.5" size="0.8125rem" /> undoes and the button on the right starts over.</>}
      </p>
    </>
  );
};

const PuzzleStep: React.FC = () => (
  <>
    <StepHeading kicker="Step 2 · The puzzle">Start with the examples</StepHeading>
    <p className="tutorial-body">
      Each puzzle starts with a few slabs the rule has already judged. Here are this practice puzzle's:
    </p>
    <div className="my-5 flex justify-center gap-8">
      <JudgedSlab slab={EXAMPLES[0]} star label="follows the rule" size="w-24 h-24" />
      <JudgedSlab slab={EXAMPLES[1]} star={false} label="doesn't" size="w-24 h-24" />
    </div>
    <p className="tutorial-body">What's the rule? Lots of ideas fit these two examples:</p>
    <ul className="mt-3 space-y-2">
      {IDEAS.map(idea => (
        <li key={idea.label} className="px-4 py-2.5 rounded-xl bg-gray-100 text-gray-800">“{idea.label}”</li>
      ))}
    </ul>
    <p className="tutorial-body mt-4">
      These examples can't tell those ideas apart. To find out which one is right, <strong>you need more evidence, and you make it yourself</strong>.
    </p>
  </>
);

interface Judged { slab: SlabData; star: boolean }

const ExperimentStep: React.FC<{ judged: Judged[]; onJudged: (j: Judged[]) => void }> = ({ judged, onJudged }) => {
  const evidence: Judged[] = [
    { slab: EXAMPLES[0], star: true },
    { slab: EXAMPLES[1], star: false },
    ...judged,
  ];
  // For each idea, the first of the player's slabs that contradicts it.
  const ruledOutBy = IDEAS.map(idea => {
    const i = judged.findIndex(j => idea.test(j.slab) !== j.star);
    return i < 0 ? null : i + 1;
  });
  const remaining = ruledOutBy.filter(r => r === null).length;
  const last = judged[judged.length - 1];
  const lastTaughtNothing = last && ruledOutBy.every(r => r !== judged.length) && remaining > 1;

  let hint: React.ReactNode;
  if (remaining === 1) {
    hint = <><strong>Only one idea is left.</strong> You've probably found the rule. Next, prove it.</>;
  } else if (judged.length === 0) {
    hint = <>Build a slab that the ideas disagree about. <strong>Then press Evaluate Slab</strong> and see what the rule says.</>;
  } else if (lastTaughtNothing) {
    hint = <>Every idea agreed about that slab, so it couldn't rule anything out. Try one the ideas disagree on.{' '}
      {ruledOutBy[0] === null ? 'What about a big piece with no orange?' : 'What about a slab with just one color?'}</>;
  } else {
    hint = <>Nice, that slab ruled an idea out. Keep going!</>;
  }

  const onCreate = (slab: SlabData) => {
    if (judged.some(j => areSlabsEqual(j.slab, slab))) return;
    const next = [...judged, { slab: JSON.parse(JSON.stringify(slab)), star: followsRule(slab) }];
    const alive = (list: Judged[]) => IDEAS.filter(idea => !list.some(j => idea.test(j.slab) !== j.star)).length;
    const before = alive(judged);
    const after = alive(next);
    if (after < before) {
      // After the verdict sound: strike the idea out, and celebrate if one is left.
      setTimeout(() => sound.strike(), 450);
      setTimeout(() => (after === 1 ? sound.success() : sound.check()), 560);
    }
    onJudged(next);
  };

  return (
    <>
      <StepHeading kicker="Step 3 · Experiment">Test your ideas</StepHeading>
      <p className="tutorial-body">
        Build a slab and press <strong>Evaluate Slab</strong>. The rule judges it, and you can do this as often as you like.
        Each answer is evidence that can rule ideas out.
      </p>

      <ul className="mt-4 space-y-2" aria-live="polite">
        {IDEAS.map((idea, i) => {
          const by = ruledOutBy[i];
          return (
            <li
              key={idea.label}
              className={`px-4 py-2.5 rounded-xl flex items-center justify-between gap-3 transition-colors ${
                by === null ? 'bg-blue-50 text-gray-900' : 'bg-gray-100 text-gray-400'
              }`}
            >
              <span className={by === null ? '' : 'line-through'}>“{idea.label}”</span>
              <span className="text-xs font-semibold whitespace-nowrap">
                {by === null ? <span className="text-blue-600">still possible</span> : `ruled out by #${by}`}
              </span>
            </li>
          );
        })}
      </ul>

      <div className={`mt-3 px-4 py-3 rounded-xl text-sm leading-snug ${remaining === 1 ? 'bg-green-50 text-green-800' : 'bg-yellow-50 text-yellow-900'}`}>
        {hint}
      </div>

      <div className="-mx-4">
        <SlabMaker onCreate={onCreate} onEvaluate={async s => followsRule(s)} colors={COLORS} colorblindMode="none" />
      </div>

      <div className="mt-2 p-3 bg-gray-200 rounded-xl">
        <div className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-3 px-1">Judged slabs</div>
        <div className="flex flex-wrap gap-4 justify-center">
          {evidence.map((j, i) => (
            <JudgedSlab key={i} slab={j.slab} star={j.star} size="w-16 h-16" label={i < 2 ? 'example' : `#${i - 1}`} />
          ))}
        </div>
      </div>
    </>
  );
};

type GuessPhase = 'intro' | 'guessing' | 'won' | 'missed';

// What the player has learned so far, kept in view while they guess: the rule,
// the ideas it beat, and every judged slab.
const WhatYouKnow: React.FC<{ judged: Judged[] }> = ({ judged }) => {
  const evidence: Judged[] = [{ slab: EXAMPLES[0], star: true }, { slab: EXAMPLES[1], star: false }, ...judged];
  const wrongIdeas = IDEAS.filter(idea => idea.test !== followsRule);
  return (
    <div className="mt-4 p-3 rounded-2xl bg-blue-50 border border-blue-100">
      <div className="text-xs font-semibold uppercase tracking-wider text-blue-600 px-1">What you found</div>
      <div className="mt-1.5 px-1 text-lg font-bold text-gray-900 flex items-center gap-2">
        <Star size={18} /> if <span className="text-orange-600">it has an orange piece</span>
      </div>
      <div className="mt-1 px-1 text-sm text-gray-500 leading-snug">
        Ruled out: {wrongIdeas.map((idea, i) => (
          <React.Fragment key={idea.label}>{i > 0 && ' · '}<span className="line-through">{idea.label}</span></React.Fragment>
        ))}
      </div>
      <div className="mt-3 flex gap-3 overflow-x-auto pb-1 px-1 pt-2">
        {evidence.map((j, i) => (
          <div key={i} className="flex-shrink-0"><JudgedSlab slab={j.slab} star={j.star} size="w-12 h-12" /></div>
        ))}
      </div>
    </div>
  );
};

const GuessStep: React.FC<{ phase: GuessPhase; setPhase: (p: GuessPhase) => void; judged: Judged[] }> = ({ phase, setPhase, judged }) => {
  const [index, setIndex] = React.useState(0);
  const [right, setRight] = React.useState(0);
  const [wrong, setWrong] = React.useState(0);

  const start = () => {
    setIndex(0); setRight(0); setWrong(0);
    setPhase('guessing');
  };

  return (
    <>
      <StepHeading kicker="Step 4 · Win">Prove it with a guess</StepHeading>
      {phase !== 'guessing' && (
        <>
          <p className="tutorial-body">
            Finding the rule isn't the win. <strong>Guessing is.</strong> When you're sure, press <strong>Guess</strong>: you'll see
            5 slabs you haven't seen before, and you say whether each gets a <Star /> or an <Cross />.
          </p>
          <ul className="mt-4 space-y-2 text-gray-800">
            <li className="flex gap-3"><span className="font-bold text-blue-600">✓</span> Get all 5 right and you've solved the puzzle.</li>
            <li className="flex gap-3"><span className="font-bold text-blue-600">✓</span> You have 3 guesses per puzzle. Miss one and you can build more slabs before trying again.</li>
            <li className="flex gap-3"><span className="font-bold text-blue-600">✓</span> While a guess is in progress, you can't build slabs.</li>
          </ul>
        </>
      )}

      <WhatYouKnow judged={judged} />

      {phase === 'intro' && (
        <div className="mt-6 flex flex-col items-center gap-2">
          <button
            data-sound="guess"
            onClick={() => { sound.guessStart(); start(); }}
            className="px-8 py-3 rounded-xl bg-yellow-500 hover:bg-yellow-600 text-white font-semibold text-lg shadow-md flex items-center gap-2"
          >
            <FiPlay size="1.125rem" /> Try a practice guess
          </button>
        </div>
      )}

      {phase === 'guessing' && (
        <div className="-mx-4 mt-2">
          <IndividualSlabGuesser
            currentSlab={GUESS_SLABS[index]}
            currentIndex={index}
            totalSlabs={GUESS_SLABS.length}
            correctCount={right}
            incorrectCount={wrong}
            onGuessSubmit={async isStar => {
              const ok = isStar === followsRule(GUESS_SLABS[index]);
              if (ok) setRight(r => r + 1); else setWrong(w => w + 1);
              return ok;
            }}
            onProceedToNext={async () => setIndex(i => i + 1)}
            onWinNext={async () => {
              const won = right === GUESS_SLABS.length;
              if (won) sound.win();
              setPhase(won ? 'won' : 'missed');
            }}
            colors={COLORS}
            colorblindMode="none"
            getColorblindOverlay={() => null}
            levelAttempts={0}
          />
        </div>
      )}

      {phase === 'won' && (
        <div className="mt-6 p-5 rounded-2xl bg-yellow-50 border border-yellow-200 text-center">
          <div className="text-2xl font-bold text-gray-900">You solved it!</div>
          <p className="mt-1 text-gray-700">All 5 right. In a real puzzle, that earns a badge.</p>
        </div>
      )}

      {phase === 'missed' && (
        <div className="mt-6 p-5 rounded-2xl bg-gray-100 text-center">
          <div className="text-xl font-bold text-gray-900">{right} of 5 right. Close!</div>
          <p className="mt-1 text-gray-700">
            In a real puzzle that would use up one of your 3 guesses. Look for orange, then try again.
          </p>
          <button data-sound="guess" onClick={() => { sound.guessStart(); start(); }} className="mt-4 px-6 py-2.5 rounded-xl bg-yellow-500 hover:bg-yellow-600 text-white font-semibold">
            Try again
          </button>
        </div>
      )}
    </>
  );
};

const ReadyStep: React.FC = () => (
  <>
    <StepHeading kicker="You're ready">That's the whole game</StepHeading>
    <ol className="mt-4 space-y-4">
      {[
        ['Look at the examples.', 'Think of ideas that could explain them.'],
        ['Build slabs and evaluate them.', 'Each answer can rule ideas out. Evaluating is free, so do it a lot.'],
        ["Guess when you're sure.", 'Get all 5 right to win. You have 3 guesses, and each perfect guess earns a badge.'],
      ].map(([lead, rest], i) => (
        <li key={i} className="flex gap-4 items-start">
          <span className="w-8 h-8 rounded-full bg-blue-500 text-white font-bold flex items-center justify-center flex-shrink-0">{i + 1}</span>
          <span className="text-base text-gray-700 leading-snug pt-1"><strong className="text-gray-900">{lead}</strong> {rest}</span>
        </li>
      ))}
    </ol>
    <p className="tutorial-body mt-6">
      Real rules can be about anything: colors, sizes, shapes, where pieces touch. Puzzle #1 is a gentle start.
    </p>
  </>
);

const StepHeading: React.FC<{ kicker: string; children: React.ReactNode }> = ({ kicker, children }) => (
  <div className="mb-3">
    <div className="text-xs font-semibold uppercase tracking-wider text-blue-600">{kicker}</div>
    <h2 className="mt-1 text-3xl font-bold text-gray-900 leading-tight">{children}</h2>
  </div>
);

// ---------------------------------------------------------------------------

const STEP_COUNT = 6;

const Tutorial: React.FC<TutorialProps> = ({ onFirstPuzzle, onHome }) => {
  const [step, setStep] = React.useState(0);
  const [build, setBuild] = React.useState<BuildProgress>({ joined: false, painted: false, split: false });
  const [judged, setJudged] = React.useState<Judged[]>([]);
  const [guessPhase, setGuessPhase] = React.useState<GuessPhase>('intro');

  React.useEffect(() => {
    analytics.tutorialStarted();
  }, []);

  // Start each step at the top (the page scrolls in #root).
  React.useEffect(() => {
    document.getElementById('root')?.scrollTo({ top: 0 });
  }, [step]);

  // Most interactive steps aren't required (Next reads "Skip" until they're
  // done), but the practice guess is: guessing is how every puzzle is won.
  const ideasLeft = IDEAS.filter(idea => !judged.some(j => idea.test(j.slab) !== j.star)).length;
  const stepDone = [
    true,
    build.joined && build.painted && build.split,
    true,
    ideasLeft === 1,
    guessPhase === 'won',
    true,
  ][step];
  const isLast = step === STEP_COUNT - 1;
  const locked = step === 4 && !stepDone;
  const hideNav = step === 4 && guessPhase === 'guessing';

  const next = () => {
    sound.page(true);
    if (isLast) {
      analytics.tutorialCompleted();
      onFirstPuzzle();
    } else {
      setStep(s => s + 1);
    }
  };

  return (
    <div className="w-full max-w-md md:max-w-2xl mx-auto min-h-full flex flex-col">
      <div className="flex items-center justify-between px-4 pt-4">
        <button onClick={onHome} className="p-2 -ml-2 rounded-lg text-gray-600 hover:bg-gray-100" aria-label="Leave tutorial">
          <FiX size="1.375rem" />
        </button>
        <div className="flex gap-1.5" aria-label={`Step ${step + 1} of ${STEP_COUNT}`}>
          {Array.from({ length: STEP_COUNT }, (_, i) => (
            <span key={i} className={`h-1.5 rounded-full transition-all ${i === step ? 'w-6 bg-blue-500' : i < step ? 'w-3 bg-blue-300' : 'w-3 bg-gray-200'}`} />
          ))}
        </div>
        <SoundToggle className="-mr-2" />
      </div>

      <div key={step} className="tutorial-step flex-1 px-4 pt-4 pb-6">
        {step === 0 && <IntroStep />}
        {step === 1 && <BuildStep progress={build} onProgress={setBuild} />}
        {step === 2 && <PuzzleStep />}
        {step === 3 && <ExperimentStep judged={judged} onJudged={setJudged} />}
        {step === 4 && <GuessStep phase={guessPhase} setPhase={setGuessPhase} judged={judged} />}
        {step === 5 && <ReadyStep />}
      </div>

      {!hideNav && (
        <div className="sticky bottom-0 bg-white/95 backdrop-blur border-t border-gray-100 px-4 py-3 flex gap-3" data-sound="nav">
          <button
            onClick={() => { sound.page(false); if (step === 0) onHome(); else setStep(s => s - 1); }}
            className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl py-3.5 font-semibold flex items-center justify-center gap-2"
          >
            <FiArrowLeft size="1.125rem" /> Back
          </button>
          <button
            onClick={next}
            disabled={locked}
            className={`flex-1 rounded-xl py-3.5 font-semibold flex items-center justify-center gap-2 transition-colors ${
              stepDone ? 'bg-blue-500 hover:bg-blue-600 text-white shadow-md'
                : locked ? 'bg-gray-50 border-2 border-gray-100 text-gray-400 cursor-not-allowed'
                : 'bg-white border-2 border-gray-200 text-gray-500 hover:bg-gray-50'
            }`}
          >
            {locked ? <><FiLock size="1rem" /> Win the guess first</> : <>{isLast ? 'Play puzzle #1' : stepDone ? 'Next' : 'Skip'} <FiArrowRight size="1.125rem" /></>}
          </button>
        </div>
      )}
    </div>
  );
};

export default Tutorial;
