import { Gavel, XCircle } from 'lucide-react';
import type { FranchiseCode } from '@shared/types';
import { FRANCHISE_MAP } from '@shared/constants';
import { formatINR } from '@shared/money';
import { FranchiseLogo } from './FranchiseLogo';

export interface ResultBannerData {
  type: 'SOLD' | 'UNSOLD';
  playerName: string;
  franchiseId?: FranchiseCode;
  amountPaise?: number;
}

export function SoldUnsoldOverlay({
  result,
  onDismiss,
}: {
  result: ResultBannerData | null;
  onDismiss: () => void;
}) {
  if (!result) return null;

  const isSold = result.type === 'SOLD' && result.franchiseId;
  const franchise = result.franchiseId ? FRANCHISE_MAP[result.franchiseId] : null;

  return (
    <div
      onClick={onDismiss}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 cursor-pointer"
    >
      <div
        className={`animate-gavel-slam max-w-lg w-full rounded-3xl p-8 text-center border-2 shadow-2xl ${
          isSold
            ? 'bg-gradient-to-b from-arena-card to-arena-bg border-arena-gold shadow-arena-gold/25'
            : 'bg-gradient-to-b from-slate-900 to-arena-bg border-slate-600'
        }`}
      >
        <div className="flex justify-center mb-4">
          {isSold ? (
            <div className="w-16 h-16 rounded-2xl bg-arena-gold/20 border border-arena-gold/50 flex items-center justify-center text-arena-gold-bright">
              <Gavel className="w-9 h-9" />
            </div>
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-slate-800 border border-slate-600 flex items-center justify-center text-slate-400">
              <XCircle className="w-9 h-9" />
            </div>
          )}
        </div>

        <div
          className={`font-display text-4xl sm:text-5xl font-black tracking-widest uppercase mb-2 ${
            isSold ? 'text-arena-gold-bright' : 'text-slate-300'
          }`}
        >
          {isSold ? 'SOLD!' : 'UNSOLD'}
        </div>

        <div className="font-display text-2xl font-bold text-white mb-5">{result.playerName}</div>

        {isSold && franchise && (
          <div className="flex flex-col items-center gap-3 pt-4 border-t border-white/10">
            <div className="flex items-center gap-3">
              <FranchiseLogo code={franchise.code} size="md" />
              <div className="text-left">
                <div className="text-xs uppercase tracking-wider text-slate-400">Winning Franchise</div>
                <div className="font-display text-xl font-bold text-white">
                  {franchise.code} — {franchise.name}
                </div>
              </div>
            </div>
            <div className="mt-1 px-6 py-2 rounded-full bg-arena-gold/15 border border-arena-gold/40 font-mono text-2xl font-bold text-arena-gold-bright">
              {formatINR(result.amountPaise)}
            </div>
          </div>
        )}

        <p className="mt-6 text-xs text-slate-400">Click anywhere to dismiss</p>
      </div>
    </div>
  );
}
