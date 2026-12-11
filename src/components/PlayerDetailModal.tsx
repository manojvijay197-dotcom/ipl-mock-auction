import { X, ExternalLink, ShieldCheck, Award } from 'lucide-react';
import type { PlayerRecord } from '@shared/types';
import { formatINR } from '@shared/money';
import { describeAuctionSet } from '@shared/constants';
import { PlayerPortrait } from './PlayerPortrait';

function statValue(v: number | string | null | undefined): string {
  if (v === null || v === undefined || v === '') return 'N/A';
  return String(v);
}

export function PlayerDetailModal({
  player,
  onClose,
}: {
  player: PlayerRecord | null;
  onClose: () => void;
}) {
  if (!player) return null;

  const hasBatting = player.iplRuns !== null || player.iplBattingInnings !== null;
  const hasBowling = player.iplWickets !== null || player.iplBowlingInnings !== null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="glass-panel gold-border-glow w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl p-6 sm:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 mb-6">
          <div className="flex items-center gap-4">
            <PlayerPortrait imageUrl={player.imageUrl} playerName={player.fullName} size="lg" />
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-arena-gold/15 text-arena-gold-bright border border-arena-gold/30">
                  #{player.auctionSequence} · {player.officialAuctionSet}
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white/10 text-slate-200">
                  {player.cappedStatus}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                    player.overseasStatus === 1
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-400/30'
                      : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                  }`}
                >
                  {player.overseasStatus === 1 ? 'Overseas' : 'Indian'}
                </span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                {player.fullName}
              </h2>
              <p className="text-sm text-slate-300 mt-1">
                {player.countryFlag} {player.country} ({player.nationality})
                {player.age ? ` · Age ${player.age}` : ''}
                {player.dateOfBirth ? ` · Born ${player.dateOfBirth}` : ''}
              </p>
              <div className="flex flex-wrap gap-2 mt-3">
                <span className="px-3 py-1 rounded-lg bg-arena-elevated border border-arena-border text-xs font-semibold text-arena-gold-bright">
                  {player.role}
                </span>
                {player.secondaryRole && (
                  <span className="px-3 py-1 rounded-lg bg-white/5 border border-white/10 text-xs text-slate-300">
                    Secondary: {player.secondaryRole}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 transition"
            aria-label="Close player profile"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Core Attributes */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          <div className="rounded-xl bg-arena-surface/90 border border-white/10 p-3">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Base Price</div>
            <div className="font-mono text-lg font-bold text-arena-gold-bright mt-0.5">
              {formatINR(player.basePricePaise)}
            </div>
          </div>
          <div className="rounded-xl bg-arena-surface/90 border border-white/10 p-3">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Batting Hand</div>
            <div className="text-sm font-semibold text-white mt-1">{player.battingHand}</div>
          </div>
          <div className="rounded-xl bg-arena-surface/90 border border-white/10 p-3">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Bowling Style</div>
            <div className="text-sm font-semibold text-white mt-1">{player.bowlingStyle || 'N/A'}</div>
          </div>
          <div className="rounded-xl bg-arena-surface/90 border border-white/10 p-3">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Previous IPL Team</div>
            <div className="text-sm font-semibold text-white mt-1">{player.previousTeam || 'N/A'}</div>
          </div>
        </div>

        {/* Caps & Experience */}
        <div className="rounded-2xl bg-arena-surface/70 border border-white/10 p-4 mb-6">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
              <Award className="w-4 h-4 text-arena-gold" />
              Official Caps & Auction Set
            </h3>
            <span className="text-xs text-slate-400">{describeAuctionSet(player.officialAuctionSet)}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-center">
            {[
              ['IPL Matches', statValue(player.iplMatches)],
              ['Prev Season IPL', statValue(player.prevSeasonIplMatches)],
              ['T20I Caps', statValue(player.t20Caps)],
              ['ODI Caps', statValue(player.odiCaps)],
              ['Test Caps', statValue(player.testCaps)],
            ].map(([label, val]) => (
              <div key={label} className="rounded-xl bg-arena-bg/70 p-2.5 border border-white/5">
                <div className="text-[11px] text-slate-400">{label}</div>
                <div className="font-mono text-base font-bold text-white mt-0.5">{val}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Verified IPL Career Batting Statistics */}
        <div className="rounded-2xl bg-arena-surface/70 border border-white/10 p-4 mb-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-arena-gold-bright">
              IPL Career Batting Statistics
            </h3>
            <span className="text-[11px] text-slate-400">
              {player.statsFormat || 'No verified IPL batting record'}
            </span>
          </div>
          {hasBatting ? (
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5 text-center">
              {[
                ['Innings', statValue(player.iplBattingInnings)],
                ['Runs', statValue(player.iplRuns)],
                ['Average', statValue(player.iplAverage)],
                ['Strike Rate', statValue(player.iplStrikeRate)],
                ['Highest', statValue(player.iplHighestScore)],
                ['100s', statValue(player.iplHundreds)],
                ['50s', statValue(player.iplFifties)],
                ['4s', statValue(player.iplFours)],
                ['6s', statValue(player.iplSixes)],
              ].map(([label, val]) => (
                <div key={label} className="rounded-lg bg-arena-bg/70 p-2 border border-white/5">
                  <div className="text-[10px] uppercase text-slate-400">{label}</div>
                  <div className="font-mono text-sm font-bold text-white mt-0.5">{val}</div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400">N/A — No verified IPL career batting statistics available.</p>
          )}
        </div>

        {/* Verified IPL Career Bowling Statistics */}
        <div className="rounded-2xl bg-arena-surface/70 border border-white/10 p-4 mb-6">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-sky-300">
              IPL Career Bowling Statistics
            </h3>
            <span className="text-[11px] text-slate-400">
              {player.statsFormat || 'No verified IPL bowling record'}
            </span>
          </div>
          {hasBowling ? (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 text-center">
              {[
                ['Innings', statValue(player.iplBowlingInnings)],
                ['Wickets', statValue(player.iplWickets)],
                ['Economy', statValue(player.iplEconomy)],
                ['Average', statValue(player.iplBowlingAverage)],
                ['Strike Rate', statValue(player.iplBowlingStrikeRate)],
                ['Best Figures', statValue(player.iplBestBowling)],
                ['4W Hauls', statValue(player.iplFourWickets)],
                ['5W Hauls', statValue(player.iplFiveWickets)],
              ].map(([label, val]) => (
                <div key={label} className="rounded-lg bg-arena-bg/70 p-2 border border-white/5">
                  <div className="text-[10px] uppercase text-slate-400">{label}</div>
                  <div className="font-mono text-sm font-bold text-white mt-0.5">{val}</div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400">N/A — No verified IPL career bowling statistics available.</p>
          )}
        </div>

        {/* Provenance Footer */}
        <div className="rounded-xl bg-arena-bg/60 border border-white/5 p-3.5 text-xs text-slate-400 flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5 text-slate-300 font-medium">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            Verified Official Data · Last Verified: {new Date(player.lastVerifiedAt).toLocaleDateString()}
          </div>
          <div className="flex flex-wrap gap-3">
            {player.sourceUrls.map((src, i) =>
              src.startsWith('http') ? (
                <a
                  key={i}
                  href={src}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-arena-gold hover:underline"
                >
                  Source {i + 1} <ExternalLink className="w-3 h-3" />
                </a>
              ) : (
                <span key={i} className="text-slate-400">
                  {src}
                </span>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
