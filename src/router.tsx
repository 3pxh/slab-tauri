import './index.css';
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createBrowserRouter, useNavigate, useLoaderData, useLocation, useNavigationType, useSearchParams, Outlet } from 'react-router';
import Home from './components/Home';
import LevelSelect from './components/LevelSelect';
import SlabPuzzle from './components/SlabPuzzle';
import SlabPuzzleCreator from './components/SlabPuzzleCreator';
import PuzzlesList from './components/PuzzlesList';
import Tutorial from './components/Tutorial';
import About from './components/About';
import Support from './components/Support';
import Privacy from './components/Privacy';
import Delete from './components/Delete';
import { DeepLinkHandler } from './components/DeepLinkHandler';
import { DebugLogProvider } from './components/DebugLog';
import { getPuzzle, getPuzzleByUuid, getOfficialPuzzleByNumber } from './lib/puzzles';
import { createSlab } from './components/Slab';
import { Puzzle } from './lib/puzzles';
import { readPuzzleLink } from './lib/puzzleLink';
import { useNavigation } from './utils/navigation';
import { LEVEL_REVIEW } from './lib/reviewFlag';

// Level review (review builds only). Loading the module also starts its file autosave.
const LevelReview = LEVEL_REVIEW ? lazy(() => import('./components/LevelReview')) : null;
if (LEVEL_REVIEW) void import('./lib/levelReview');

