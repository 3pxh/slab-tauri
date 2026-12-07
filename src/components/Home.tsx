import React from 'react';
import { FiCalendar, FiPlus, FiPlay, FiBookOpen } from 'react-icons/fi';
import AppHeader from './AppHeader';
import { analytics } from '../utils/analytics';
import { OFFICIAL_PUZZLES, Puzzle } from '../lib/puzzles';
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
async function findNextPuzzle(): Promise<Puzzle> {
  const progress = await puzzleProgressService.getAllProgress();
  const solved = new Set(progress.filter(p => p.trophies >= 1).map(p => p.puzzle_id));
  return OFFICIAL_PUZZLES.find(p => !solved.has(p.id)) ?? OFFICIAL_PUZZLES[OFFICIAL_PUZZLES.length - 1];
}

const Home: React.FC<HomeProps> = () => {
  const { goToSharedPuzzle, goToArchive, goToCreate, goToTutorial, goToAbout } = useNavigation();

  const [showWelcomeScreen, setShowWelcomeScreen] = React.useState(
    // Older versions stored this per account as `${key}_${userId}`.
    () => !Object.keys(localStorage).some(k => k.startsWith(WELCOME_SCREEN_SEEN_KEY))
  );
  const [isNavigatingToTutorial, setIsNavigatingToTutorial] = React.useState(false);
  const [nextPuzzle, setNextPuzzle] = React.useState<Puzzle | null>(null);

  React.useEffect(() => {
    analytics.homeViewed();
    findNextPuzzle().then(setNextPuzzle);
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

  return (
    <div className="w-full max-w-md mx-auto p-4">
      {/* App Header */}
      <AppHeader titleSize="large" />

      {typeof window !== 'undefined' && !('__TAURI_INTERNALS__' in window) && (
        <div className="mt-4 mb-4 flex justify-center">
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

      {/* Main Action Buttons */}
      <div className="grid grid-cols-2 gap-4">
        {/* Next Puzzle Button */}
        <button
          onClick={() => {
            if (!nextPuzzle) return;
            analytics.puzzleStarted(nextPuzzle);
            goToSharedPuzzle(nextPuzzle.id);
          }}
          className="w-full bg-blue-500 hover:bg-blue-600 text-white rounded-lg p-5 transition-colors duration-200 shadow-lg flex flex-col items-center justify-center gap-3 aspect-square"
          disabled={!nextPuzzle}
        >
          <FiPlay size={40} />
          <div className="text-center px-2">
            <div className="text-base font-semibold flex flex-col items-center gap-1">
              <span className="line-clamp-2">
                {nextPuzzle?.name || 'Loading...'}
              </span>
              {nextPuzzle?.difficulty && (
                <div className="inline-block bg-white/20 rounded px-2 py-0.5">
                  <DifficultyIndicator
                    difficulty={nextPuzzle.difficulty}
                    size="small"
                    showTooltip={true}
                  />
                </div>
              )}
            </div>
            <div className="text-sm opacity-90 mt-1">Next puzzle</div>
          </div>
        </button>

        {/* Archive Button */}
        <button
          onClick={() => {
            analytics.archiveViewed();
            goToArchive();
          }}
          className="w-full bg-purple-500 hover:bg-purple-600 text-white rounded-lg p-5 transition-colors duration-200 shadow-lg flex flex-col items-center justify-center gap-3 aspect-square"
        >
          <FiCalendar size={40} />
          <div className="text-center">
            <div className="text-base font-semibold">Archive</div>
            <div className="text-sm opacity-90 mt-1">All puzzles</div>
          </div>
        </button>

        {/* Tutorial Button */}
        <button
          onClick={() => {
            analytics.tutorialViewed();
            goToTutorial();
          }}
          className="w-full bg-orange-500 hover:bg-orange-600 text-white rounded-lg p-5 transition-colors duration-200 shadow-lg flex flex-col items-center justify-center gap-3 aspect-square"
        >
          <FiBookOpen size={40} />
          <div className="text-center">
            <div className="text-base font-semibold">Tutorial</div>
            <div className="text-sm opacity-90 mt-1">Learn to play!</div>
          </div>
        </button>

        {/* Make a Puzzle Button */}
        <button
          onClick={() => {
            analytics.puzzleCreatorViewed();
            goToCreate();
          }}
          className="w-full bg-green-500 hover:bg-green-600 text-white rounded-lg p-5 transition-colors duration-200 shadow-lg flex flex-col items-center justify-center gap-3 aspect-square"
        >
          <FiPlus size={40} />
          <div className="text-center">
            <div className="text-base font-semibold">Make a Puzzle</div>
            <div className="text-sm opacity-90 mt-1">Entertain a friend</div>
          </div>
        </button>
      </div>

      {/* Why did you make Slab? Button */}
      <div className="mt-4">
        <button
          onClick={() => {
            goToAbout();
          }}
          className="w-full bg-yellow-400 hover:bg-yellow-500 text-gray-800 rounded-lg p-4 transition-colors duration-200 shadow-lg"
        >
          <div className="text-base font-semibold">Why did you make Slab?</div>
        </button>
      </div>

      {/* Made with love */}
      <div className="mt-6 text-center text-sm text-gray-500">
        Made with ❤️ by{' '}
        <a 
          href="https://hoqqanen.com" 
          target="_blank" 
          rel="noopener noreferrer"
          className="text-blue-700 hover:text-gray-900 underline"
        >
          George Hoqqanen
        </a>
      </div>

      {/* Debug Logs */}
      <DebugLogDisplay />

    </div>
  );
};

export default Home;
