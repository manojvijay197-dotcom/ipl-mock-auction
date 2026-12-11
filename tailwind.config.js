/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        arena: {
          bg: '#060B19',
          surface: '#0B1226',
          card: '#101A33',
          elevated: '#162242',
          border: '#1F2F56',
          gold: '#D4AF37',
          'gold-bright': '#F5C84C',
          'gold-dim': '#8E7322',
        },
      },
      fontFamily: {
        display: ['"Outfit"', '"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      animation: {
        'gavel-slam': 'gavelSlam 0.65s cubic-bezier(0.22, 1, 0.36, 1) forwards',
        'pulse-ring': 'pulseRing 1.5s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'bid-flash': 'bidFlash 0.55s ease-out',
      },
      keyframes: {
        gavelSlam: {
          '0%': { opacity: '0', transform: 'scale(1.6) rotate(-8deg)' },
          '60%': { opacity: '1', transform: 'scale(0.95) rotate(1deg)' },
          '100%': { opacity: '1', transform: 'scale(1) rotate(0deg)' },
        },
        pulseRing: {
          '0%, 100%': { opacity: '1', transform: 'scale(1)' },
          '50%': { opacity: '0.6', transform: 'scale(1.03)' },
        },
        bidFlash: {
          '0%': { backgroundColor: 'rgba(212, 175, 55, 0.35)' },
          '100%': { backgroundColor: 'transparent' },
        },
      },
    },
  },
  plugins: [],
};
