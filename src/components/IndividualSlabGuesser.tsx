import React from 'react';
import { FiStar, FiX, FiArrowRight } from 'react-icons/fi';
import { SlabData } from './Slab';
import Slab from './Slab';
import '../slabAnimations.css';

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
  };

  const handleSubmit = async () => {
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

  const progressText = `${currentIndex + 1} of ${totalSlabs}`;
  // Words, not ✓/✗: in this game ✕ means "no star", not "wrong".
  const scoreText = `${correctCount} right · ${incorrectCount} wrong`;
  const answered = guessSubmitted && guessResult !== null;
  // The truth about the slab, worked out from the guess and whether it was right.
  const slabIsStar = answered && ((selectedGuess === 'star') === guessResult);
  const guessAttemptNumber = levelAttempts + 1;

  return (
    <div className="p-4 w-full max-w-md mx-auto">
      {/* Guess attempt and score indicators */}
      <div className="flex justify-between items-center mb-4 text-sm text-gray-600">
        <span>Guess Attempt #{guessAttemptNumber}</span>
        <span>{scoreText}</span>
      </div>

      {/* Current slab display or final results */}
      <div className="flex justify-center mb-2">
        {currentIndex >= totalSlabs ? (
          /* Final results panel */
          <div className={`w-48 h-48 flex items-center justify-center rounded-lg shadow-lg ${
            correctCount === totalSlabs 
              ? 'bg-yellow-500' 
              : 'bg-gray-500'
          }`}>
            <div className="text-center">
              <div className="text-4xl font-bold text-white mb-2">
                {correctCount}/{totalSlabs}
              </div>
              <div className="text-lg text-white">
                Correct
              </div>
            </div>
          </div>
        ) : (
          /* The slab never moves; a ring around it shows right (green) or wrong (red). */
          <div className="w-48 h-48 relative">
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
                    <FiStar size={20} className="fill-yellow-400 text-yellow-500" />
                  ) : (
                    <FiX size={20} className="text-gray-500" />
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Progress indicator below slab - only show when not in final results */}
      {currentIndex < totalSlabs && (
        <div className="flex flex-col items-center mt-4 mb-5 min-h-[3.75rem]" aria-live="polite">
          {answered ? (
            <>
              <div
                key={currentIndex}
                className={`px-4 py-1 rounded-full text-white text-lg font-bold ${
                  guessResult ? 'bg-green-500 verdict-right' : 'bg-red-500 verdict-wrong'
                }`}
              >
                {guessResult ? 'Right!' : 'Wrong'}
              </div>
              <div className="mt-1.5 text-sm text-gray-700 flex items-center gap-1">
                {slabIsStar ? (
                  <>This slab gets a <FiStar size={14} className="fill-yellow-400 text-yellow-500" aria-label="star" /></>
                ) : (
                  <>This slab gets no star</>
                )}
              </div>
            </>
          ) : (
            <>
              <span className="text-sm text-gray-600">{progressText}</span>
              <span className="mt-1 text-sm text-gray-500">Does this slab get a star?</span>
            </>
          )}
        </div>
      )}

      {/* Guess buttons and submit button inline */}
      {currentIndex >= totalSlabs ? (
        /* Final results state - only show next button */
        <div className="flex justify-center items-center mb-6">
          <button
            className="w-12 h-12 rounded-full flex items-center justify-center transition-all bg-blue-500 text-white hover:bg-blue-600 hover:scale-105"
            onClick={handleSubmit}
            title="Continue"
          >
            <FiArrowRight size={20} />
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
                className={`w-16 h-16 rounded-full flex items-center justify-center transition-all ${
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
                  size={24} 
                  className={selectedGuess === 'not-star' ? 'text-gray-800' : selectedGuess === 'star' ? 'text-gray-400' : 'text-gray-600'} 
                />
              </button>

              {/* Star button */}
              <button
                className={`w-16 h-16 rounded-full flex items-center justify-center transition-all ${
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
                  size={24} 
                  className={selectedGuess === 'star' ? 'text-yellow-800 fill-yellow-800' : selectedGuess === 'not-star' ? 'text-gray-400' : 'text-yellow-600'} 
                />
              </button>
            </>
          ) : (
            /* The verdict is shown above; this just moves on. */
            <button
              className="w-16 h-16 rounded-full flex items-center justify-center transition-all bg-blue-500 text-white hover:bg-blue-600 hover:scale-105"
              onClick={handleSubmit}
              title="Proceed to next slab"
              autoFocus
            >
              <FiArrowRight size={24} />
            </button>
          )}
        </div>
      )}

    </div>
  );
};

export default IndividualSlabGuesser;
