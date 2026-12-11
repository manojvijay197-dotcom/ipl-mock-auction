import { useEffect, useMemo, useState } from 'react';
import {
  Trophy,
  Download,
  FileSpreadsheet,
  FileJson,
  Users,
  Wallet,
  Globe,
  TrendingUp,
  Layers,
} from 'lucide-react';
import type {
  AuctionPlayerItem,
  FranchiseCode,
  RoomStateSnapshot,
  SquadMember,
} from '@shared/types';
import { getRoleBucket } from '@shared/constants';
import { formatINR } from '@shared/money';
import { api } from '../lib/api';
import { downloadFinalSquadPdf } from '../lib/exportPdf';
import { FranchiseLogo } from './FranchiseLogo';
import { PlayerPortrait } from './PlayerPortrait';

export function FinalSquadRevealView({ snapshot }: { snapshot: RoomStateSnapshot }) {
  const [squads, setSquads] = useState<Record<string, SquadMember[]>>({});
  const [unsoldPlayers, setUnsoldPlayers] = useState<AuctionPlayerItem[]>([]);
  const [selectedFranchise, setSelectedFranchise] = useState<FranchiseCode | 'ALL' | 'UNSOLD'>('ALL');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      api.getRoomSquads(snapshot.roomCode),
      api.getRoomPlayers(snapshot.roomCode, { status: 'UNSOLD' }),
    ])
      .then(([sqRes, unRes]) => {
        setSquads(sqRes.squads);
        setUnsoldPlayers(unRes.players);
      })
      .finally(() => setLoading(false));
  }, [snapshot.roomCode]);

  const insights = useMemo(() => {
    const sortedBySpent = [...snapshot.teams].sort((a, b) => b.spentPaise - a.spentPaise);
    const sortedByRemaining = [...snapshot.teams].sort(
      (a, b) => b.remainingPursePaise - a.remainingPursePaise
    );
    return {
      highestSpender: sortedBySpent[0] || null,
      mostRemaining: sortedByRemaining[0] || null,
    };
  }, [snapshot.teams]);

  const activeTeam =
    selectedFranchise !== 'ALL' && selectedFranchise !== 'UNSOLD'
      ? snapshot.teams.find((t) => t.franchiseId === selectedFranchise) || null
      : null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Championship Reveal Header */}
      <div className="glass-panel gold-border-glow rounded-3xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-arena-gold/20 border border-arena-gold/40 text-arena-gold-bright text-xs font-extrabold uppercase tracking-widest">
            <Trophy className="w-3.5 h-3.5" /> {snapshot.season.name} · Official Final Squad Reveal
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-black text-white">
            All Ten IPL Franchises Finalized
          </h1>
          <p className="text-sm text-slate-300">
            Room <span className="font-mono text-arena-gold-bright font-bold">{snapshot.roomCode}</span> ·{' '}
            {snapshot.stats.soldCount} players acquired for a combined{' '}
            <span className="font-mono font-bold text-white">{formatINR(snapshot.stats.totalSpentPaise)}</span>
          </p>
        </div>

        {/* Downloadable Reports */}
        <div className="flex flex-wrap gap-2.5">
          <button
            onClick={() => downloadFinalSquadPdf(snapshot, squads)}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-gradient-to-r from-arena-gold to-arena-gold-bright text-arena-bg font-display font-extrabold text-sm hover:brightness-110 transition shadow-lg shadow-arena-gold/20"
          >
            <Download className="w-4 h-4" /> Final Squad PDF
          </button>
          <a
            href={`/api/rooms/${encodeURIComponent(snapshot.roomCode)}/export/transactions.csv`}
            className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/10 text-sm font-semibold text-white transition"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-400" /> Transactions CSV
          </a>
          <a
            href={`/api/rooms/${encodeURIComponent(snapshot.roomCode)}/export/summary.json`}
            className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 text-sm font-semibold text-slate-200 transition"
          >
            <FileJson className="w-4 h-4 text-sky-400" /> Summary JSON
          </a>
        </div>
      </div>

      {/* Comparison Insights */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="glass-panel rounded-2xl p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-arena-gold" /> Highest-Priced Player
          </div>
          {snapshot.stats.highestSale ? (
            <>
              <div className="font-display text-lg font-extrabold text-white mt-1 truncate">
                {snapshot.stats.highestSale.playerName}
              </div>
              <div className="font-mono text-sm font-bold text-arena-gold-bright">
                {formatINR(snapshot.stats.highestSale.amountPaise)} · {snapshot.stats.highestSale.franchiseId}
              </div>
            </>
          ) : (
            <div className="text-sm text-slate-400 mt-1">N/A</div>
          )}
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Lowest-Priced Purchase</div>
          {snapshot.stats.lowestSale ? (
            <>
              <div className="font-display text-lg font-extrabold text-white mt-1 truncate">
                {snapshot.stats.lowestSale.playerName}
              </div>
              <div className="font-mono text-sm font-bold text-emerald-400">
                {formatINR(snapshot.stats.lowestSale.amountPaise)} · {snapshot.stats.lowestSale.franchiseId}
              </div>
            </>
          ) : (
            <div className="text-sm text-slate-400 mt-1">N/A</div>
          )}
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Highest Spending Franchise</div>
          {insights.highestSpender && (
            <>
              <div className="font-display text-lg font-extrabold text-white mt-1">
                {insights.highestSpender.franchise.code}
              </div>
              <div className="font-mono text-sm font-bold text-amber-400">
                {formatINR(insights.highestSpender.spentPaise)}
              </div>
            </>
          )}
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Most Remaining Purse</div>
          {insights.mostRemaining && (
            <>
              <div className="font-display text-lg font-extrabold text-white mt-1">
                {insights.mostRemaining.franchise.code}
              </div>
              <div className="font-mono text-sm font-bold text-emerald-400">
                {formatINR(insights.mostRemaining.remainingPursePaise)}
              </div>
            </>
          )}
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Total Auction Expenditure</div>
          <div className="font-mono text-2xl font-black text-arena-gold-bright mt-1">
            {formatINR(snapshot.stats.totalSpentPaise)}
          </div>
          <div className="text-xs text-slate-400">
            {snapshot.stats.soldCount} sold · {snapshot.stats.unsoldCount} unsold
          </div>
        </div>
      </div>

      {/* Franchise Selector Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setSelectedFranchise('ALL')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
            selectedFranchise === 'ALL'
              ? 'bg-arena-gold text-arena-bg'
              : 'bg-arena-surface border border-white/10 text-slate-200 hover:border-arena-gold/40'
          }`}
        >
          All 10 Franchises Overview
        </button>
        {snapshot.teams.map((t) => (
          <button
            key={t.franchiseId}
            onClick={() => setSelectedFranchise(t.franchiseId)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition ${
              selectedFranchise === t.franchiseId
                ? 'bg-arena-elevated border-2 border-arena-gold text-white'
                : 'bg-arena-surface border border-white/10 text-slate-300 hover:border-white/25'
            }`}
          >
            <FranchiseLogo code={t.franchiseId} size="xs" />
            {t.franchiseId}
          </button>
        ))}
        <button
          onClick={() => setSelectedFranchise('UNSOLD')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
            selectedFranchise === 'UNSOLD'
              ? 'bg-rose-500/25 border border-rose-400 text-rose-200'
              : 'bg-arena-surface border border-white/10 text-slate-300'
          }`}
        >
          Unsold ({unsoldPlayers.length})
        </button>
      </div>

      {/* View Content */}
      {loading ? (
        <div className="text-center py-12 text-slate-400">Compiling final squads...</div>
      ) : selectedFranchise === 'ALL' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {snapshot.teams.map((team) => {
            const members = squads[team.franchiseId] || [];
            const roleCounts: Record<string, number> = {
              Batters: 0,
              Wicketkeepers: 0,
              'All-Rounders': 0,
              'Fast Bowlers': 0,
              Spinners: 0,
            };
            members.forEach((m) => {
              roleCounts[getRoleBucket(m.role)] = (roleCounts[getRoleBucket(m.role)] || 0) + 1;
            });
            const buys = members.filter((m) => m.acquisitionType === 'AUCTION');

            return (
              <div
                key={team.franchiseId}
                onClick={() => setSelectedFranchise(team.franchiseId)}
                className="cursor-pointer glass-panel rounded-3xl p-5 hover:border-arena-gold/50 transition space-y-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <FranchiseLogo code={team.franchiseId} size="md" />
                    <div>
                      <div className="font-display text-lg font-extrabold text-white">
                        {team.franchise.code} — {team.franchise.name}
                      </div>
                      <div className="text-xs text-slate-400">
                        {team.totalSquadCount} players ({team.retainedCount} retained + {team.purchasedCount}{' '}
                        bought) · {team.totalOverseasCount} overseas
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-sm font-bold text-amber-400">
                      Spent {formatINR(team.spentPaise, true)}
                    </div>
                    <div className="font-mono text-xs text-emerald-400">
                      Rem {formatINR(team.remainingPursePaise, true)}
                    </div>
                  </div>
                </div>

                {/* Role Distribution Chips */}
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {Object.entries(roleCounts).map(([bucket, cnt]) => (
                    <span
                      key={bucket}
                      className="px-2.5 py-1 rounded-lg bg-arena-bg/75 border border-white/10 text-slate-300"
                    >
                      {bucket}: <strong className="text-white font-mono">{cnt}</strong>
                    </span>
                  ))}
                </div>

                {/* Top Auction Buys Preview */}
                {buys.length > 0 && (
                  <div className="pt-2 border-t border-white/10 space-y-1.5">
                    <div className="text-[10px] uppercase tracking-wider text-arena-gold-bright font-bold">
                      Auction Acquisitions ({buys.length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {buys.slice(0, 6).map((m) => (
                        <span
                          key={m.squadEntryId}
                          className="px-2.5 py-1 rounded-lg bg-arena-gold/10 border border-arena-gold/25 text-xs text-white"
                        >
                          {m.playerName}{' '}
                          <span className="font-mono text-arena-gold-bright font-bold">
                            {formatINR(m.purchasePricePaise, true)}
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : selectedFranchise === 'UNSOLD' ? (
        <div className="glass-panel rounded-3xl p-6">
          <h2 className="font-display text-xl font-bold text-white mb-4">
            Unsold Players ({unsoldPlayers.length})
          </h2>
          {unsoldPlayers.length === 0 ? (
            <p className="text-sm text-slate-400">No players went unsold in this auction.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {unsoldPlayers.map((item) => (
                <div
                  key={item.auctionPlayerId}
                  className="flex items-center gap-3 rounded-2xl bg-arena-surface border border-white/10 p-3"
                >
                  <PlayerPortrait imageUrl={item.player.imageUrl} playerName={item.player.fullName} size="sm" />
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-white truncate">{item.player.fullName}</div>
                    <div className="text-xs text-slate-400">
                      {item.player.countryFlag} {item.player.role} · Base {formatINR(item.player.basePricePaise, true)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : activeTeam ? (
        <div className="glass-panel rounded-3xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-white/10">
            <div className="flex items-center gap-4">
              <FranchiseLogo code={activeTeam.franchiseId} size="lg" />
              <div>
                <h2 className="font-display text-2xl sm:text-3xl font-black text-white">
                  {activeTeam.franchise.code} — {activeTeam.franchise.name}
                </h2>
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300 mt-1">
                  <span className="flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-arena-gold" /> {activeTeam.totalSquadCount}/
                    {activeTeam.maxSquadSize} Players
                  </span>
                  <span className="flex items-center gap-1">
                    <Globe className="w-3.5 h-3.5 text-sky-400" /> {activeTeam.totalOverseasCount} Overseas ·{' '}
                    {activeTeam.totalSquadCount - activeTeam.totalOverseasCount} Indian
                  </span>
                  <span className="flex items-center gap-1">
                    <Wallet className="w-3.5 h-3.5 text-emerald-400" /> Spent {formatINR(activeTeam.spentPaise)} ·
                    Remaining {formatINR(activeTeam.remainingPursePaise)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {(squads[activeTeam.franchiseId] || []).map((m) => (
              <div
                key={m.squadEntryId}
                className={`flex items-center justify-between gap-3 rounded-2xl p-3.5 border ${
                  m.acquisitionType === 'AUCTION'
                    ? 'bg-arena-elevated/80 border-arena-gold/35'
                    : 'bg-arena-surface/80 border-white/10'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <PlayerPortrait imageUrl={m.player?.imageUrl} playerName={m.playerName} size="sm" />
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-white truncate">{m.playerName}</div>
                    <div className="text-xs text-slate-400 truncate">
                      {m.role} · {m.overseasStatus === 1 ? 'Overseas' : 'Indian'}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  {m.acquisitionType === 'AUCTION' ? (
                    <div className="font-mono text-sm font-bold text-arena-gold-bright">
                      {formatINR(m.purchasePricePaise)}
                    </div>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-white/10 text-slate-300">
                      {m.isTraded ? 'Traded' : 'Retained'}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
