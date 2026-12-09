// Level review (review builds only; see src/lib/levelReview.ts): open the
// newest official levels in the builder, play them as a player would, and keep
// level-review.json current for merging back into the bundled puzzles.
import React from 'react';
import { useNavigate } from 'react-router';
import { FiEdit2, FiPlay, FiRotateCcw } from 'react-icons/fi';
import AppHeader from './AppHeader';
import DifficultyIndicator from './DifficultyIndicator';
import { REVIEW_LEVELS, buildReviewExport, openForReview, resetReview, saveReviewFile } from '../lib/levelReview';
import { createPuzzleLink } from '../lib/puzzleLink';

const LevelReview: React.FC = () => {
  const navigate = useNavigate();
  const [exported, setExported] = React.useState(() => buildReviewExport());
  const [file, setFile] = React.useState<{ path?: string; error?: string; at?: string }>({});
  const [confirmReset, setConfirmReset] = React.useState<string | null>(null);
  const [playError, setPlayError] = React.useState<{ id: string; errors: string[] } | null>(null);
  const [copied, setCopied] = React.useState(false);

  const save = React.useCallback(async () => {
    setExported(buildReviewExport());
    try {
      const path = await saveReviewFile();
      setFile(path ? { path, at: new Date().toLocaleTimeString() } : { error: 'Not running in the app: use Copy JSON instead.' });
    } catch (error) {
      setFile({ error: error instanceof Error ? error.message : String(error) });
    }
  }, []);
  React.useEffect(() => { void save(); }, [save]);

  const play = async (level: ReturnType<typeof buildReviewExport>['levels'][number]) => {
    setPlayError(null);
    const result = await createPuzzleLink({
      name: level.name,
      rule_description: level.rule_description || undefined,
      difficulty: level.difficulty,
      evaluate_fn: level.evaluate_fn,
      shown_examples: level.shown_examples,
      hidden_examples: level.hidden_examples,
    });
    if (!result.ok) { setPlayError({ id: level.id, errors: result.errors }); return; }
    const u = new URL(result.url);
    navigate(u.pathname + u.hash);
  };

  const copyJson = async () => {
    await navigator.clipboard.writeText(JSON.stringify(buildReviewExport(), null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const editedCount = exported.levels.filter(l => l.edited).length;

  return (
    <div className="w-full max-w-md md:max-w-2xl mx-auto p-4 pb-10">
      <AppHeader onBack={() => navigate('/')} showBackButton={true} />
      <h2 className="text-xl font-bold text-gray-800 mb-1">Level review</h2>
      <p className="text-sm text-gray-500 mb-3">
        The {REVIEW_LEVELS.length} new levels. Edit opens one in the builder, with spare candidate slabs set aside at
        the bottom. Changes save automatically to the review file. Play runs your edited version as a player would see it.
      </p>

      <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 mb-4 text-sm">
        <div className="flex items-center justify-between gap-3">
          <span className="font-medium text-gray-700">{editedCount} of {exported.levels.length} edited</span>
          <div className="flex gap-2">
            <button onClick={copyJson} className="px-3 py-1.5 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-lg hover:bg-gray-100">
              {copied ? 'Copied' : 'Copy JSON'}
            </button>
            <button onClick={save} className="px-3 py-1.5 text-sm font-medium text-white bg-blue-500 rounded-lg hover:bg-blue-600">
              Save file now
            </button>
          </div>
        </div>
        {file.path && <div className="mt-2 text-xs text-gray-500 break-all">Saved {file.at} to {file.path}</div>}
        {file.error && <div className="mt-2 text-xs text-red-600">{file.error}</div>}
      </div>

      <div className="space-y-3">
        {REVIEW_LEVELS.map(p => {
          const level = exported.levels.find(l => l.id === p.id)!;
          return (
            <div key={p.id} className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <button className="flex-1 min-w-0 text-left" onClick={() => navigate(`/create?edit=${encodeURIComponent(openForReview(p))}`)}>
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-gray-400">#{level.number}</span>
                    <h3 className="font-semibold text-gray-900 truncate">{level.name}</h3>
                    {level.name !== level.bundled_name && <span className="text-xs text-gray-400 truncate">was {level.bundled_name}</span>}
                  </div>
                  <span className={`inline-block mt-1 px-2 py-0.5 rounded-full text-xs font-bold ${level.edited ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-600'}`}>
                    {level.edited ? 'Edited' : 'As bundled'}
                  </span>
                  <div className="flex items-center gap-3 mt-2 text-sm text-gray-600">
                    <DifficultyIndicator difficulty={level.difficulty} size="small" showTooltip={true} />
                    <span>{level.shown_examples.length} examples, {level.hidden_examples.length} guess slabs, {level.spares.length} spares</span>
                  </div>
                  <div className="mt-1 text-sm text-gray-500 line-clamp-2">{level.rule_description}</div>
                </button>
                <div className="flex items-center gap-1">
                  {confirmReset === p.id ? (
                    <>
                      <button onClick={() => setConfirmReset(null)} className="px-2.5 py-1.5 text-sm text-gray-600 hover:bg-gray-50 rounded-lg">Cancel</button>
                      <button
                        onClick={() => { resetReview(p); setConfirmReset(null); setExported(buildReviewExport()); }}
                        className="px-2.5 py-1.5 text-sm text-white bg-red-600 hover:bg-red-700 rounded-lg"
                      >
                        Discard edits
                      </button>
                    </>
                  ) : (
                    <>
                      <button onClick={() => navigate(`/create?edit=${encodeURIComponent(openForReview(p))}`)} className="p-2 text-gray-700 hover:bg-gray-100 rounded-lg" title="Edit in the builder" aria-label="Edit">
                        <FiEdit2 className="w-4 h-4" />
                      </button>
                      <button onClick={() => play(level)} className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg" title="Play the edited version" aria-label="Play">
                        <FiPlay className="w-4 h-4" />
                      </button>
                      {level.edited && (
                        <button onClick={() => setConfirmReset(p.id)} className="p-2 text-gray-500 hover:text-red-700 hover:bg-red-50 rounded-lg" title="Discard edits" aria-label="Discard edits">
                          <FiRotateCcw className="w-4 h-4" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
              {playError?.id === p.id && <div className="mt-2 text-sm text-red-600">{playError.errors.join('; ')}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default LevelReview;
