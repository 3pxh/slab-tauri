import React from 'react';
import { FiGrid, FiPlus, FiPlay, FiBookOpen, FiFolder, FiHeart } from 'react-icons/fi';
import { Link } from 'react-router';
import AppHeader from './AppHeader';
import { analytics } from '../utils/analytics';
import { OFFICIAL_PUZZLES, Puzzle, getOfficialPuzzleByNumber, getOfficialPuzzleNumber } from '../lib/puzzles';
import { daysUntilReset, nextPlayablePuzzleNumber, puzzleProgressService } from '../lib/puzzleProgress';
import DifficultyIndicator from './DifficultyIndicator';
import { useNavigation } from '../utils/navigation';
import { DebugLogDisplay } from './DebugLog';
import WelcomeScreen from './WelcomeScreen';
import { LEVEL_REVIEW } from '../lib/reviewFlag';
import AppStore from './AppStore';
import SupportSheet from './SupportSheet';
import { TipProduct, loadTipProducts } from '../lib/tipJar';

const WELCOME_SCREEN_SEEN_KEY = 'slab_welcome_screen_seen';

interface HomeProps {}

interface NextPuzzle {
  puzzle: Puzzle;
  // Set when every unsolved puzzle is failed: this one resets soonest.
  resetInDays: number | null;
}

// The first puzzle in play order that is neither solved nor failed. If only
// failed ones are left, the one that resets soonest; once everything is
// solved, #1 again.
function findNextPuzzle(): NextPuzzle {
  const playable = nextPlayablePuzzleNumber();
  if (playable !== null) return { puzzle: getOfficialPuzzleByNumber(playable)!, resetInDays: null };
  const progress = new Map(puzzleProgressService.getAllProgressNow().map(p => [p.puzzle_id, p]));
  const unsolved = OFFICIAL_PUZZLES.filter(p => (progress.get(p.id)?.trophies ?? 0) < 1);
  if (unsolved.length > 0) {
    const [soonest] = unsolved
      .map(p => ({ puzzle: p, resetInDays: daysUntilReset(progress.get(p.id)) }))
      .sort((a, b) => (a.resetInDays ?? 0) - (b.resetInDays ?? 0));
    return soonest;
  }
  return { puzzle: OFFICIAL_PUZZLES[0], resetInDays: null };
}

function progressCountsNow(): { solved: number; failed: number } {
  const progress = new Map(puzzleProgressService.getAllProgressNow().map(p => [p.puzzle_id, p]));
  let solved = 0, failed = 0;
  for (const p of OFFICIAL_PUZZLES) {
    const pr = progress.get(p.id);
    if ((pr?.trophies ?? 0) >= 1) solved++;
    else if (daysUntilReset(pr) !== null) failed++;
  }
  return { solved, failed };
}

