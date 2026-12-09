import React from 'react';
import { FiArrowLeft, FiMonitor, FiAward, FiEyeOff, FiTrash2, FiX, FiHelpCircle } from 'react-icons/fi';
import { FiStar } from 'react-icons/fi';
import { PiShuffleBold } from 'react-icons/pi';
import { FaArrowDownUpAcrossLine } from 'react-icons/fa6';
import { useGesture } from '@use-gesture/react';
import { useLocation } from 'react-router';
import { Puzzle } from '../lib/puzzles';
import Slab, { SlabData, areSlabsEqual, deserializeSlab } from './Slab';
import { sharePuzzleLink } from '../utils';
import SlabMaker from './SlabMaker';
import IndividualSlabGuesser from './IndividualSlabGuesser';
import { useSlabGameState } from '../hooks/useSlabGameState';
import { analytics, sessionTracker } from '../utils/analytics';
import DifficultyIndicator from './DifficultyIndicator';
import ScrollButton from './ScrollButton';
import VictoryOverlay from './VictoryOverlay';
import { useNavigation } from '../utils/navigation';
import { getOfficialPuzzleNumber } from '../lib/puzzles';
import { shareOrigin } from '../lib/puzzleLink';
import { daysUntilReset, FAILED_RESET_DAYS, nextPlayablePuzzleNumber, puzzleProgressService } from '../lib/puzzleProgress';
import { ShareButton } from './ShareButton';
import SoundToggle from './SoundToggle';
import { sound } from '../lib/sound';


type SlabPuzzleProps = {
  onHome: () => void;
  puzzle: Puzzle;
  slab: SlabData;
};

