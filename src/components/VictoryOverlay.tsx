import React from 'react';
import { FiAward, FiEye, FiArrowRight, FiArchive, FiX } from 'react-icons/fi';
import { maxGuessScore } from '../lib/guessBatches';
import { sound } from '../lib/sound';

type VictoryOverlayProps = {
  isOpen: boolean;
  onKeepPlaying: () => void;
  onRevealRule: () => void;
  onNextPuzzle: () => void;
  onGoToArchive: () => void;
  remainingGuesses: number;
  puzzleName: string;
  ruleDescription: string;
  hasNextPuzzle: boolean;
  solvedPuzzlesCount?: number;
  slabsCount?: number;
  hasWon?: boolean;
  totalCorrect?: number | null;
  attempts?: number;
  // Days until a failed puzzle resets (null when it isn't failed).
  resetInDays?: number | null;
  // How many hidden slabs the puzzle has (sets how many each guess shows).
  hiddenCount?: number;
};

const VictoryOverlay: React.FC<VictoryOverlayProps> = ({
  isOpen,
  onKeepPlaying,
  onRevealRule,
  onNextPuzzle,
  onGoToArchive,
  remainingGuesses,
  puzzleName,
  ruleDescription,
  hasNextPuzzle,
  solvedPuzzlesCount,
  slabsCount,
  hasWon = false,
  totalCorrect = null,
  attempts = 0,
  resetInDays = null,
  hiddenCount = 15
}) => {
  const [showRule, setShowRule] = React.useState(false);

  if (!isOpen) return null;

  const hasRemainingGuesses = remainingGuesses > 0;
  const didNotWin = !hasWon && remainingGuesses === 0;
  const maxPossible = maxGuessScore(hiddenCount, attempts);

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md md:max-w-xl w-full p-8 md:p-12 text-center animate-in fade-in-0 zoom-in-95 duration-300 relative">
        {/* Close Button */}
        <button
          onClick={onKeepPlaying}
          className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 transition-colors duration-200 p-1"
          aria-label="Close"
        >
          <FiX size="1.5rem" />
        </button>

        {hasRemainingGuesses ? (
          /* Content when there are remaining guesses */
          <>
            {/* Celebration Animation */}
            <div className="mb-6">
              <div className="flex justify-center mb-4">
                <div className="relative">
                  <FiAward className="text-yellow-500 fill-yellow-300" size="4rem" />
                  {/* Celebration particles */}
                  <div className="absolute -top-2 -right-2 w-3 h-3 bg-yellow-400 rounded-full animate-bounce" style={{ animationDelay: '0.1s' }}></div>
                  <div className="absolute -top-1 -left-2 w-2 h-2 bg-yellow-300 rounded-full animate-bounce" style={{ animationDelay: '0.3s' }}></div>
                  <div className="absolute -bottom-1 -right-1 w-2 h-2 bg-yellow-400 rounded-full animate-bounce" style={{ animationDelay: '0.5s' }}></div>
                </div>
              </div>
              <h1 className="text-3xl md:text-4xl font-bold text-gray-800 mb-4">
                You got a victory badge!
              </h1>
              <p className="text-lg md:text-xl text-gray-600 mb-6">
                You have {remainingGuesses} more guess{remainingGuesses !== 1 ? 'es' : ''}. Each perfect round earns another badge.
              </p>
            </div>

            <div className="space-y-3">
              <button
                onClick={onKeepPlaying}
                className="w-full bg-green-500 hover:bg-green-600 text-white font-semibold py-3 md:py-4 px-6 md:text-lg rounded-lg md:rounded-xl transition-colors duration-200 flex items-center justify-center gap-2"
              >
                <FiArrowRight size="1.25rem" />
                Keep Guessing
              </button>
              <button
                data-sound="reveal"
                onClick={() => {
                  // Open straight onto the rule once the overlay switches to the solved view.
                  sound.reveal();
                  setShowRule(true);
                  onRevealRule();
                }}
                className="w-full border-2 border-blue-500 text-blue-600 hover:bg-blue-50 font-semibold py-3 md:py-4 px-6 md:text-lg rounded-lg md:rounded-xl transition-colors duration-200 flex items-center justify-center gap-2"
              >
                <FiEye size="1.25rem" />
                Reveal the Rule
              </button>
              <p className="text-sm md:text-base text-gray-500">
                Revealing the rule ends the puzzle. No more badges.
              </p>
            </div>
          </>
        ) : didNotWin ? (
          /* Content when they didn't win and have no remaining guesses */
          <>
            <div className="mb-6">
              <h1 className="text-3xl md:text-4xl font-bold text-gray-800 mb-4">Better luck next time</h1>
              <p className="text-lg md:text-xl text-gray-600 mb-4">
                You've used all your guesses for {puzzleName}
              </p>
              {totalCorrect !== null && totalCorrect !== undefined && maxPossible > 0 && (
                <p className="text-lg md:text-xl text-gray-600 mb-4">
                  You got {totalCorrect} of {maxPossible} slabs correct
                </p>
              )}
              {resetInDays !== null && (
                <p className="text-sm md:text-base text-gray-500 mb-6">
                  This puzzle resets in {resetInDays} day{resetInDays !== 1 ? 's' : ''}, so you can try it again from scratch.
                </p>
              )}
            </div>

            {/* Action Buttons */}
            <div className="space-y-3 mb-6">
              {!showRule ? (
                <button
                  data-sound="reveal"
                  onClick={() => { sound.reveal(); setShowRule(true); }}
                  className="w-full bg-blue-500 hover:bg-blue-600 text-white font-semibold py-3 md:py-4 px-6 md:text-lg rounded-lg md:rounded-xl transition-colors duration-200 flex items-center justify-center gap-2"
                >
                  <FiEye size="1.25rem" />
                  Reveal Rule
                </button>
              ) : (
                <div className="p-4 bg-blue-50 rounded-lg border border-blue-200">
                  <h3 className="text-lg md:text-xl font-semibold text-blue-800 mb-3">The Rule</h3>
                  <div className="text-sm md:text-lg text-blue-700 leading-relaxed">
                    {ruleDescription || "No rule description available."}
                  </div>
                </div>
              )}
              
              {hasNextPuzzle && (
                <button
                  onClick={onNextPuzzle}
                  className="w-full bg-green-500 hover:bg-green-600 text-white font-semibold py-3 md:py-4 px-6 md:text-lg rounded-lg md:rounded-xl transition-colors duration-200 flex items-center justify-center gap-2"
                >
                  <FiArrowRight size="1.25rem" />
                  Next Puzzle
                </button>
              )}
              
              <button
                onClick={onGoToArchive}
                className="w-full bg-purple-500 hover:bg-purple-600 text-white font-semibold py-3 md:py-4 px-6 md:text-lg rounded-lg md:rounded-xl transition-colors duration-200 flex items-center justify-center gap-2"
              >
                <FiArchive size="1.25rem" />
                View Archive
              </button>
            </div>
          </>
        ) : (
          /* Original content when no remaining guesses and they won */
          <>
            {/* Celebration Animation */}
            <div className="mb-6">
              <div className="flex justify-center mb-4">
                <div className="relative">
                  <FiAward className="text-yellow-500 fill-yellow-300" size="4rem" />
                  {/* Celebration particles */}
                  <div className="absolute -top-2 -right-2 w-3 h-3 bg-yellow-400 rounded-full animate-bounce" style={{ animationDelay: '0.1s' }}></div>
                  <div className="absolute -top-1 -left-2 w-2 h-2 bg-yellow-300 rounded-full animate-bounce" style={{ animationDelay: '0.3s' }}></div>
                  <div className="absolute -bottom-1 -right-1 w-2 h-2 bg-yellow-400 rounded-full animate-bounce" style={{ animationDelay: '0.5s' }}></div>
                </div>
              </div>
              <h1 className="text-3xl md:text-4xl font-bold text-gray-800 mb-2">Congratulations</h1>
              <p className="text-lg md:text-xl text-gray-600">
                You solved {puzzleName}
                {slabsCount !== undefined && ` with ${slabsCount} slab${slabsCount !== 1 ? 's' : ''}`}
              </p>
            </div>

            {/* Solved Puzzles Count */}
            {solvedPuzzlesCount !== undefined && (
              <div className="text-sm md:text-base text-gray-600 bg-yellow-50 rounded-lg p-3 mb-6 border border-yellow-200">
                <span className="font-semibold">You've solved {solvedPuzzlesCount} puzzle{solvedPuzzlesCount !== 1 ? 's' : ''}!</span>
              </div>
            )}

            {/* Action Buttons */}
            <div className="space-y-3 mb-6">
              {!showRule ? (
                <button
                  data-sound="reveal"
                  onClick={() => { sound.reveal(); setShowRule(true); }}
                  className="w-full bg-blue-500 hover:bg-blue-600 text-white font-semibold py-3 md:py-4 px-6 md:text-lg rounded-lg md:rounded-xl transition-colors duration-200 flex items-center justify-center gap-2"
                >
                  <FiEye size="1.25rem" />
                  Reveal Rule
                </button>
              ) : (
                <div className="p-4 bg-blue-50 rounded-lg border border-blue-200">
                  <h3 className="text-lg md:text-xl font-semibold text-blue-800 mb-3">The Rule</h3>
                  <div className="text-sm md:text-lg text-blue-700 leading-relaxed">
                    {ruleDescription || "No rule description available."}
                  </div>
                </div>
              )}
              
              {hasNextPuzzle && (
                <button
                  onClick={onNextPuzzle}
                  className="w-full bg-green-500 hover:bg-green-600 text-white font-semibold py-3 md:py-4 px-6 md:text-lg rounded-lg md:rounded-xl transition-colors duration-200 flex items-center justify-center gap-2"
                >
                  <FiArrowRight size="1.25rem" />
                  Next Puzzle
                </button>
              )}
              
              <button
                onClick={onGoToArchive}
                className="w-full bg-purple-500 hover:bg-purple-600 text-white font-semibold py-3 md:py-4 px-6 md:text-lg rounded-lg md:rounded-xl transition-colors duration-200 flex items-center justify-center gap-2"
              >
                <FiArchive size="1.25rem" />
                View Archive
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default VictoryOverlay;

