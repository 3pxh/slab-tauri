import React from 'react';
import AppHeader from './AppHeader';
import { useNavigation } from '../utils/navigation';
import { clearAllProgress } from '../lib/puzzleProgress';
import { clearMyPuzzles } from '../lib/myPuzzles';

const Delete: React.FC = () => {
  const { goHome } = useNavigation();
  const [confirming, setConfirming] = React.useState(false);
  const [cleared, setCleared] = React.useState(false);

  const handleClear = () => {
    clearAllProgress();
    clearMyPuzzles();
    setConfirming(false);
    setCleared(true);
  };

  return (
    <div className="w-full max-w-md md:max-w-2xl mx-auto p-4 md:p-8">
      <AppHeader onBack={goHome} showBackButton={true} titleSize="large" />

      <div className="prose prose-sm max-w-none">
        <div className="text-gray-800 leading-relaxed">
          <h2 className="text-2xl font-bold mt-6 mb-2">Delete your data</h2>
          <p className="mt-2">
            Slab 17 has no accounts. Your puzzle progress and the list of puzzles you&apos;ve made are stored only on
            this device, so you can remove them yourself at any time:
          </p>
          <ul className="list-disc pl-6 mt-2 space-y-1">
            <li>Uninstall the app, or clear your browser&apos;s data for this site; or</li>
            <li>Use the button below to erase it now.</li>
          </ul>

          <div className="mt-4">
            {cleared ? (
              <p className="text-green-700 font-medium">Your Slab 17 data on this device has been erased.</p>
            ) : confirming ? (
              <div className="flex gap-2">
                <button
                  onClick={handleClear}
                  className="flex-1 bg-red-600 hover:bg-red-700 text-white px-3 py-2 rounded-md text-sm"
                >
                  Yes, erase everything
                </button>
                <button
                  onClick={() => setConfirming(false)}
                  className="px-3 py-2 border border-gray-300 rounded-md text-sm hover:bg-gray-50"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                onClick={() => setConfirming(true)}
                className="w-full bg-red-600 hover:bg-red-700 text-white px-3 py-2 rounded-md text-sm"
              >
                Erase my data on this device
              </button>
            )}
          </div>

          <p className="mt-4">
            Puzzles you shared live inside their links, so they can&apos;t be recalled once sent, but erasing your data
            removes them from this device.
          </p>

          <h3 className="text-xl font-semibold mt-6 mb-2">Accounts from older versions</h3>
          <p className="mt-2">
            Earlier versions of Slab 17 could save progress to an online account. If you had one and want it deleted,
            contact support and we&apos;ll remove it.
          </p>

          <h3 className="text-xl font-semibold mt-6 mb-2">Need help?</h3>
          <p className="mt-2">
            If you have any questions about your data, please reach out.
          </p>
          <p className="mt-2">
            <a href="/support" className="text-blue-600 underline">
              Contact support
            </a>{' '}
            or review our{' '}
            <a href="/privacy" className="text-blue-600 underline">
              privacy policy
            </a>{' '}
            for more information about how we handle your data.
          </p>

          <p className="mt-6 text-sm text-gray-600">
            Last updated: {new Date().toLocaleDateString()}
          </p>
        </div>
      </div>
    </div>
  );
};

export default Delete;


