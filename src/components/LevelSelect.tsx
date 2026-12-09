import React from 'react';
import { FiAward, FiCheck } from 'react-icons/fi';
import { useNavigationType } from 'react-router';
import { DIFFICULTY_LABELS, OFFICIAL_PUZZLES, Puzzle } from '../lib/puzzles';
import { daysUntilReset, FAILED_RESET_DAYS, puzzleProgressService } from '../lib/puzzleProgress';
import AppHeader from './AppHeader';
import { maxGuessScore } from '../lib/guessBatches';
import DifficultyIndicator from './DifficultyIndicator';
import Slab, { COLORS, deserializeSlab, SlabData } from './Slab';
import { useNavigation } from '../utils/navigation';

// Thumbnails for each puzzle, built once: the puzzles are bundled, so the
// list can render complete on the first frame.
const THUMBNAILS: SlabData[][] = OFFICIAL_PUZZLES.map(p =>
  (p.shown_examples || []).slice(0, 2).map(s => ('grid' in s ? deserializeSlab(s) : s))
);

// Puzzles are already in play order (easiest first), so sections are runs of
// equal difficulty.
const SECTIONS: { difficulty: number; items: { puzzle: Puzzle; index: number }[] }[] = [];
OFFICIAL_PUZZLES.forEach((puzzle, index) => {
  const difficulty = puzzle.difficulty ?? 1;
  const last = SECTIONS[SECTIONS.length - 1];
  if (last && last.difficulty === difficulty) last.items.push({ puzzle, index });
  else SECTIONS.push({ difficulty, items: [{ puzzle, index }] });
});

const LevelSelect: React.FC = () => {
  const { goToPuzzleNumber, goHome } = useNavigation();
  const navigationType = useNavigationType();
  const nextRef = React.useRef<HTMLButtonElement>(null);

  const progressById = React.useMemo(
    () => new Map(puzzleProgressService.getAllProgressNow().map(p => [p.puzzle_id, p])),
    []
  );
  const solvedCount = OFFICIAL_PUZZLES.filter(p => (progressById.get(p.id)?.trophies ?? 0) > 0).length;
  // Failed puzzles are skipped until they reset.
  const nextIndex = OFFICIAL_PUZZLES.findIndex(p => {
    const progress = progressById.get(p.id);
    return !((progress?.trophies ?? 0) > 0) && daysUntilReset(progress) === null;
  });

  // Open at the next unsolved puzzle (going "back" restores the old position instead).
  React.useEffect(() => {
    if (navigationType !== 'POP' && nextIndex > 0) {
      nextRef.current?.scrollIntoView({ block: 'center' });
    }
  }, [navigationType, nextIndex]);

  return (
    <div className="w-full max-w-md md:max-w-4xl mx-auto p-4 pb-10 md:px-8">
      <AppHeader onBack={goHome} showBackButton={true} />

      <div className="mb-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-xl md:text-3xl font-bold text-gray-800">All puzzles</h2>
          <span className="text-sm md:text-lg text-gray-600">
            {solvedCount} of {OFFICIAL_PUZZLES.length} solved
          </span>
        </div>
        <div className="mt-2 h-1.5 md:h-2.5 rounded-full bg-gray-200 overflow-hidden">
          <div
            className="h-full bg-green-500 rounded-full transition-all"
            style={{ width: `${(solvedCount / OFFICIAL_PUZZLES.length) * 100}%` }}
          />
        </div>
      </div>

      <div className="space-y-6 md:space-y-10">
        {SECTIONS.map(section => {
          const sectionSolved = section.items.filter(({ puzzle }) => (progressById.get(puzzle.id)?.trophies ?? 0) > 0).length;
          return (
            <section key={section.difficulty}>
              <div className="flex items-center justify-between mb-2 px-1">
                <div className="flex items-center gap-2">
                  <h3 className="text-base md:text-2xl font-bold text-gray-800">
                    {DIFFICULTY_LABELS[section.difficulty] ?? `Level ${section.difficulty}`}
                  </h3>
                  <DifficultyIndicator difficulty={section.difficulty} size="small" />
                </div>
                <span className="text-sm md:text-lg text-gray-500 tabular-nums">
                  {sectionSolved}/{section.items.length}
                </span>
              </div>
              <div className="space-y-2 md:space-y-0 md:grid md:grid-cols-2 md:gap-4">
                {section.items.map(({ puzzle, index }) => {
                  const progress = progressById.get(puzzle.id);
                  const trophies = progress?.trophies ?? 0;
                  const isNext = index === nextIndex;
                  const attempts = progress?.attempts ?? 0;
                  const totalCorrect = progress?.total_correct;
                  const showScore = totalCorrect !== null && totalCorrect !== undefined && attempts > 0;
                  const resetInDays = daysUntilReset(progress);

                  return (
                    <button
                      key={puzzle.id}
                      ref={isNext ? nextRef : undefined}
                      onClick={() => goToPuzzleNumber(index + 1)}
                      className={`w-full px-4 py-3 md:px-5 md:py-4 rounded-xl md:rounded-2xl border-2 text-left transition-colors ${
                        isNext
                          ? 'border-blue-500 bg-blue-50 hover:bg-blue-100'
                          : 'border-gray-200 bg-white hover:bg-gray-50'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className={`w-10 md:w-12 text-right text-lg md:text-2xl font-bold tabular-nums ${isNext ? 'text-blue-600' : 'text-gray-400'}`}>
                          {index + 1}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold md:text-xl text-gray-900 truncate">{puzzle.name}</span>
                            {isNext && (
                              <span className="text-xs md:text-sm bg-blue-600 text-white px-2 md:px-2.5 py-0.5 rounded-full font-medium flex-shrink-0">
                                Up next
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex items-center gap-3 text-sm md:text-base text-gray-600 empty:hidden">
                            {trophies > 0 ? (
                              <span className="flex items-center gap-0.5 text-green-700">
                                <FiCheck size="0.875rem" className="text-yellow-500 fill-yellow-300 md:w-5 md:h-5" />
                                {Array.from({ length: trophies }, (_, i) => (
                                  <FiAward key={i} size="0.875rem" className="text-yellow-500 fill-yellow-300 md:w-5 md:h-5" />
                                ))}
                              </span>
                            ) : null}
                            {resetInDays !== null && (
                      <span
                        className="text-red-600 font-medium whitespace-nowrap"
                        title={`Failed puzzles reset ${FAILED_RESET_DAYS} days after the last guess`}
                      >
                        Failed · resets in {resetInDays}d
                      </span>
                    )}
                    {showScore && (
                              <span className="tabular-nums">{totalCorrect}/{maxGuessScore(puzzle.hidden_examples.length, attempts)}</span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          {THUMBNAILS[index].map((slab, i) => (
                            <div key={i} className="w-8 h-8 md:w-14 md:h-14">
                              <Slab
                                slab={slab}
                                size="small"
                                className="w-full h-full"
                                colors={puzzle.colors && puzzle.colors.length > 0 ? puzzle.colors : COLORS}
                                colorblindMode="none"
                                getColorblindOverlay={() => null}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};

export default LevelSelect;
