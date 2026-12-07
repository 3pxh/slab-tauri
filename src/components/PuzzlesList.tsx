import React, { useState } from 'react';
import { FiPlay, FiX } from 'react-icons/fi';
import AppHeader from './AppHeader';
import { useNavigate } from 'react-router';
import { getMyPuzzles, removeMyPuzzle, MyPuzzle } from '../lib/myPuzzles';
import { sharePuzzleLink } from '../utils';
import { ShareButton } from './ShareButton';
import DifficultyIndicator from './DifficultyIndicator';

interface PuzzlesListProps {
  onHome: () => void;
}

// Puzzles created on this device. Each one is just its share link.
const PuzzlesList: React.FC<PuzzlesListProps> = ({ onHome }) => {
  const navigate = useNavigate();
  const [puzzles, setPuzzles] = useState<MyPuzzle[]>(() => getMyPuzzles());
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  const handlePlay = (puzzle: MyPuzzle) => {
    const url = new URL(puzzle.url);
    navigate(url.pathname + url.hash);
  };

  const handleRemove = (id: string) => {
    removeMyPuzzle(id);
    setPuzzles(getMyPuzzles());
    setConfirmRemoveId(null);
  };

  return (
    <div className="w-full max-w-md mx-auto p-4 pb-10">
      <AppHeader onBack={onHome} showBackButton={true} />
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-gray-800">My puzzles</h2>
        <button
          onClick={() => navigate('/create')}
          className="px-3 py-1.5 text-sm font-medium text-green-700 bg-green-50 border border-green-200 rounded-lg hover:bg-green-100 transition-colors"
        >
          Make a puzzle
        </button>
      </div>

      <div>
        <p className="text-sm text-gray-500 mb-4">
          Puzzles you've made on this device. Each puzzle lives entirely in its link, so anyone
          you share it with can play it. Removing one here only removes it from this list.
        </p>
        {puzzles.length === 0 ? (
          <div className="text-center py-10 rounded-xl border-2 border-dashed border-gray-200">
            <div className="text-gray-700 font-medium mb-1">No puzzles yet</div>
            <div className="text-sm text-gray-500">Puzzles you make will show up here.</div>
          </div>
        ) : (
          <div className="space-y-3">
            {puzzles.map((puzzle) => (
              <div
                key={puzzle.id}
                className="bg-white border border-gray-200 rounded-lg p-4 shadow-sm hover:shadow-md transition-shadow"
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-gray-900 truncate">{puzzle.name}</h3>
                    <div className="flex items-center gap-4 mt-2 text-sm text-gray-600">
                      <DifficultyIndicator difficulty={puzzle.difficulty} size="small" showTooltip={true} />
                      <span>Created {new Date(puzzle.created_at).toLocaleDateString()}</span>
                    </div>
                    <div className="mt-2 text-sm text-gray-500">
                      {puzzle.shownCount} shown {puzzle.shownCount === 1 ? 'example' : 'examples'}, {puzzle.hiddenCount} hidden
                    </div>
                  </div>
                  <div className="flex items-center gap-2 ml-4">
                    {confirmRemoveId === puzzle.id ? (
                      <>
                        <button
                          onClick={() => setConfirmRemoveId(null)}
                          className="px-3 py-1.5 text-sm text-gray-600 hover:text-gray-800 hover:bg-gray-50 rounded"
                        >
                          Cancel
                        </button>
                        <button
                          onClick={() => handleRemove(puzzle.id)}
                          className="px-3 py-1.5 text-sm text-white bg-red-600 hover:bg-red-700 rounded"
                        >
                          Remove from list
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() => handlePlay(puzzle)}
                          className="p-2 text-blue-600 hover:text-blue-800 hover:bg-blue-50 rounded"
                          title="Play puzzle"
                        >
                          <FiPlay className="w-4 h-4" />
                        </button>
                        <ShareButton
                          onClick={() => sharePuzzleLink(puzzle.url, puzzle.name)}
                          title="Share puzzle"
                          ariaLabel="Share puzzle"
                          size={16}
                          variant="icon"
                        />
                        <button
                          onClick={() => setConfirmRemoveId(puzzle.id)}
                          className="p-2 text-red-600 hover:text-red-800 hover:bg-red-50 rounded"
                          title="Remove from this list"
                        >
                          <FiX className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default PuzzlesList;
