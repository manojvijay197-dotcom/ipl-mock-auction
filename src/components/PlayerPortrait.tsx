import { useState } from 'react';

interface PlayerPortraitProps {
  imageUrl?: string | null;
  playerName: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<PlayerPortraitProps['size']>, string> = {
  sm: 'w-11 h-11 rounded-lg',
  md: 'w-16 h-16 rounded-xl',
  lg: 'w-32 h-32 sm:w-40 sm:h-40 rounded-2xl',
  xl: 'w-40 h-44 sm:w-52 sm:h-56 rounded-2xl',
};

/**
 * Consistent, professional humanized male cricket-player avatar SVG.
 * Used identically across all players without a verified external photo,
 * and as an automatic fallback if any external photo fails to load.
 */
function HumanizedCricketAvatar({ label }: { label: string }) {
  return (
    <svg
      viewBox="0 0 200 220"
      role="img"
      aria-label={`${label} — Cricket Player Avatar`}
      className="w-full h-full object-cover select-none"
    >
      <defs>
        <radialGradient id="avatarSpotlight" cx="50%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#1E3A8A" stopOpacity="0.85" />
          <stop offset="55%" stopColor="#0F1B3D" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#070D1F" stopOpacity="1" />
        </radialGradient>
        <linearGradient id="jerseyGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1D4ED8" />
          <stop offset="55%" stopColor="#1E3A8A" />
          <stop offset="100%" stopColor="#0F172A" />
        </linearGradient>
        <linearGradient id="skinGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#D6A37A" />
          <stop offset="100%" stopColor="#B88058" />
        </linearGradient>
        <linearGradient id="goldTrim" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#B89027" />
          <stop offset="50%" stopColor="#F5C84C" />
          <stop offset="100%" stopColor="#B89027" />
        </linearGradient>
      </defs>

      {/* Stadium Backdrop */}
      <rect width="200" height="220" fill="url(#avatarSpotlight)" />
      <circle cx="100" cy="70" r="68" fill="#D4AF37" fillOpacity="0.08" />

      {/* Subtle Cricket Bat Silhouette Behind Right Shoulder */}
      <g opacity="0.22" transform="rotate(24 152 130)">
        <rect x="148" y="34" width="6" height="44" rx="3" fill="#E2E8F0" />
        <rect x="141" y="76" width="20" height="96" rx="4" fill="#F8FAFC" />
      </g>

      {/* Athletic Shoulders & Cricket Jersey */}
      <path
        d="M24 220 C26 172 48 150 78 144 L100 156 L122 144 C152 150 174 172 176 220 Z"
        fill="url(#jerseyGrad)"
      />
      {/* Jersey Shoulder Piping */}
      <path
        d="M36 184 Q60 156 80 148 M164 184 Q140 156 120 148"
        stroke="url(#goldTrim)"
        strokeWidth="3.5"
        strokeLinecap="round"
        fill="none"
      />
      {/* Jersey Collar */}
      <path
        d="M78 144 L100 167 L122 144 L115 138 L100 154 L85 138 Z"
        fill="#0B1226"
        stroke="#F5C84C"
        strokeWidth="1.5"
      />
      {/* Subtle Jersey Chest Emblem */}
      <circle cx="128" cy="182" r="8" fill="#D4AF37" fillOpacity="0.85" />
      <circle cx="128" cy="182" r="4.5" fill="#0B1226" />

      {/* Neck */}
      <path
        d="M86 118 L86 146 Q100 156 114 146 L114 118 Z"
        fill="#B67C54"
      />

      {/* Ears */}
      <ellipse cx="66" cy="88" rx="6" ry="10" fill="#C28961" />
      <ellipse cx="134" cy="88" rx="6" ry="10" fill="#C28961" />

      {/* Head / Face */}
      <path
        d="M68 78 C68 50 132 50 132 78 C132 106 120 128 100 129 C80 128 68 106 68 78 Z"
        fill="url(#skinGrad)"
      />

      {/* Hair — Modern Athletic Short Cut */}
      <path
        d="M66 80 C64 56 76 40 100 39 C124 40 136 56 134 80 C131 66 122 57 109 55 C94 53 77 58 66 80 Z"
        fill="#1E1B18"
      />
      <path
        d="M73 56 Q100 44 127 56 Q116 49 100 49 Q84 49 73 56 Z"
        fill="#332E2A"
        opacity="0.7"
      />

      {/* Eyebrows */}
      <path d="M80 78 Q87 75 93 78" stroke="#1E1B18" strokeWidth="2.4" strokeLinecap="round" fill="none" />
      <path d="M107 78 Q113 75 120 78" stroke="#1E1B18" strokeWidth="2.4" strokeLinecap="round" fill="none" />

      {/* Eyes */}
      <ellipse cx="87" cy="86" rx="3.2" ry="2.5" fill="#1C1917" />
      <ellipse cx="113" cy="86" rx="3.2" ry="2.5" fill="#1C1917" />
      <circle cx="88" cy="85" r="0.9" fill="#FFFFFF" opacity="0.85" />
      <circle cx="114" cy="85" r="0.9" fill="#FFFFFF" opacity="0.85" />

      {/* Nose */}
      <path d="M100 86 L97 100 Q100 103 103 100" stroke="#9A6440" strokeWidth="2" strokeLinecap="round" fill="none" />

      {/* Confident Subtle Beard & Smile */}
      <path
        d="M76 105 C80 121 90 128 100 128 C110 128 120 121 124 105 C119 114 111 119 100 119 C89 119 81 114 76 105 Z"
        fill="#29221E"
        opacity="0.38"
      />
      <path
        d="M91 110 Q100 116 109 110"
        stroke="#7C4A2D"
        strokeWidth="2.2"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

export function PlayerPortrait({
  imageUrl,
  playerName,
  size = 'md',
  className = '',
}: PlayerPortraitProps) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(imageUrl && !failed);

  return (
    <div
      className={`relative overflow-hidden bg-arena-surface border border-white/10 shrink-0 ${SIZE_CLASSES[size]} ${className}`}
    >
      {showImage ? (
        <img
          src={imageUrl!}
          alt={playerName}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover object-top"
        />
      ) : (
        <HumanizedCricketAvatar label={playerName} />
      )}
    </div>
  );
}
