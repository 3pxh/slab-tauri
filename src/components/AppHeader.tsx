import React from 'react';
import { FiArrowLeft } from 'react-icons/fi';
import favicon from '../assets/favicon.png';
import SoundToggle from './SoundToggle';

interface AppHeaderProps {
  onBack?: () => void;
  showBackButton?: boolean;
  titleSize?: 'large' | 'medium';
}

const AppHeader: React.FC<AppHeaderProps> = ({ 
  onBack, 
  showBackButton = false, 
  titleSize = 'medium' 
}) => {
  const titleClass = titleSize === 'large' ? 'text-4xl md:text-5xl' : 'text-3xl';
  const iconSize = titleSize === 'large' ? 'w-16 h-16 md:w-20 md:h-20' : 'w-12 h-12';
  const iconMargin = titleSize === 'large' ? 'mr-4' : 'mr-3';

  return (
    <div className="flex items-center mb-6">
      {showBackButton && onBack && (
        <button
          onClick={onBack}
          className="flex items-center text-gray-600 hover:text-gray-800 transition-colors duration-200 mr-4"
        >
          <FiArrowLeft size="1.25rem" />
        </button>
      )}
      
      <div className="flex items-center">
        <img 
          src={favicon} 
          alt="Slab! App Icon" 
          className={`${iconSize} rounded-lg ${iconMargin}`}
        />
        <div>
          <h1 className={`${titleClass} font-bold text-gray-800`}>Slab 17</h1>
          <p className={`text-sm text-gray-600 italic ${titleSize === 'large' ? 'md:text-base' : ''}`}>a philosophical puzzle game</p>
        </div>
      </div>
      <SoundToggle className="ml-auto self-start" />
    </div>
  );
};

export default AppHeader;
