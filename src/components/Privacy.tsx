import React from 'react';
import AppHeader from './AppHeader';
import { useNavigation } from '../utils/navigation';

const Privacy: React.FC = () => {
  const { goHome } = useNavigation();

  return (
    <div className="w-full max-w-md md:max-w-2xl mx-auto p-4 md:p-8">
      {/* App Header */}
      <AppHeader onBack={goHome} showBackButton={true} titleSize="large" />

      {/* Privacy Policy Content */}
      <div className="prose prose-sm max-w-none">
        <div className="text-gray-800 leading-relaxed">
          <h2 className="text-2xl font-bold mt-6 mb-4">Privacy Policy</h2>

          <h3 className="text-xl font-semibold mt-6 mb-3">Information We Collect</h3>
          
          <p className="mt-4">
            Slab 17 has no accounts and does not collect personal information.
          </p>
          <ul className="list-disc pl-6 mt-4 space-y-2">
            <li><strong>Gameplay data stays on your device.</strong> Your puzzle progress, trophies, and the puzzles you
              make are stored only on your device. They are never uploaded to us.</li>
            <li><strong>Shared puzzles live in their links.</strong> When you make a puzzle, the entire puzzle is packed
              into its share link. We don&apos;t store it, and anyone you give the link to can play it. The puzzle part of
              the link comes after the &quot;#&quot;, which browsers do not send to our web server.</li>
            <li><strong>No analytics.</strong> The app does not send usage analytics or tracking data.</li>
          </ul>
          <h3 className="text-xl font-semibold mt-6 mb-3">Third-Party Sharing</h3>
          <p className="mt-4">
            We do not sell, trade, or share your information with any third parties.
          </p>
          <h3 className="text-xl font-semibold mt-6 mb-3">Data deletion</h3>
          <p className="mt-4">
            Because your data is only on your device, you can delete it at any time by uninstalling the app, clearing
            your browser&apos;s site data, or using the button on our{' '}
            <a href="/delete" className="text-blue-600 underline">
              data deletion page
            </a>
            .
          </p>
          <h3 className="text-xl font-semibold mt-6 mb-3">Contact</h3>
          
          <p className="mt-4">
            If you have any questions about this privacy policy, please contact us at contact hi ạt slab ɗοt com.
          </p>

          <p className="mt-6 text-sm text-gray-600">
            Last updated: {new Date().toLocaleDateString()}
          </p>
        </div>
      </div>
    </div>
  );
};

export default Privacy;

