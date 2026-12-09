import React, { useState } from 'react';
import { FiEdit2, FiPlay, FiTrash2 } from 'react-icons/fi';
import AppHeader from './AppHeader';
import { useNavigate } from 'react-router';
import { getMyPuzzles, removeMyPuzzle, puzzleStatus, MyPuzzle, isReviewId } from '../lib/myPuzzles';
import { sharePuzzleLink } from '../utils';
import { ShareButton } from './ShareButton';
import DifficultyIndicator from './DifficultyIndicator';

interface PuzzlesListProps {
  onHome: () => void;
}

const STATUS = {
  draft: { label: 'Draft', className: 'bg-amber-100 text-amber-800' },
  linked: { label: 'Linked', className: 'bg-green-100 text-green-800' },
  stale: { label: 'Link out of date', className: 'bg-orange-100 text-orange-800' },
} as const;

// Puzzles made on this device: drafts, and the links made from them.
const PuzzlesList: React.FC<PuzzlesListProps> = ({ onHome }) => {
  const navigate = useNavigate();
  const ownPuzzles = () => getMyPuzzles().filter(p => !isReviewId(p.id));
  const [puzzles, setPuzzles] = useState<MyPuzzle[]>(ownPuzzles);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  const play = (url: string) => {
    const u = new URL(url);
    navigate(u.pathname + u.hash);
  };

  const handleRemove = (id: string) => {
    removeMyPuzzle(id);
    setPuzzles(ownPuzzles());
    setConfirmRemoveId(null);
  };

  return (
    <div className="w-full max-w-md md:max-w-2xl mx-auto p-4 pb-10">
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

      <p className="text-sm text-gray-500 mb-4">
        Puzzles you've made on this device. Drafts stay here until you create a link. A link holds the whole puzzle,
        so removing one here doesn't stop people you've shared it with from playing.
      </p>

      {puzzles.length === 0 ? (
        <div className="text-center py-10 rounded-xl border-2 border-dashed border-gray-200">
          <div className="text-gray-700 font-medium mb-1">No puzzles yet</div>
          <div className="text-sm text-gray-500">Puzzles you make will show up here.</div>
        </div>
      ) : (
        <div className="space-y-3">
          {puzzles.map(puzzle => {
            const status = STATUS[puzzleStatus(puzzle)];
            const when = puzzle.updated_at ?? puzzle.created_at;
            return (
              <div key={puzzle.id} className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <button className="flex-1 min-w-0 text-left" onClick={() => navigate(`/create?edit=${encodeURIComponent(puzzle.id)}`)}>
                    <h3 className="font-semibold text-gray-900 truncate">{puzzle.name}</h3>
                    <span className={`inline-block mt-1 px-2 py-0.5 rounded-full text-xs font-bold ${status.className}`}>{status.label}</span>
                    <div className="flex items-center gap-3 mt-2 text-sm text-gray-600">
                      <DifficultyIndicator difficulty={puzzle.difficulty} size="small" showTooltip={true} />
                      <span>{puzzle.updated_at ? 'Edited' : 'Created'} {new Date(when).toLocaleDateString()}</span>
                    </div>
                    <div className="mt-1 text-sm text-gray-500">
                      {puzzle.shownCount} {puzzle.shownCount === 1 ? 'example' : 'examples'}, {puzzle.hiddenCount} guess slabs
                    </div>
                  </button>
                  <div className="flex items-center gap-1">
                    {confirmRemoveId === puzzle.id ? (
                      <>
                        <button onClick={() => setConfirmRemoveId(null)} className="px-2.5 py-1.5 text-sm text-gray-600 hover:bg-gray-50 rounded-lg">
                          Cancel
                        </button>
                        <button onClick={() => handleRemove(puzzle.id)} className="px-2.5 py-1.5 text-sm text-white bg-red-600 hover:bg-red-700 rounded-lg">
                          {puzzle.url ? 'Remove' : 'Delete draft'}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() => navigate(`/create?edit=${encodeURIComponent(puzzle.id)}`)}
                          className="p-2 text-gray-700 hover:bg-gray-100 rounded-lg"
                          title="Edit puzzle"
                          aria-label="Edit puzzle"
                        >
                          <FiEdit2 className="w-4 h-4" />
                        </button>
                        {puzzle.url && (
                          <>
                            <button onClick={() => play(puzzle.url!)} className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg" title="Play the linked version" aria-label="Play">
                              <FiPlay className="w-4 h-4" />
                            </button>
                            <ShareButton onClick={() => sharePuzzleLink(puzzle.url!, puzzle.name)} title="Share link" ariaLabel="Share link" size={16} variant="icon" />
                          </>
                        )}
                        <button
                          onClick={() => setConfirmRemoveId(puzzle.id)}
                          className="p-2 text-gray-500 hover:text-red-700 hover:bg-red-50 rounded-lg"
                          title={puzzle.url ? 'Remove from this list' : 'Delete draft'}
                          aria-label={puzzle.url ? 'Remove from this list' : 'Delete draft'}
                        >
                          <FiTrash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default PuzzlesList;