// Loader functions for routes that need data
const loadPuzzle = async ({ params }: { params: any }) => {
  const { date } = params;
  
  if (!date) {
    throw new Error('Date parameter is required');
  }

  try {
    // /puzzle/12 is official puzzle #12
    if (/^\d+$/.test(date)) {
      const puzzle = getOfficialPuzzleByNumber(Number(date));
      if (!puzzle) throw new Error(`There is no puzzle #${date}`);
      return { puzzle, currentSlab: createSlab() };
    }

    // Older links use a date: /puzzle/2025-10-01 or /puzzle/today
    let timestamp: string;
    
    if (date === 'today') {
      // Get today's date in UTC
      const today = new Date();
      const year = today.getUTCFullYear();
      const month = today.getUTCMonth();
      const day = today.getUTCDate();
      
      // Create timestamp for end of today (23:59:59.999) in UTC
      const endOfDay = new Date(Date.UTC(year, month, day, 23, 59, 59, 999));
      timestamp = endOfDay.toISOString();
    } else {
      // Parse the date parameter
      const dateObj = new Date(date);
      if (isNaN(dateObj.getTime())) {
        throw new Error('Invalid date format');
      }
      
      // Create timestamp for end of the selected day (23:59:59.999) in UTC
      const year = dateObj.getUTCFullYear();
      const month = dateObj.getUTCMonth();
      const day = dateObj.getUTCDate();
      const endOfDay = new Date(Date.UTC(year, month, day, 23, 59, 59, 999));
      timestamp = endOfDay.toISOString();
    }
    
    const response = await getPuzzle(timestamp);
    const currentSlab = createSlab();
    
    return {
      puzzle: response.puzzle,
      currentSlab
    };
  } catch (error) {
    throw new Error(`Failed to load puzzle: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
};

const loadSharedPuzzle = async ({ params }: { params: any }) => {
  const { uuid } = params;
  
  if (!uuid) {
    throw new Error('Puzzle UUID is required');
  }

  try {
    const response = await getPuzzleByUuid(uuid);
    const currentSlab = createSlab();
    
    return {
      puzzle: response.puzzle,
      currentSlab
    };
  } catch (error) {
    throw new Error(`Failed to load shared puzzle: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
};


// Create a dummy puzzle for creation mode
const createDummyPuzzle = (): Puzzle => ({
  id: 'create-mode',
  content_type: 'slab_puzzle',
  name: '',
  evaluate_fn: '',
  shown_examples: [],
  hidden_examples: [],
  publish_date: new Date().toISOString(),
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString()
});

// Route components that use loader data
const PuzzleRoute = () => {
  const { puzzle, currentSlab } = useLoaderData() as { puzzle: Puzzle; currentSlab: any };
  const { goHome } = useNavigation();
  return <SlabPuzzle puzzle={puzzle} slab={currentSlab} onHome={goHome} />;
};

// Reads, validates and plays a puzzle from the link fragment. Done in the
// component rather than a loader because loaders don't see the fragment.
const CommunityPuzzleRoute = () => {
  const { hash } = useLocation();
  const { goHome } = useNavigation();
  const [state, setState] = useState<{ puzzle?: Puzzle; slab?: ReturnType<typeof createSlab>; error?: string }>({});

  useEffect(() => {
    let cancelled = false;
    setState({});
    readPuzzleLink(hash).then(
      puzzle => { if (!cancelled) setState({ puzzle, slab: createSlab() }); },
      error => { if (!cancelled) setState({ error: error instanceof Error ? error.message : 'Invalid puzzle link' }); }
    );
    return () => { cancelled = true; };
  }, [hash]);

  if (state.error) return <ErrorBoundary error={new Error(state.error)} />;
  if (!state.puzzle || !state.slab) {
    return <div className="w-full h-full flex items-center justify-center text-gray-600">Checking puzzle…</div>;
  }
  return <SlabPuzzle key={state.puzzle.id} puzzle={state.puzzle} slab={state.slab} onHome={goHome} />;
};

const CreateRoute = () => {
  const { puzzle } = useLoaderData() as { puzzle: Puzzle };
  const { goHome, goToPuzzlesList } = useNavigation();
  // /create?edit=<id> opens a puzzle saved under My puzzles.
  const [params] = useSearchParams();
  const editId = params.get('edit');
  const navigate = useNavigate();
  // Levels under review go back to the review list.
  const toReview = editId?.startsWith('review-') ? () => navigate('/review') : null;
  return <SlabPuzzleCreator key={editId ?? 'new'} puzzle={puzzle} editId={editId} onHome={toReview ?? goHome} onViewPuzzles={toReview ?? goToPuzzlesList} />;
};

const TutorialRoute = () => {
  const { goToPuzzleNumber, goHome } = useNavigation();

  const handleFirstPuzzle = () => goToPuzzleNumber(1);
  
  return <Tutorial onFirstPuzzle={handleFirstPuzzle} onHome={goHome} />;
};

const PuzzlesListRoute = () => {
  const { goHome } = useNavigation();
  return <PuzzlesList onHome={goHome} />;
};

// Error boundary component
const ErrorBoundary = ({ error }: { error: Error }) => (
  <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
    <div className="bg-white p-4 rounded-lg max-w-md">
      <div className="text-red-600 mb-2">Error</div>
      <div className="text-sm text-gray-600 mb-4">{error.message}</div>
      <button 
        onClick={() => window.location.href = '/'}
        className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
      >
        Go Home
      </button>
    </div>
  </div>
);

// The app scrolls inside #root (see index.css), which the router's own scroll
// restoration doesn't know about. New pages start at the top; going back or
// forward returns to where that page was left.
const ScrollManager = () => {
  const location = useLocation();
  const navigationType = useNavigationType();
  const positions = useRef(new Map<string, number>());
  const currentKey = useRef(location.key);

  useEffect(() => {
    const root = document.getElementById('root');
    if (!root) return;
    const onScroll = () => positions.current.set(currentKey.current, root.scrollTop);
    root.addEventListener('scroll', onScroll, { passive: true });
    return () => root.removeEventListener('scroll', onScroll);
  }, []);

  useLayoutEffect(() => {
    currentKey.current = location.key;
    const root = document.getElementById('root');
    if (!root) return;
    const saved = positions.current.get(location.key);
    root.scrollTop = navigationType === 'POP' && saved !== undefined ? saved : 0;
  }, [location.key, navigationType]);

  return null;
};

// Root layout component that includes deep link handler and scroll handling
const RootLayout = () => (
  <DebugLogProvider>
    <ScrollManager />
    <DeepLinkHandler />
    <Outlet />
  </DebugLogProvider>
);

// Router configuration
const router = createBrowserRouter([
  {
    element: <RootLayout />,
    children: [
      {
        path: '/',
        element: <Home />,
        errorElement: <ErrorBoundary error={new Error('Failed to load home page')} />
      },
      {
        path: '/archive',
        element: <LevelSelect />,
        errorElement: <ErrorBoundary error={new Error('Failed to load archive')} />
      },
      {
        path: '/puzzle/:date',
        element: <PuzzleRoute />,
        loader: loadPuzzle,
        errorElement: <ErrorBoundary error={new Error('Failed to load puzzle')} />
      },
      {
        path: '/puzzle/shared/:uuid',
        element: <PuzzleRoute />,
        loader: loadSharedPuzzle,
        errorElement: <ErrorBoundary error={new Error('Failed to load shared puzzle')} />
      },
      {
        // Community puzzle: the whole puzzle is in the URL fragment.
        path: '/p',
        element: <CommunityPuzzleRoute />,
        errorElement: <ErrorBoundary error={new Error('Failed to load puzzle')} />
      },
      {
        path: '/create',
        element: <CreateRoute />,
        loader: () => ({ puzzle: createDummyPuzzle() }),
        errorElement: <ErrorBoundary error={new Error('Failed to load puzzle creator')} />
      },
      {
        path: '/puzzles',
        element: <PuzzlesListRoute />,
        errorElement: <ErrorBoundary error={new Error('Failed to load puzzles list')} />
      },
      {
        path: '/tutorial',
        element: <TutorialRoute />,
        errorElement: <ErrorBoundary error={new Error('Failed to load tutorial')} />
      },
      {
        path: '/about',
        element: <About />,
        errorElement: <ErrorBoundary error={new Error('Failed to load about page')} />
      },
      {
        path: '/support',
        element: <Support />,
        errorElement: <ErrorBoundary error={new Error('Failed to load support page')} />
      },
      {
        path: '/privacy',
        element: <Privacy />,
        errorElement: <ErrorBoundary error={new Error('Failed to load privacy page')} />
      },
      ...(LevelReview ? [{
        path: '/review',
        element: <Suspense fallback={null}><LevelReview /></Suspense>,
      }] : []),
      {
        path: '/delete',
        element: <Delete />,
        errorElement: <ErrorBoundary error={new Error('Failed to load delete page')} />
      }
    ]
  }
]);

export default router;