const SlabPuzzle: React.FC<SlabPuzzleProps> = ({ onHome, puzzle }) => {
  const { goToPuzzleNumber, goToArchive } = useNavigation();
  const puzzleNumber = getOfficialPuzzleNumber(puzzle.id);
  const location = useLocation();
  
  // Track puzzle start
  React.useEffect(() => {
    analytics.puzzleStarted(puzzle);
    sessionTracker.incrementPuzzleCount();
    // Set puzzle start time for analytics
    (window as any).puzzleStartTime = Date.now();
  }, [puzzle]);

  // Callback for when all slabs in a guess attempt are correct
  const handlePerfectGuess = React.useCallback(() => {
    setJustGotPerfectGuess(true);
  }, []);

  // Use the custom hook for all state management
  const {
    // State
    allSlabs,
    archivedSlabs,
    remainingGuesses,
    hasWon,
    evaluationResults,
    isInGuessSession,
    flashGuessButton,
    selectedSlabForMaker,
    colorblindMode,
    showArchivedSlabs,
    isInIndividualGuessMode,
    currentGuessIndex,
    guessCorrectCount,
    guessIncorrectCount,
    slabsToGuess,
    progress,
    isLoading,
    // Optimistic progress values (use these for immediate updates)
    optimisticAttempts,
    optimisticTotalCorrect,
    
    // Actions
    handleSlabCreate,
    handleSlabClick,
    handleSlabArchive,
    handleSlabUnarchive,
    handleSlabDelete,
    handleShuffle,
    handleSort,
    handleGuessClick,
    handleIndividualGuessSubmit,
    handleProceedToNext,
    handleWinNext,
    handleRevealRule,
    handleColorblindModeToggle,
    handleToggleArchivedSlabs,
    reorderSlabs,
    getSlabKey,
    getCurrentColors,
    getColorblindOverlay,
    evaluateSlab,
  } = useSlabGameState(puzzle, handlePerfectGuess);

  const fetchSolvedPuzzlesCount = React.useCallback(async () => {
    try {
      const count = await puzzleProgressService.getSolvedPuzzlesCount();
      setSolvedPuzzlesCount(count);
    } catch (error) {
      console.error('Failed to fetch solved puzzles count:', error);
      // Don't set count on error, leave it undefined
    }
  }, []);

  const checkNextPuzzleAvailability = React.useCallback(async () => {
    setHasNextPuzzle(puzzleNumber !== null && nextPlayablePuzzleNumber(puzzleNumber) !== null);
  }, [puzzleNumber]);

  // Track previous hasWon value to detect transitions (false -> true = new win)
  const prevHasWonRef = React.useRef(false);
  const isInitialLoadRef = React.useRef(true);
  
  // State for victory overlay (declared early so it can be used in useEffect)
  const [justGotPerfectGuess, setJustGotPerfectGuess] = React.useState(false);
  const [showVictoryOverlay, setShowVictoryOverlay] = React.useState(false);
  
  // Reset victory overlay and previous hasWon when puzzle changes
  React.useEffect(() => {
    setShowVictoryOverlay(false);
    setJustGotPerfectGuess(false);
    prevHasWonRef.current = false;
    isInitialLoadRef.current = true; // Mark as initial load to ignore first transition
  }, [puzzle.id]);

  // A soft ambient swell when a puzzle opens (its chord depends on the puzzle).
  const startedSoundRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!isLoading && startedSoundRef.current !== puzzle.id) {
      startedSoundRef.current = puzzle.id;
      sound.puzzleStart(puzzle.id);
    }
  }, [isLoading, puzzle.id]);

  // Sync prevHasWonRef with hasWon after initial load completes (when progress finishes loading)
  React.useEffect(() => {
    if (!isLoading && isInitialLoadRef.current) {
      // After progress loads, sync the ref with current hasWon value
      // This ensures restored hasWon=true doesn't trigger overlay
      prevHasWonRef.current = hasWon;
      isInitialLoadRef.current = false;
    }
  }, [isLoading, hasWon]);

  // Show/hide victory overlay based on win state transitions, perfect guess attempts, or when all guesses are used
  React.useEffect(() => {
    // Skip during initial load (prevents showing overlay from restored saved state)
    if (isInitialLoadRef.current) {
      return;
    }
    
    // Show overlay if:
    // 1. hasWon transitions from false to true (new win, not restored state), OR
    // 2. justGotPerfectGuess is true (all slabs correct in current guess attempt, even if already won), OR
    // 3. remainingGuesses === 0 (all guesses used, show "better luck next time" if didn't win)
    const isNewWin = hasWon && !prevHasWonRef.current;
    const allGuessesUsed = remainingGuesses === 0;
    
    if ((isNewWin || justGotPerfectGuess || allGuessesUsed) && !isInIndividualGuessMode) {
      if (isNewWin || justGotPerfectGuess) sound.win();
      else if (allGuessesUsed && !hasWon && !showVictoryOverlay) sound.outOfGuesses();
      setShowVictoryOverlay(true);
      // Check if there's a next puzzle available
      checkNextPuzzleAvailability();
      // Fetch solved puzzles count
      fetchSolvedPuzzlesCount();
      // Reset the perfect guess flag after showing overlay
      if (justGotPerfectGuess) {
        setJustGotPerfectGuess(false);
      }
    } else if (!hasWon && !justGotPerfectGuess && remainingGuesses > 0) {
      // Hide overlay when hasWon becomes false, no perfect guess, and still have guesses
      setShowVictoryOverlay(false);
    }
    
    // Update previous value (but not during initial load)
    if (!isInitialLoadRef.current) {
      prevHasWonRef.current = hasWon;
    }
  }, [hasWon, justGotPerfectGuess, remainingGuesses, isInIndividualGuessMode, isLoading, checkNextPuzzleAvailability, fetchSolvedPuzzlesCount]);

  // Scroll detection for scroll-to-top button (always active, independent)
  React.useEffect(() => {
    const checkScrollTop = () => {
      // The page scrolls on #root, not window (see index.css)
      const rootElement = document.getElementById('root');
      const scrollTop = rootElement?.scrollTop 
        || window.pageYOffset 
        || document.documentElement.scrollTop 
        || document.body.scrollTop 
        || 0;
      const shouldShowUp = scrollTop > 150;
      setShowScrollToTop(shouldShowUp);
    };

    // Initial check
    checkScrollTop();

    // Listen to scroll on #root element (the actual scrollable container)
    const rootElement = document.getElementById('root');
    if (rootElement) {
      rootElement.addEventListener('scroll', checkScrollTop, { passive: true });
    }
    
    // Also listen to window scroll as fallback
    window.addEventListener('scroll', checkScrollTop, { passive: true });
    window.addEventListener('resize', checkScrollTop, { passive: true });

    return () => {
      if (rootElement) {
        rootElement.removeEventListener('scroll', checkScrollTop);
      }
      window.removeEventListener('scroll', checkScrollTop);
      window.removeEventListener('resize', checkScrollTop);
    };
  }, []); // Empty deps - always runs once on mount

  // Scroll detection for showing/hiding the scroll-to-slabs button
  React.useEffect(() => {
    const checkScrollVisibility = () => {
      // Check scroll-to-slabs button visibility (only if refs exist)
      if (!slabListRef.current || !containerRef.current) return;
      const slabListRect = slabListRef.current.getBoundingClientRect();
      const viewportHeight = window.innerHeight;
      const isSlabListVisible = slabListRect.top < 0 || slabListRect.bottom < viewportHeight + 5;
      const shouldShowDown = allSlabs.length > 0 && !isSlabListVisible;
      setShowScrollToSlabs(shouldShowDown);
    };

    // Find the actual scrollable element
    const findScrollableElement = () => {
      let element: HTMLElement | null = containerRef.current;
      while (element && element !== document.body) {
        const style = window.getComputedStyle(element);
        const overflow = style.overflow + style.overflowY + style.overflowX;
        if (overflow.includes('scroll') || overflow.includes('auto')) {
          return element;
        }
        element = element.parentElement;
      }
      return window;
    };

    // Initial check
    checkScrollVisibility();

    // Set up scroll listener
    const handleScroll = () => {
      checkScrollVisibility();
    };

    const scrollableElement = findScrollableElement();
    
    // Add listeners to the actual scrollable element
    if (scrollableElement === window) {
      window.addEventListener('scroll', handleScroll, { passive: true });
    } else {
      scrollableElement.addEventListener('scroll', handleScroll, { passive: true });
    }
    
    // Also listen to window resize
    window.addEventListener('resize', handleScroll, { passive: true });

    return () => {
      if (scrollableElement === window) {
        window.removeEventListener('scroll', handleScroll);
      } else {
        scrollableElement.removeEventListener('scroll', handleScroll);
      }
      window.removeEventListener('resize', handleScroll);
    };
  }, [allSlabs.length]);

  // Local state for drag and drop
  const [localDraggedIndex, setLocalDraggedIndex] = React.useState<number | null>(null);
  
  // State for scroll-to-slab functionality
  const [showScrollToSlabs, setShowScrollToSlabs] = React.useState(false);
  const [showScrollToTop, setShowScrollToTop] = React.useState(false);
  const slabListRef = React.useRef<HTMLDivElement>(null);
  const containerRef = React.useRef<HTMLDivElement>(null);
  
  
  // State for victory overlay (other state)
  const [hasNextPuzzle, setHasNextPuzzle] = React.useState(true);
  const [solvedPuzzlesCount, setSolvedPuzzlesCount] = React.useState<number | undefined>(undefined);

  // Gesture handler for archived slabs (selection only, no drag)
  const bindArchivedGestures = useGesture({
    onClick: ({ event, args }) => {
      const [, slab] = args as [number, SlabData];
      // Check if the click is on action buttons
      const target = event.target as HTMLElement;
      if (target.closest('[data-unarchive-button]') || target.closest('[data-delete-button]')) {
        return; // Let the button handle the action
      }
      
      // Otherwise, select the slab
      event.stopPropagation();
      handleSlabClick(slab);
    }
  });



  // Function to calculate target index based on drop position
  const calculateTargetIndex = (clientX: number, clientY: number, draggedIndex: number): number => {
    const container = document.querySelector('[data-slab-container]') as HTMLElement;
    if (!container) return draggedIndex;

    const containerRect = container.getBoundingClientRect();
    const slabElements = container.querySelectorAll('[data-slab-index]');
    
    if (slabElements.length === 0) return 0;

    // Calculate which row the drop position is in
    // Tiles grow on wider screens, so measure them rather than assume a size.
    const slabSize = (slabElements[0] as HTMLElement).getBoundingClientRect().width;
    const gap = parseFloat(getComputedStyle(container).columnGap) || 8;
    const totalSlabWidth = slabSize + gap;
    
    // Find the row index
    const relativeY = clientY - containerRect.top;
    const rowIndex = Math.floor(relativeY / (slabSize + gap));
    
    // Find the column index within the row
    const relativeX = clientX - containerRect.left;
    const colIndex = Math.floor(relativeX / totalSlabWidth);
    
    // Calculate the target index
    const slabsPerRow = Math.floor(containerRect.width / totalSlabWidth);
    const targetIndex = Math.min(rowIndex * slabsPerRow + colIndex, allSlabs.length);
    
    // If dropping on a slab, determine if we should place before or after
    const element = document.elementFromPoint(clientX, clientY);
    if (element) {
      const dropTarget = element.closest('[data-slab-index]');
      if (dropTarget) {
        const dropTargetIndex = parseInt(dropTarget.getAttribute('data-slab-index') || '0');
        const dropTargetRect = dropTarget.getBoundingClientRect();
        const dropTargetCenterX = dropTargetRect.left + dropTargetRect.width / 2;
        
        // If dropping on the left half of the target slab, place before it
        // If dropping on the right half, place after it
        if (clientX < dropTargetCenterX) {
          return dropTargetIndex;
        } else {
          return dropTargetIndex + 1;
        }
      }
    }
    
    // For empty space drops, use the calculated grid position
    // Ensure we don't drop on the same position
    if (targetIndex === draggedIndex) return draggedIndex;
    if (targetIndex === draggedIndex + 1) return draggedIndex;
    
    // Adjust for the fact that we're removing the dragged item first
    return targetIndex > draggedIndex ? targetIndex - 1 : targetIndex;
  };

  // Universal gesture handler using react-use-gesture
  const bindGestures = useGesture({
    onDrag: ({ first, last, event, args }) => {
      const [index] = args as [number];
      if (first) {
        setLocalDraggedIndex(index);
      }
      
      if (last) {
        // Find drop target
        const clientX = 'clientX' in event ? event.clientX : ('touches' in event ? event.touches?.[0]?.clientX : undefined);
        const clientY = 'clientY' in event ? event.clientY : ('touches' in event ? event.touches?.[0]?.clientY : undefined);
        
        if (clientX !== undefined && clientY !== undefined) {
          // Use the same calculation for all drops (on slabs or empty space)
          const targetIndex = calculateTargetIndex(clientX, clientY, index);
          if (targetIndex !== index && targetIndex >= 0 && targetIndex <= allSlabs.length) {
            reorderSlabs(index, targetIndex);
          }
        }
        setLocalDraggedIndex(null);
      }
    },
    onClick: ({ event, args }) => {
      const [, slab] = args as [number, SlabData];
      // Handle click regardless of drag state - the drag threshold should prevent false drags
      event.stopPropagation();
      handleSlabClick(slab);
    },
    onPointerDown: ({ event, args }) => {
      const [, slab] = args as [number, SlabData];
      // Check if the click is on the archive button and prevent gesture handling
      const target = event.target as HTMLElement;
      if (target.closest('[data-archive-button]')) {
        event.stopPropagation();
        // Don't handle archive here - let the button's onClick handle it
        return;
      }
      
      // Immediately select the slab on touch down for mobile
      // This provides instant feedback while still allowing drag functionality
      event.stopPropagation();
      handleSlabClick(slab);
    }
  }, {
    drag: {
      filterTaps: false, // Allow tap events even when drag is detected
      threshold: 15, // Increase threshold to reduce false drag detection on mobile
    }
  });


  // Helper function to check if a slab is part of the puzzle definition
  const isSlabInPuzzleDefinition = React.useCallback((slab: SlabData): boolean => {
    // Deserialize puzzle examples if needed
    const deserializePuzzleExamples = (examples: any[]): SlabData[] => {
      if (!examples || !Array.isArray(examples)) {
        return [];
      }
      return examples.map((example: any) => {
        const isSerialized = example && typeof example === 'object' && 'grid' in example && 'colors' in example;
        if (isSerialized) {
          return deserializeSlab(example);
        }
        return example;
      });
    };

    const shownSlabs = deserializePuzzleExamples(puzzle.shown_examples || []);
    const hiddenSlabs = deserializePuzzleExamples(puzzle.hidden_examples || []);
    const allPuzzleSlabs = [...shownSlabs, ...hiddenSlabs];

    // Check if the slab matches any slab in the puzzle definition
    return allPuzzleSlabs.some(puzzleSlab => areSlabsEqual(slab, puzzleSlab));
  }, [puzzle.shown_examples, puzzle.hidden_examples]);

  const scrollToSlabList = () => {
    if (slabListRef.current) {
      slabListRef.current.scrollIntoView({ 
        behavior: 'smooth', 
        block: 'start' 
      });
    }
  };

  const scrollToTop = () => {
    // The page scrolls on #root, not window (see index.css)
    const rootElement = document.getElementById('root');
    if (rootElement) {
      rootElement.scrollTo({
        top: 0,
        behavior: 'smooth'
      });
    } else {
      // Fallback to window scroll
      window.scrollTo({
        top: 0,
        behavior: 'smooth'
      });
    }
  };


  const handleVictoryKeepPlaying = () => {
    setShowVictoryOverlay(false);
    setJustGotPerfectGuess(false);
    // Automatically start the next guess
    if (remainingGuesses > 0) sound.guessStart();
    handleGuessClick();
  };

  const handleVictoryNextPuzzle = async () => {
    setShowVictoryOverlay(false);
    // The next unsolved, unfailed puzzle (checked now, so this one's result counts).
    const next = puzzleNumber !== null ? nextPlayablePuzzleNumber(puzzleNumber) : null;
    if (next !== null) {
      goToPuzzleNumber(next);
    } else {
      goToArchive();
    }
  };

  const handleShare = async () => {
    // Official puzzles share as /puzzle/<number>; a community puzzle's data
    // lives in the fragment, so its link is the current URL.
    const path = puzzleNumber !== null
      ? `/puzzle/${puzzleNumber}`
      : location.pathname + location.hash;
    await sharePuzzleLink(`${shareOrigin()}${path}`, puzzle.name);
  };



  return (
    <div className="w-full" ref={containerRef}>
      {/* Puzzle Information */}
      <div className="p-3 md:px-5 md:py-4 bg-gray-100 rounded-lg md:rounded-xl flex justify-between items-center md:[&_svg]:w-7 md:[&_svg]:h-7">
        <div className="flex items-center gap-3">
          <button
            className="px-2 py-1 rounded text-sm hover:bg-gray-200"
            onClick={onHome}
            title="Back to levels"
            aria-label="Go back"
          >
            <FiArrowLeft size="1.25rem" />
          </button>
          <div className="flex flex-col gap-1">
            <h2 className="text-lg md:text-3xl font-semibold md:font-bold flex items-center gap-2">
              {puzzle.name}
            </h2>
            {/* Difficulty indicator */}
            {puzzle.difficulty && (
              <DifficultyIndicator 
                difficulty={puzzle.difficulty} 
                size="medium"
                showTooltip={true}
              />
            )}
          </div>
          {/* Progress indicators */}
          {progress && (
            <div className="flex items-center gap-2 text-sm text-gray-600">
              <div className="flex items-center">
                {Array.from({ length: progress.trophies }, (_, i) => (
                  <FiAward key={i} className="text-yellow-500 fill-yellow-300" size="1rem" />
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="flex items-center gap-3 md:gap-5">
          <div className="text-sm md:text-lg text-gray-600">
            {puzzleNumber !== null ? `Puzzle #${puzzleNumber}` : 'Community puzzle'}
          </div>
          <ShareButton
            onClick={handleShare}
            title="Share puzzle"
            ariaLabel="Share puzzle"
            size={20}
            variant="icon"
          />
          <SoundToggle className="-mx-1" />
          <button
            className="px-2 py-1 rounded text-sm hover:bg-gray-200 transition-colors flex items-center gap-1"
            onClick={() => {
              handleColorblindModeToggle();
              analytics.colorblindModeToggled(colorblindMode);
            }}
            title={`Colorblind mode: ${colorblindMode === 'none' ? 'None' : colorblindMode === 'icon' ? 'Icons' : colorblindMode === 'number' ? 'Numbers' : 'Letters'}`}
            aria-label={`Toggle colorblind mode: ${colorblindMode}`}
          >
            <FiMonitor 
              size="1.25rem" 
              className={colorblindMode === 'none' ? "text-blue-500" : "text-orange-500"} 
            />
            {colorblindMode !== 'none' && (
              <span className="text-xs font-mono">
                {colorblindMode === 'icon' ? '●≈▲' : colorblindMode === 'number' ? '123' : 'abc'}
              </span>
            )}
          </button>
        </div>
      </div>
      
      {/* Stacked on phones and portrait tablets; side by side on wide screens. */}
      <div className="xl:flex xl:items-start xl:gap-4">
      <div className="xl:w-1/2 xl:flex-shrink-0 xl:sticky xl:top-0">
      {/* Show IndividualSlabGuesser when in individual guess mode, otherwise show SlabMaker */}
      {isInIndividualGuessMode ? (
        <IndividualSlabGuesser
          currentSlab={slabsToGuess[currentGuessIndex]}
          currentIndex={currentGuessIndex}
          totalSlabs={slabsToGuess.length}
          correctCount={guessCorrectCount}
          incorrectCount={guessIncorrectCount}
          onGuessSubmit={handleIndividualGuessSubmit}
          onProceedToNext={handleProceedToNext}
          onWinNext={handleWinNext}
          colors={getCurrentColors()}
          colorblindMode={colorblindMode}
          getColorblindOverlay={getColorblindOverlay}
          levelAttempts={optimisticAttempts}
        />
      ) : (
        <SlabMaker 
          onCreate={handleSlabCreate} 
          onGuess={handleGuessClick}
          guessCount={remainingGuesses}
          maxGuesses={3}
          hasWon={hasWon}
          flashGuessButton={flashGuessButton}
          isInGuessSession={isInGuessSession}
          initialSlab={selectedSlabForMaker || undefined}
          colors={getCurrentColors()}
          colorblindMode={colorblindMode}
          getColorblindOverlay={getColorblindOverlay}
          puzzle={puzzle}
          showRuleButton={remainingGuesses <= 0}
          onShowRuleModal={() => setShowVictoryOverlay(true)}
          onEvaluate={evaluateSlab}
        />
      )}
      </div>

      {/* Floating Scroll Buttons */}
      <ScrollButton
        onClick={scrollToTop}
        isVisible={showScrollToTop}
        direction="up"
        position="right"
        title="Scroll to top"
        ariaLabel="Scroll to top of page"
      />
      <ScrollButton
        onClick={scrollToSlabList}
        isVisible={showScrollToSlabs}
        direction="down"
        position="right"
        title="Scroll to slab list"
        ariaLabel="Scroll to slab list"
      />

      <div className="xl:flex-1 xl:min-w-0 xl:pt-4">
      {/* All Slabs */}
      {allSlabs.length > 0 && (
        <div ref={slabListRef}>
          <div className="bg-gray-200 p-2 rounded-lg">
            <div className="flex">
              <div 
                className="flex flex-wrap gap-2 md:gap-3 justify-center flex-1"
                style={{ alignContent: 'flex-start' }}
                data-slab-container
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  console.log('Container drop event');
                }}
              >
              {allSlabs.map((slab, index) => {
                const key = getSlabKey(slab);
                const evaluationResult = evaluationResults.get(key);
                const isDraggingThis = localDraggedIndex === index;
                
                return (
                  <div 
                    key={index} 
                    className="flex flex-col relative w-20 h-20 md:w-32 md:h-32"
                    data-slab-index={index}
                    {...bindGestures(index, slab)}
                    style={{
                      opacity: isDraggingThis ? 0.5 : 1,
                      transform: isDraggingThis ? 'scale(0.95)' : 'scale(1)',
                      transition: 'all 0.2s ease',
                      cursor: 'grab',
                      touchAction: 'none',
                      flexShrink: 0
                    }}
                  >
                    <div 
                      className="group rounded-sm cursor-move relative w-full h-full hover:ring-2 hover:ring-blue-400 hover:ring-opacity-50"
                      title="Click to edit in SlabMaker"
                    >
                      <Slab 
                        slab={slab} 
                        size="small" 
                        className="w-full h-full" 
                        colors={getCurrentColors()}
                        colorblindMode={colorblindMode}
                        getColorblindOverlay={getColorblindOverlay}
                      />
                      {/* Evaluation annotation directly on slab */}
                      <div 
                        className="absolute"
                        style={{
                          top: '-8px',
                          right: '-8px',
                          color: '#000000',
                          filter: 'drop-shadow(1px 1px 0 white) drop-shadow(-1px -1px 0 white) drop-shadow(1px -1px 0 white) drop-shadow(-1px 1px 0 white)'
                        }}
                      >
                        {evaluationResult === undefined ? (
                          <FiHelpCircle size="1rem" className="text-gray-500" />
                        ) : evaluationResult ? (
                          <FiStar size="1rem" className="fill-yellow-400 text-yellow-500" />
                        ) : (
                          <FiX size="1rem" className="text-gray-500" />
                        )}
                      </div>
                      {/* Archive button */}
                      <button
                        data-archive-button
                        className={`absolute top-1 left-1 p-1 rounded-full bg-white/80 hover:bg-white text-gray-600 hover:text-gray-800 transition-colors ${
                          selectedSlabForMaker && areSlabsEqual(selectedSlabForMaker, slab) 
                            ? 'opacity-100' 
                            : 'opacity-0 group-hover:opacity-100'
                        }`}
                        title="Archive this slab"
                        aria-label="Archive slab"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSlabArchive(slab);
                        }}
                      >
                        <FiEyeOff size="0.75rem" />
                      </button>
                    </div>
                  </div>
                );
              })}
              </div>
              
              {/* Right gutter with shuffle and sort buttons */}
              <div className="flex flex-col gap-2 ml-2">
                <button
                  className="px-2 py-2 rounded text-sm bg-gray-100 hover:bg-gray-200 flex items-center justify-center w-8 h-8 md:w-12 md:h-12 md:rounded-lg md:[&_svg]:w-5 md:[&_svg]:h-5"
                  onClick={() => {
                    if (puzzle) analytics.slabsShuffled(puzzle);
                    handleShuffle();
                  }}
                  title="Randomize slab order"
                >
                  <PiShuffleBold size="0.875rem" />
                </button>
                <button
                  className="px-2 py-2 rounded text-sm bg-gray-100 hover:bg-gray-200 flex items-center justify-center w-8 h-8 md:w-12 md:h-12 md:rounded-lg md:[&_svg]:w-5 md:[&_svg]:h-5"
                  onClick={() => {
                    if (puzzle) analytics.slabsSorted(puzzle);
                    handleSort();
                  }}
                  title="Sort by evaluation (black first, then white)"
                >
                  <FaArrowDownUpAcrossLine size="0.875rem" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Archived Slabs Section */}
      {archivedSlabs.length > 0 && (
        <div className="mt-4">
          <button
            className="flex items-center gap-2 px-3 py-2 bg-gray-100 hover:bg-gray-200 rounded-lg text-sm md:text-base font-medium transition-colors w-full"
            onClick={handleToggleArchivedSlabs}
            aria-label={showArchivedSlabs ? "Hide archived slabs" : "Show archived slabs"}
          >
            <FiEyeOff size="1rem" />
            <span>Archived Slabs ({archivedSlabs.length})</span>
            <span className={`ml-auto transition-transform ${showArchivedSlabs ? 'rotate-180' : ''}`}>
              ▼
            </span>
          </button>
          
          {showArchivedSlabs && (
            <div className="mt-2 bg-gray-200 p-2 rounded-lg">
              <div className="flex flex-wrap gap-2 md:gap-3 justify-center pr-4">
                {archivedSlabs.map((slab, index) => {
                  const key = getSlabKey(slab);
                  const evaluationResult = evaluationResults.get(key);
                  
                  return (
                    <div 
                      key={index} 
                      className="flex flex-col relative w-20 h-20 md:w-32 md:h-32"
                      {...bindArchivedGestures(index, slab)}
                    >
                      <div 
                        className="group rounded-sm cursor-pointer relative w-full h-full hover:ring-2 hover:ring-green-400 hover:ring-opacity-50"
                        title="Click to select"
                      >
                        <Slab 
                          slab={slab} 
                          size="small" 
                          className="w-full h-full opacity-60" 
                          colors={getCurrentColors()}
                          colorblindMode={colorblindMode}
                          getColorblindOverlay={getColorblindOverlay}
                        />
                        {/* Evaluation annotation for archived slabs */}
                        <div 
                          className="absolute"
                          style={{
                            top: '-8px',
                            right: '-8px',
                            color: '#000000',
                            filter: 'drop-shadow(1px 1px 0 white) drop-shadow(-1px -1px 0 white) drop-shadow(1px -1px 0 white) drop-shadow(-1px 1px 0 white)'
                          }}
                        >
                          {evaluationResult === undefined ? (
                            <FiHelpCircle size="1rem" className="text-gray-500" />
                          ) : evaluationResult ? (
                            <FiStar size="1rem" className="fill-yellow-400 text-yellow-500" />
                          ) : (
                            <FiX size="1rem" className="text-gray-500" />
                          )}
                        </div>
                        {/* Action buttons - only show when selected */}
                        {selectedSlabForMaker && areSlabsEqual(selectedSlabForMaker, slab) && (
                          <>
                            {/* Unarchive button */}
                            <button
                              data-unarchive-button
                              className="absolute top-1 left-1 p-1 rounded-full bg-white/80 hover:bg-white text-gray-600 hover:text-green-600 transition-colors"
                              title="Unarchive this slab"
                              aria-label="Unarchive slab"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSlabUnarchive(slab);
                              }}
                            >
                              <FiEyeOff size="0.75rem" className="rotate-180" />
                            </button>
                            {/* Delete button - only show if slab is not in puzzle definition */}
                            {!isSlabInPuzzleDefinition(slab) && (
                              <button
                                data-delete-button
                                className="absolute top-1 right-1 p-1 rounded-full bg-white/80 hover:bg-white text-gray-600 hover:text-red-600 transition-colors"
                                title="Delete this slab permanently"
                                aria-label="Delete slab"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSlabDelete(slab);
                                }}
                              >
                                <FiTrash2 size="0.75rem" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
      </div>
      </div>

      {/* Victory Overlay */}
      <VictoryOverlay
        isOpen={showVictoryOverlay}
        onKeepPlaying={handleVictoryKeepPlaying}
        onRevealRule={handleRevealRule}
        onNextPuzzle={handleVictoryNextPuzzle}
        onGoToArchive={goToArchive}
        remainingGuesses={remainingGuesses}
        puzzleName={puzzle.name}
        ruleDescription={puzzle.rule_description || ''}
        hasNextPuzzle={hasNextPuzzle}
        solvedPuzzlesCount={solvedPuzzlesCount}
        slabsCount={allSlabs.length}
        hasWon={hasWon}
        totalCorrect={optimisticTotalCorrect}
        attempts={optimisticAttempts}
        hiddenCount={puzzle.hidden_examples?.length ?? 15}
        resetInDays={
          // Progress may still be syncing right after the last guess.
          !hasWon && remainingGuesses === 0 ? (daysUntilReset(progress) ?? FAILED_RESET_DAYS) : null
        }
      />


    </div>
  );
};

export default SlabPuzzle;
