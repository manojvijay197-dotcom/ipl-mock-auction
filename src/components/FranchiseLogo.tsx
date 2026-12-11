import { useState } from 'react';
import type { FranchiseCode } from '@shared/types';
import { FRANCHISE_MAP } from '@shared/constants';

interface FranchiseLogoProps {
  code: FranchiseCode;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZES = {
  xs: 'w-6 h-6 text-[10px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-12 h-12 text-sm',
  lg: 'w-16 h-16 text-base',
};

export function FranchiseLogo({ code, size = 'md', className = '' }: FranchiseLogoProps) {
  const [imgState, setImgState] = useState<'loading' | 'loaded' | 'error'>('loading');
  const info = FRANCHISE_MAP[code];

  return (
    <div
      className={`relative rounded-xl flex items-center justify-center shrink-0 overflow-hidden border shadow-sm ${SIZES[size]} ${className}`}
      style={{
        background: `linear-gradient(135deg, ${info.primaryColor}45 0%, ${info.secondaryColor}CC 100%)`,
        borderColor: `${info.primaryColor}80`,
      }}
      title={info.name}
    >
      {/* Crisp instant crest fallback shown immediately until/unless official logo loads */}
      {imgState !== 'loaded' && (
        <span
          className="font-display font-black tracking-tight select-none drop-shadow-sm"
          style={{ color: info.primaryColor === '#1B2133' ? '#F5C84C' : '#FFFFFF' }}
        >
          {code}
        </span>
      )}
      {imgState !== 'error' && (
        <img
          src={info.logoUrl}
          alt={info.name}
          loading="lazy"
          onLoad={() => setImgState('loaded')}
          onError={() => setImgState('error')}
          className={`w-[82%] h-[82%] object-contain drop-shadow transition-opacity duration-200 ${
            imgState === 'loaded' ? 'opacity-100' : 'opacity-0 absolute inset-0 m-auto pointer-events-none'
          }`}
        />
      )}
    </div>
  );
}