const Home: React.FC<HomeProps> = () => {
  const { goToPuzzleNumber, goToArchive, goToCreate, goToTutorial, goToAbout, goToPuzzlesList } = useNavigation();

  const [showWelcomeScreen, setShowWelcomeScreen] = React.useState(
    // Older versions stored this per account as `${key}_${userId}`.
    () => !Object.keys(localStorage).some(k => k.startsWith(WELCOME_SCREEN_SEEN_KEY))
  );
  const [isNavigatingToTutorial, setIsNavigatingToTutorial] = React.useState(false);
  const [{ puzzle: nextPuzzle, resetInDays }] = React.useState<NextPuzzle>(findNextPuzzle);
  const [{ solved: solvedCount, failed: failedCount }] = React.useState(progressCountsNow);
  // Tips (iOS app only): the Support button appears once the App Store has the products.
  const [tipProducts, setTipProducts] = React.useState<TipProduct[]>([]);
  const [showSupport, setShowSupport] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    loadTipProducts().then(p => { if (live) setTipProducts(p); });
    return () => { live = false; };
  }, []);

  React.useEffect(() => {
    analytics.homeViewed();
  }, []);

  const handleWelcomeSkip = () => {
    localStorage.setItem(WELCOME_SCREEN_SEEN_KEY, 'true');
    setShowWelcomeScreen(false);
  };

  const handleWelcomeStartTutorial = () => {
    // Keep the welcome screen visible while navigating away
    setIsNavigatingToTutorial(true);
    localStorage.setItem(WELCOME_SCREEN_SEEN_KEY, 'true');
    goToTutorial();
  };

  if (showWelcomeScreen || isNavigatingToTutorial) {
    return (
      <WelcomeScreen
        onStartTutorial={handleWelcomeStartTutorial}
        onSkip={handleWelcomeSkip}
      />
    );
  }

  const allSolved = solvedCount === OFFICIAL_PUZZLES.length;
  const nextNumber = nextPuzzle ? getOfficialPuzzleNumber(nextPuzzle.id) : null;
  const isWeb = typeof window !== 'undefined' && !('__TAURI_INTERNALS__' in window);

  const tiles = [
    { label: 'All puzzles', sub: `${OFFICIAL_PUZZLES.length} to solve`, icon: <FiGrid size="1.625rem" />, color: 'bg-purple-500 hover:bg-purple-600', onClick: () => { analytics.archiveViewed(); goToArchive(); } },
    { label: 'Make a puzzle', sub: 'Stump a friend', icon: <FiPlus size="1.625rem" />, color: 'bg-green-500 hover:bg-green-600', onClick: () => { analytics.puzzleCreatorViewed(); goToCreate(); } },
    { label: 'My puzzles', sub: 'Ones you made', icon: <FiFolder size="1.625rem" />, color: 'bg-teal-500 hover:bg-teal-600', onClick: () => goToPuzzlesList() },
    { label: 'Tutorial', sub: 'Learn to play', icon: <FiBookOpen size="1.625rem" />, color: 'bg-orange-500 hover:bg-orange-600', onClick: () => { analytics.tutorialViewed(); goToTutorial(); } },
  ];

  return (
    <div className="w-full max-w-md md:max-w-2xl mx-auto p-4 pb-8 md:p-8 md:min-h-full md:flex md:flex-col md:justify-center">
      <AppHeader titleSize="large" />

      {/* Next puzzle */}
      <button
        onClick={() => {
          if (!nextPuzzle || nextNumber === null) return;
          analytics.puzzleStarted(nextPuzzle);
          goToPuzzleNumber(nextNumber);
        }}
        disabled={!nextPuzzle}
        className="w-full bg-blue-500 hover:bg-blue-600 text-white rounded-2xl p-5 md:p-8 shadow-lg transition-colors text-left"
      >
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 md:w-20 md:h-20 rounded-full bg-white/20 flex items-center justify-center flex-shrink-0">
            <FiPlay className="ml-1 w-7 h-7 md:w-10 md:h-10" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-sm md:text-base font-medium text-blue-100">
              {allSolved ? 'All solved — play again' : resetInDays !== null ? 'Failed' : 'Next puzzle'}
              {nextNumber !== null && ` · #${nextNumber}`}
            </div>
            <div className="text-2xl md:text-4xl font-bold truncate">{nextPuzzle?.name ?? ' '}</div>
            {resetInDays !== null && (
              <div className="mt-0.5 text-sm text-blue-100">
                Resets in {resetInDays} day{resetInDays !== 1 ? 's' : ''} so you can try again
              </div>
            )}
            {nextPuzzle?.difficulty && resetInDays === null && (
              <div className="mt-1.5">
                <DifficultyIndicator difficulty={nextPuzzle.difficulty} size="medium" onDark />
              </div>
            )}
          </div>
        </div>
        <div className="mt-4 md:mt-6">
          <div className="flex justify-between text-xs md:text-base text-blue-100 mb-1 md:mb-2">
            <span>Progress</span>
            <span>
              {solvedCount} of {OFFICIAL_PUZZLES.length} solved
              {failedCount > 0 && ` · ${failedCount} failed`}
            </span>
          </div>
          <div className="h-1.5 md:h-2.5 rounded-full bg-white/25 overflow-hidden">
            <div className="h-full bg-white rounded-full" style={{ width: `${(solvedCount / OFFICIAL_PUZZLES.length) * 100}%` }} />
          </div>
        </div>
      </button>

      {/* Other destinations */}
      <div className="grid grid-cols-2 gap-3 mt-3 md:gap-4 md:mt-4">
        {tiles.map(tile => (
          <button
            key={tile.label}
            onClick={tile.onClick}
            className={`${tile.color} text-white rounded-2xl p-4 md:p-6 shadow-md transition-colors text-left flex flex-col gap-3 md:gap-6`}
          >
            {tile.icon}
            <div>
              <div className="font-semibold leading-tight md:text-2xl">{tile.label}</div>
              <div className="text-sm md:text-lg opacity-90">{tile.sub}</div>
            </div>
          </button>
        ))}
      </div>

      {LEVEL_REVIEW && (
        <Link
          to="/review"
          className="block w-full mt-3 md:mt-4 bg-gray-800 hover:bg-gray-900 text-white rounded-2xl px-4 py-3 md:py-4 md:text-lg transition-colors font-medium text-center"
        >
          Level review (new levels)
        </Link>
      )}

      <div className={`mt-3 md:mt-4 grid gap-3 md:gap-4 ${tipProducts.length ? 'grid-cols-2' : 'grid-cols-1'}`}>
        <button
          onClick={goToAbout}
          className="w-full bg-yellow-100 hover:bg-yellow-200 text-yellow-900 rounded-2xl px-4 py-3 md:py-4 md:text-lg transition-colors font-medium"
        >
          Why did you make Slab?
        </button>
        {tipProducts.length > 0 && (
          <button
            onClick={() => setShowSupport(true)}
            className="w-full bg-pink-100 hover:bg-pink-200 text-pink-900 rounded-2xl px-4 py-3 md:py-4 md:text-lg transition-colors font-medium flex items-center justify-center gap-2"
          >
            <FiHeart className="w-4 h-4 md:w-5 md:h-5 text-pink-500 fill-pink-500 flex-shrink-0" />
            Support Slab
          </button>
        )}
      </div>
      {showSupport && <SupportSheet products={tipProducts} onClose={() => setShowSupport(false)} />}

      {isWeb && (
        <div className="mt-6 flex justify-center">
          <a
            href="https://apps.apple.com/us/app/slab-17/id6753980449"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block"
          >
            <AppStore />
          </a>
        </div>
      )}

      <div className="mt-6 md:mt-10 text-center text-sm md:text-base text-gray-500 space-y-2">
        <div>
          Made with ❤️ by{' '}
          <a
            href="https://hoqqanen.com"
            target="_blank"
            rel="noopener noreferrer"
            className="text-gray-700 hover:text-gray-900 underline"
          >
            George Hoqqanen
          </a>
        </div>
        <div className="flex justify-center gap-4">
          <Link to="/support" className="hover:text-gray-800 underline">Support</Link>
          <Link to="/privacy" className="hover:text-gray-800 underline">Privacy</Link>
        </div>
      </div>

      <DebugLogDisplay />
    </div>
  );
};

export default Home;
