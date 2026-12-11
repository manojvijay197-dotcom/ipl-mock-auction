import { useEffect, useState } from 'react';
import { X, Users, Globe, Wallet } from 'lucide-react';
import type { FranchiseCode, RoomTeamState, SquadMember } from '@shared/types';
import { formatINR } from '@shared/money';
import { getRoleBucket } from '@shared/constants';
import { api } from '../lib/api';
import { FranchiseLogo } from './FranchiseLogo';
import { PlayerPortrait } from './PlayerPortrait';

export function TeamDashboardModal({
  roomCode,
  team,
  onClose,
}: {
  roomCode: string;
  team: RoomTeamState | null;
  onClose: () => void;
}) {
  const [members, setMembers] = useState<SquadMember[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!team) return;
    setLoading(true);
    api
      .getRoomSquads(roomCode, team.franchiseId)
      .then((res) => setMembers(res.squads[team.franchiseId] || []))
      .catch(() => setMembers([]))
      .finally(() => setLoading(false));
  }, [roomCode, team?.franchiseId, team?.purchasedCount]);

  if (!team) return null;

  const spentPct =
    team.initialPursePaise > 0
      ? Math.min(100, Math.round((team.spentPaise / team.initialPursePaise) * 100))
      : 0;

  const retained = members.filter((m) => m.acquisitionType === 'RETAINED');
  const purchased = members.filter((m) => m.acquisitionType === 'AUCTION');
  const indianCount = team.totalSquadCount - team.totalOverseasCount;

  const roleCounts: Record<string, number> = {
    Batters: 0,
    Wicketkeepers: 0,
    'All-Rounders': 0,
    'Fast Bowlers': 0,
    Spinners: 0,
  };
  for (const m of members) {
    roleCounts[getRoleBucket(m.role)] = (roleCounts[getRoleBucket(m.role)] || 0) + 1;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="glass-panel w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-3xl p-6 sm:p-8 border"
        style={{ borderColor: `${team.franchise.primaryColor}55` }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 mb-6">
          <div className="flex items-center gap-4">
            <FranchiseLogo code={team.franchiseId} size="lg" />
            <div>
              <div className="flex items-center gap-2">
                <span
                  className="px-2.5 py-0.5 rounded-md text-xs font-extrabold tracking-wider"
                  style={{
                    backgroundColor: `${team.franchise.primaryColor}25`,
                    color: team.franchise.primaryColor === '#1B2133' ? '#F5C84C' : team.franchise.primaryColor,
                  }}
                >
                  {team.franchise.code}
                </span>
                <span className="text-xs text-slate-400">{team.franchise.homeVenue}</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white mt-1">
                {team.franchise.name}
              </h2>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300"
            aria-label="Close team dashboard"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Visual Purse Bar */}
        <div className="rounded-2xl bg-arena-surface/90 border border-white/10 p-5 mb-5">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <Wallet className="w-4 h-4 text-arena-gold" />
              Auction Purse Usage
            </div>
            <div className="text-xs text-slate-400">{spentPct}% spent in auction</div>
          </div>
          <div className="w-full h-3 rounded-full bg-arena-bg overflow-hidden border border-white/10 mb-4">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${spentPct}%`,
                background: `linear-gradient(90deg, ${team.franchise.primaryColor}, #D4AF37)`,
              }}
            />
          </div>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-xl bg-arena-bg/70 p-3 border border-white/5">
              <div className="text-[11px] uppercase text-slate-400">Initial Purse</div>
              <div className="font-mono text-lg font-bold text-white mt-0.5">
                {formatINR(team.initialPursePaise)}
              </div>
            </div>
            <div className="rounded-xl bg-arena-bg/70 p-3 border border-white/5">
              <div className="text-[11px] uppercase text-slate-400">Spent</div>
              <div className="font-mono text-lg font-bold text-amber-400 mt-0.5">
                {formatINR(team.spentPaise)}
              </div>
            </div>
            <div className="rounded-xl bg-arena-bg/70 p-3 border border-white/5">
              <div className="text-[11px] uppercase text-slate-400">Remaining</div>
              <div className="font-mono text-lg font-bold text-emerald-400 mt-0.5">
                {formatINR(team.remainingPursePaise)}
              </div>
            </div>
          </div>
        </div>

        {/* Squad Composition KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-5">
          <div className="rounded-xl bg-arena-surface/80 border border-white/10 p-3">
            <div className="text-[11px] text-slate-400 flex items-center gap-1">
              <Users className="w-3.5 h-3.5" /> Total Squad
            </div>
            <div className="font-mono text-xl font-bold text-white mt-1">
              {team.totalSquadCount}/{team.maxSquadSize}
            </div>
          </div>
          <div className="rounded-xl bg-arena-surface/80 border border-white/10 p-3">
            <div className="text-[11px] text-slate-400">Available Slots</div>
            <div className="font-mono text-xl font-bold text-arena-gold-bright mt-1">{team.availableSlots}</div>
          </div>
          <div className="rounded-xl bg-arena-surface/80 border border-white/10 p-3">
            <div className="text-[11px] text-slate-400">Indian Players</div>
            <div className="font-mono text-xl font-bold text-emerald-300 mt-1">{indianCount}</div>
          </div>
          <div className="rounded-xl bg-arena-surface/80 border border-white/10 p-3">
            <div className="text-[11px] text-slate-400 flex items-center gap-1">
              <Globe className="w-3.5 h-3.5" /> Overseas
            </div>
            <div className="font-mono text-xl font-bold text-sky-300 mt-1">
              {team.totalOverseasCount}/{team.maxOverseas}
            </div>
          </div>
          <div className="rounded-xl bg-arena-surface/80 border border-white/10 p-3">
            <div className="text-[11px] text-slate-400">Open Overseas</div>
            <div className="font-mono text-xl font-bold text-white mt-1">{team.availableOverseasSlots}</div>
          </div>
        </div>

        {/* Role-Wise Composition */}
        <div className="rounded-2xl bg-arena-surface/70 border border-white/10 p-4 mb-6">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-3">
            Role-Wise Squad Composition
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {Object.entries(roleCounts).map(([bucket, cnt]) => (
              <div key={bucket} className="rounded-xl bg-arena-bg/70 px-3 py-2 flex items-center justify-between">
                <span className="text-xs text-slate-300">{bucket}</span>
                <span className="font-mono text-sm font-bold text-arena-gold-bright">{cnt}</span>
              </div>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="text-center py-8 text-slate-400 text-sm">Loading squad roster...</div>
        ) : (
          <div className="space-y-6">
            {/* Auction Purchases */}
            <div>
              <h3 className="font-display text-sm font-bold uppercase tracking-wider text-arena-gold-bright mb-3">
                Auction Purchases ({purchased.length})
              </h3>
              {purchased.length === 0 ? (
                <p className="text-xs text-slate-400 rounded-xl bg-arena-bg/50 p-4 border border-white/5">
                  No auction purchases yet.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {purchased.map((m) => (
                    <div
                      key={m.squadEntryId}
                      className="flex items-center justify-between gap-3 rounded-xl bg-arena-surface border border-arena-gold/25 p-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <PlayerPortrait imageUrl={m.player?.imageUrl} playerName={m.playerName} size="sm" />
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-white truncate">{m.playerName}</div>
                          <div className="text-xs text-slate-400 truncate">
                            {m.role} · {m.overseasStatus === 1 ? '✈️ Overseas' : '🇮🇳 Indian'}
                          </div>
                        </div>
                      </div>
                      <div className="font-mono text-sm font-bold text-arena-gold-bright shrink-0">
                        {formatINR(m.purchasePricePaise)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Retained Players */}
            <div>
              <h3 className="font-display text-sm font-bold uppercase tracking-wider text-slate-300 mb-3">
                Retained & Traded Core ({retained.length})
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {retained.map((m) => (
                  <div
                    key={m.squadEntryId}
                    className="flex items-center justify-between gap-2 rounded-xl bg-arena-bg/60 border border-white/10 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-100 truncate">
                        {m.playerName}
                        {m.isTraded && (
                          <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300">
                            T
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {m.role} · {m.overseasStatus === 1 ? 'Overseas' : 'Indian'}
                      </div>
                    </div>
                    <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded bg-white/10 text-slate-300 shrink-0">
                      Retained
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
