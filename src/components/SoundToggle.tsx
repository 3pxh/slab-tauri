import React from 'react';
import { FiVolume2, FiVolumeX } from 'react-icons/fi';
import { isMuted, onMuteChange, setMuted } from '../lib/sound';

// Mute / unmute all sound effects. The choice is remembered on this device.
const SoundToggle: React.FC<{ className?: string }> = ({ className = '' }) => {
  const [muted, setMutedState] = React.useState(isMuted);
  React.useEffect(() => onMuteChange(setMutedState), []);
  const label = muted ? 'Turn sound on' : 'Mute sound';
  return (
    <button
      data-sound="self"
      onClick={() => setMuted(!muted)}
      className={`p-2 rounded-lg text-gray-500 hover:text-gray-800 hover:bg-gray-100 transition-colors ${className}`}
      title={label}
      aria-label={label}
      aria-pressed={muted}
    >
      {muted ? <FiVolumeX size="1.25rem" /> : <FiVolume2 size="1.25rem" />}
    </button>
  );
};

export default SoundToggle;
