import React from 'react';
import { FiGrid, FiPlus, FiPlay, FiBookOpen, FiFolder } from 'react-icons/fi';
import { Link } from 'react-router';
import AppHeader from './AppHeader';
import { analytics } from '../utils/analytics';
import { OFFICIAL_PUZZLES, Puzzle, getOfficialPuzzleNumber } from '../lib/puzzles';
import { puzzleProgressService } from '../lib/puzzleProgress';
import DifficultyIndicator from './DifficultyIndicator';
import { useNavigation } from '../utils/navigation';
import { DebugLogDisplay } from './DebugLog';
import WelcomeScreen from './WelcomeScreen';
import AppStore from './AppStore';

const WELCOME_SCREEN_SEEN_KEY = 'slab_welcome_screen_seen';

interface HomeProps {}

// The first official puzzle (oldest first) without a trophy; the newest one
// once everything is solved.
function solvedIds(): Set<string> {
  return new Set(puzzleProgressService.getAllProgressNow().filter(p => p.trophies >= 1).map(p => p.puzzle_id));
}

function findNextPuzzle(): Puzzle {
  const solved = solvedIds();
  return OFFICIAL_PUZZLES.find(p => !solved.has(p.id)) ?? OFFICIAL_PUZZLES[0];
}

function solvedCountNow(): number {
  const solved = solvedIds();
  return OFFICIAL_PUZZLES.filter(p => solved.has(p.id)).length;
}

const Home: React.FC<HomeProps> = () => {
  const { goToPuzzleNumber, goToArchive, goToCreate, goToTutorial, goToAbout, goToPuzzlesList } = useNavigation();

  const [showWelcomeScreen, setShowWelcomeScreen] = React.useState(
    // Older versions stored this per account as `${key}_${userId}`.
    () => !Object.keys(localStorage).some(k => k.startsWith(WELCOME_SCREEN_SEEN_KEY))
  );
  const [isNavigatingToTutorial, setIsNavigatingToTutorial] = React.useState(false);
  const [nextPuzzle] = React.useState<Puzzle>(findNextPuzzle);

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

  const solvedCount = nextPuzzle ? solvedCountNow() : 0;
  const allSolved = solvedCount === OFFICIAL_PUZZLES.length;
  const nextNumber = nextPuzzle ? getOfficialPuzzleNumber(nextPuzzle.id) : null;
  const isWeb = typeof window !== 'undefined' && !('__TAURI_INTERNALS__' in window);

  const tiles = [
    { label: 'All puzzles', sub: `${OFFICIAL_PUZZLES.length} to solve`, icon: <FiGrid size={26} />, color: 'bg-purple-500 hover:bg-purple-600', onClick: () => { analytics.archiveViewed(); goToArchive(); } },
    { label: 'Make a puzzle', sub: 'Stump a friend', icon: <FiPlus size={26} />, color: 'bg-green-500 hover:bg-green-600', onClick: () => { analytics.puzzleCreatorViewed(); goToCreate(); } },
    { label: 'My puzzles', sub: 'Ones you made', icon: <FiFolder size={26} />, color: 'bg-teal-500 hover:bg-teal-600', onClick: () => goToPuzzlesList() },
    { label: 'Tutorial', sub: 'Learn to play', icon: <FiBookOpen size={26} />, color: 'bg-orange-500 hover:bg-orange-600', onClick: () => { analytics.tutorialViewed(); goToTutorial(); } },
  ];

  return (
    <div className="w-full max-w-md mx-auto p-4 pb-8">
      <AppHeader titleSize="large" />

      {/* Next puzzle */}
      <button
        onClick={() => {
          if (!nextPuzzle || nextNumber === null) return;
          analytics.puzzleStarted(nextPuzzle);
          goToPuzzleNumber(nextNumber);
        }}
        disabled={!nextPuzzle}
        className="w-full bg-blue-500 hover:bg-blue-600 text-white rounded-2xl p-5 shadow-lg transition-colors text-left"
      >
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-full bg-white/20 flex items-center justify-center flex-shrink-0">
            <FiPlay size={28} className="ml-1" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium text-blue-100">
              {allSolved ? 'All solved — play again' : 'Next puzzle'}
              {nextNumber !== null && ` · #${nextNumber}`}
            </div>
            <div className="text-2xl font-bold truncate">{nextPuzzle?.name ?? ' '}</div>
            {nextPuzzle?.difficulty && (
              <div className="mt-1.5">
                <DifficultyIndicator difficulty={nextPuzzle.difficulty} size="medium" onDark />
              </div>
            )}
          </div>
        </div>
        <div className="mt-4">
          <div className="flex justify-between text-xs text-blue-100 mb-1">
            <span>Progress</span>
            <span>{solvedCount} of {OFFICIAL_PUZZLES.length} solved</span>
          </div>
          <div className="h-1.5 rounded-full bg-white/25 overflow-hidden">
            <div className="h-full bg-white rounded-full" style={{ width: `${(solvedCount / OFFICIAL_PUZZLES.length) * 100}%` }} />
          </div>
        </div>
      </button>

      {/* Other destinations */}
      <div className="grid grid-cols-2 gap-3 mt-3">
        {tiles.map(tile => (
          <button
            key={tile.label}
            onClick={tile.onClick}
            className={`${tile.color} text-white rounded-2xl p-4 shadow-md transition-colors text-left flex flex-col gap-3`}
          >
            {tile.icon}
            <div>
              <div className="font-semibold leading-tight">{tile.label}</div>
              <div className="text-sm opacity-90">{tile.sub}</div>
            </div>
          </button>
        ))}
      </div>

      <button
        onClick={goToAbout}
        className="w-full mt-3 bg-yellow-100 hover:bg-yellow-200 text-yellow-900 rounded-2xl px-4 py-3 transition-colors font-medium"
      >
        Why did you make Slab?
      </button>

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

      <div className="mt-6 text-center text-sm text-gray-500 space-y-2">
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
