import React from 'react';
import { FiStar, FiX, FiArrowRight } from 'react-icons/fi';
import { SlabData } from './Slab';
import Slab from './Slab';
import '../slabAnimations.css';
import { sound } from '../lib/sound';

// Guesses per puzzle (matches SlabMaker's maxGuesses).
const MAX_GUESSES = 3;

type IndividualSlabGuesserProps = {
  currentSlab: SlabData;
  currentIndex: number;
  totalSlabs: number;
  correctCount: number;
  incorrectCount: number;
  onGuessSubmit: (isStar: boolean) => Promise<boolean>;
  onProceedToNext: () => Promise<void>;
  onWinNext: () => Promise<void>;
  colors: string[];
  colorblindMode: 'none' | 'icon' | 'number' | 'letter';
  getColorblindOverlay: (colorIndex: number) => string | null;
  levelAttempts: number;
};

const IndividualSlabGuesser: React.FC<IndividualSlabGuesserProps> = ({
  currentSlab,
  currentIndex,
  totalSlabs,
  correctCount,
  incorrectCount,
  onGuessSubmit,
  onProceedToNext,
  onWinNext,
  colors,
  colorblindMode,
  getColorblindOverlay,
  levelAttempts
}) => {
  const [selectedGuess, setSelectedGuess] = React.useState<'star' | 'not-star' | null>(null);
  const [guessSubmitted, setGuessSubmitted] = React.useState(false);
  // Whether the player's guess was right (not whether the slab has a star).
  const [guessResult, setGuessResult] = React.useState<boolean | null>(null);

  // Right/wrong for each slab answered this round, for the progress dots.
  // (If the screen is reopened mid-round, earlier answers show as plain dots.)
  const [history, setHistory] = React.useState<boolean[]>([]);
  React.useEffect(() => {
    if (currentIndex === 0) setHistory([]);
  }, [currentIndex]);

  // Reset selection when slab changes
  React.useEffect(() => {
    setSelectedGuess(null);
    setGuessSubmitted(false);
    setGuessResult(null);
  }, [currentSlab]);

  const handleGuessSelect = async (guess: 'star' | 'not-star') => {
    // If we're in the final results state, just close the session
    if (currentIndex >= totalSlabs) {
      await onWinNext();
      return;
    }
    
    // If already submitted, don't do anything (use the next button instead)
    if (guessSubmitted) {
      return;
    }
    
    // Immediately submit the guess and show result
    setSelectedGuess(guess);
    setGuessSubmitted(true);
    
    // Submit the guess and get the result
    const result = await onGuessSubmit(guess === 'star');
    setGuessResult(result);
    if (result) {
      // Climbs with each right answer in a row.
      let streak = 0;
      for (let i = currentIndex - 1; i >= 0 && history[i] === true; i--) streak++;
      sound.right(streak);
    } else {
      sound.wrong();
    }
    setHistory(prev => {
      const next = [...prev];
      next[currentIndex] = result;
      return next;
    });
  };

  // The round's last answer moves to the results: perfect or not.
  const prevIndexRef = React.useRef(currentIndex);
  React.useEffect(() => {
    if (prevIndexRef.current === totalSlabs - 1 && currentIndex >= totalSlabs) {
      if (correctCount === totalSlabs) sound.perfectRound(); else sound.missedRound();
    }
    prevIndexRef.current = currentIndex;
  }, [currentIndex, totalSlabs, correctCount]);

  const handleSubmit = async () => {
    sound.tap();
    // If we're in the final results state, just close the session
    if (currentIndex >= totalSlabs) {
      await onWinNext();
      return;
    }
    
    // If we have a submitted guess, proceed to next
    if (guessSubmitted) {
      await onProceedToNext();
    }
  };

  // In words, not ✓/✗: in this game ✕ means "no star", not "wrong".
  const scoreLabel = `${correctCount} right, ${incorrectCount} wrong`;
  const answered = guessSubmitted && guessResult !== null;
  // The truth about the slab, worked out from the guess and whether it was right.
  const slabIsStar = answered && ((selectedGuess === 'star') === guessResult);
  const guessAttemptNumber = levelAttempts + 1;

  return (
    <div className="p-4 w-full max-w-md md:max-w-2xl mx-auto" data-sound="guesser">
      {/* Which guess this is, and a dot per slab: green right, red wrong */}
      <div className="flex flex-col items-center gap-2 mb-5">
        <div className="text-xs md:text-base font-semibold uppercase tracking-wider text-gray-500">
          Guess {guessAttemptNumber} of {MAX_GUESSES}
        </div>
        <div className="flex items-center gap-2" role="img" aria-label={scoreLabel} title={scoreLabel}>
          {Array.from({ length: totalSlabs }, (_, i) => {
            const result = history[i];
            const done = i < currentIndex || (i === currentIndex && answered);
            const color = result === true ? 'bg-green-500'
              : result === false ? 'bg-red-500'
              : done ? 'bg-gray-400'
              : i === currentIndex ? 'bg-white ring-2 ring-blue-500'
              : 'bg-gray-200';
            return <span key={i} className={`w-2.5 h-2.5 md:w-3.5 md:h-3.5 rounded-full transition-colors ${color}`} />;
          })}
        </div>
      </div>

      {/* Current slab display or final results */}
      <div className="flex justify-center mb-2">
        {currentIndex >= totalSlabs ? (
          /* Final results panel */
          <div className={`w-48 h-48 md:w-96 md:h-96 flex items-center justify-center rounded-xl shadow-lg ${
            correctCount === totalSlabs 
              ? 'bg-yellow-500' 
              : 'bg-gray-500'
          }`}>
            <div className="text-center text-white">
              <div className="text-5xl md:text-7xl font-bold tabular-nums tracking-tight">
                {correctCount}<span className="text-white/70">/{totalSlabs}</span>
              </div>
              <div className="mt-1 text-sm md:text-lg font-semibold uppercase tracking-wider text-white/90">
                {correctCount === totalSlabs ? 'All right!' : 'Right'}
              </div>
            </div>
          </div>
        ) : (
          /* The slab never moves; a ring around it shows right (green) or wrong (red). */
          <div className="w-48 h-48 md:w-96 md:h-96 relative">
            <Slab 
              slab={currentSlab} 
              size="medium" 
              className="w-full h-full" 
              colors={colors}
              colorblindMode={colorblindMode}
              getColorblindOverlay={getColorblindOverlay}
            />
            {answered && (
              <>
                <div className={`guess-ring ${guessResult ? 'guess-ring-right' : 'guess-ring-wrong'}`} />
                {/* What the slab is: ★ or ✕, the same marks as the slab list */}
                <div
                  className="badge-in absolute -top-4 -right-4 pointer-events-none w-9 h-9 rounded-full flex items-center justify-center shadow-lg bg-white border-2 border-gray-200"
                  aria-hidden="true"
                >
                  {slabIsStar ? (
                    <FiStar size="1.25rem" className="fill-yellow-400 text-yellow-500" />
                  ) : (
                    <FiX size="1.25rem" className="text-gray-500" />
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Progress indicator below slab - only show when not in final results */}
      {currentIndex < totalSlabs && (
        <div className="flex flex-col items-center justify-center mt-5 mb-5 min-h-[4.5rem]" aria-live="polite">
          {answered ? (
            <>
              <div
                key={currentIndex}
                className={`px-5 py-1.5 rounded-full text-white text-lg md:text-2xl md:px-7 md:py-2 font-bold leading-tight shadow-sm ${
                  guessResult ? 'bg-green-500 verdict-right' : 'bg-red-500 verdict-wrong'
                }`}
              >
                {guessResult ? 'Right!' : 'Wrong'}
              </div>
              <div className="mt-2 text-base md:text-xl text-gray-700 flex items-center gap-1.5">
                {slabIsStar ? (
                  <>This slab gets a <FiStar size="1.0625rem" className="md:w-5 md:h-5 fill-yellow-400 text-yellow-500" aria-label="star" /></>
                ) : (
                  <>This slab gets no star</>
                )}
              </div>
            </>
          ) : (
            <p className="text-lg md:text-3xl font-semibold md:font-bold text-gray-800 flex items-center gap-1.5">
              Does this slab get a
              <span className="inline-flex items-center">
                <FiStar size="1.1875rem" className="md:w-8 md:h-8 fill-yellow-400 text-yellow-500" aria-label="star" />?
              </span>
            </p>
          )}
        </div>
      )}

      {/* Guess buttons and submit button inline */}
      {currentIndex >= totalSlabs ? (
        /* Final results state - only show next button */
        <div className="flex justify-center items-center mt-6 mb-6">
          <button
            className="w-12 h-12 md:w-16 md:h-16 md:[&_svg]:w-7 md:[&_svg]:h-7 rounded-full flex items-center justify-center transition-all bg-blue-500 text-white hover:bg-blue-600 hover:scale-105"
            onClick={handleSubmit}
            title="Continue"
          >
            <FiArrowRight size="1.25rem" />
          </button>
        </div>
      ) : (
        /* Normal state - show buttons based on state */
        <div className="flex justify-center items-center gap-4 mb-6">
          {!guessSubmitted ? (
            /* Show guess buttons when not submitted */
            <>
              {/* Not star button */}
              <button
                className={`w-16 h-16 md:w-24 md:h-24 md:[&_svg]:w-9 md:[&_svg]:h-9 rounded-full flex items-center justify-center transition-all ${
                  selectedGuess === 'not-star' 
                    ? 'bg-gray-300 border-4 border-gray-400 shadow-xl scale-110' 
                    : selectedGuess === 'star'
                      ? 'bg-gray-200 border-2 border-gray-300'
                      : 'bg-gray-100 border-2 border-gray-300 hover:border-gray-400 hover:bg-gray-200 hover:scale-105'
                }`}
                onClick={() => handleGuessSelect('not-star')}
                title="Guess: This is not a star"
              >
                <FiX 
                  size="1.5rem" 
                  className={selectedGuess === 'not-star' ? 'text-gray-800' : selectedGuess === 'star' ? 'text-gray-400' : 'text-gray-600'} 
                />
              </button>

              {/* Star button */}
              <button
                className={`w-16 h-16 md:w-24 md:h-24 md:[&_svg]:w-9 md:[&_svg]:h-9 rounded-full flex items-center justify-center transition-all ${
                  selectedGuess === 'star' 
                    ? 'bg-yellow-300 border-4 border-yellow-400 shadow-xl scale-110' 
                    : selectedGuess === 'not-star'
                      ? 'bg-gray-200 border-2 border-gray-300'
                      : 'bg-yellow-100 border-2 border-yellow-300 hover:border-yellow-400 hover:bg-yellow-200 hover:scale-105'
                }`}
                onClick={() => handleGuessSelect('star')}
                title="Guess: This is a star"
              >
                <FiStar 
                  size="1.5rem" 
                  className={selectedGuess === 'star' ? 'text-yellow-800 fill-yellow-800' : selectedGuess === 'not-star' ? 'text-gray-400' : 'text-yellow-600'} 
                />
              </button>
            </>
          ) : (
            /* The verdict is shown above; this just moves on. */
            <button
              className="w-16 h-16 md:w-24 md:h-24 md:[&_svg]:w-9 md:[&_svg]:h-9 rounded-full flex items-center justify-center transition-all bg-blue-500 text-white hover:bg-blue-600 hover:scale-105"
              onClick={handleSubmit}
              title="Proceed to next slab"
              autoFocus
            >
              <FiArrowRight size="1.5rem" />
            </button>
          )}
        </div>
      )}

    </div>
  );
};

export default IndividualSlabGuesser;
