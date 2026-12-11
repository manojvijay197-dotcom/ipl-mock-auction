import { useEffect, useMemo, useState } from 'react';
import { X, Search, Play, RotateCcw, Eye } from 'lucide-react';
import type { AuctionPlayerItem, PlayerRecord } from '@shared/types';
import { PLAYING_ROLES } from '@shared/constants';
import { formatINR } from '@shared/money';
import { api } from '../lib/api';
import { PlayerPortrait } from './PlayerPortrait';

interface PlayerPoolModalProps {
  roomCode: string;
  isAdmin: boolean;
  canNominate: boolean;
  onNominate: (playerId: string) => void;
  onReopen: (playerId: string) => void;
  onInspectPlayer: (player: PlayerRecord) => void;
  onClose: () => void;
}

export function PlayerPoolModal({
  roomCode,
  isAdmin,
  canNominate,
  onNominate,
  onReopen,
  onInspectPlayer,
  onClose,
}: PlayerPoolModalProps) {
  const [items, setItems] = useState<AuctionPlayerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [overseasFilter, setOverseasFilter] = useState('ALL');
  const [cappedFilter, setCappedFilter] = useState('ALL');
  const [setFilter, setSetFilter] = useState('ALL');

  useEffect(() => {
    setLoading(true);
    api
      .getRoomPlayers(roomCode)
      .then((res) => setItems(res.players))
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, [roomCode]);

  const availableSets = useMemo(() => {
    const sets = new Set<string>();
    items.forEach((i) => sets.add(i.player.officialAuctionSet));
    return Array.from(sets);
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      const p = item.player;
      if (q && !p.fullName.toLowerCase().includes(q) && !p.country.toLowerCase().includes(q)) return false;
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (roleFilter !== 'ALL' && p.role !== roleFilter) return false;
      if (overseasFilter !== 'ALL' && String(p.overseasStatus) !== overseasFilter) return false;
      if (cappedFilter !== 'ALL' && p.cappedStatus !== cappedFilter) return false;
      if (setFilter !== 'ALL' && p.officialAuctionSet !== setFilter) return false;
      return true;
    });
  }, [items, search, statusFilter, roleFilter, overseasFilter, cappedFilter, setFilter]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="glass-panel gold-border-glow w-full max-w-6xl h-[88vh] flex flex-col rounded-3xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-white">
              Official Shortlisted Auction Pool
            </h2>
            <p className="text-xs text-slate-400">
              Showing {filtered.length} of {items.length} players · Search & filter by role, set, status, and origin
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300"
            aria-label="Close player pool"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filters */}
        <div className="p-4 border-b border-white/10 bg-arena-surface/70 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <div className="relative col-span-2 sm:col-span-3 lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search player or country..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-arena-bg border border-white/10 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-arena-gold"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-arena-bg border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-arena-gold"
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING">Pending</option>
            <option value="ACTIVE">On Block</option>
            <option value="SOLD">Sold</option>
            <option value="UNSOLD">Unsold</option>
            <option value="SKIPPED">Skipped</option>
          </select>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-arena-bg border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-arena-gold"
          >
            <option value="ALL">All Roles</option>
            {PLAYING_ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>

          <select
            value={setFilter}
            onChange={(e) => setSetFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-arena-bg border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-arena-gold"
          >
            <option value="ALL">All Sets</option>
            {availableSets.map((s) => (
              <option key={s} value={s}>
                Set {s}
              </option>
            ))}
          </select>

          <div className="flex gap-1.5">
            <select
              value={overseasFilter}
              onChange={(e) => setOverseasFilter(e.target.value)}
              className="flex-1 px-2 py-2 rounded-xl bg-arena-bg border border-white/10 text-xs text-slate-200"
            >
              <option value="ALL">Ind/Ovs</option>
              <option value="0">Indian</option>
              <option value="1">Overseas</option>
            </select>
            <select
              value={cappedFilter}
              onChange={(e) => setCappedFilter(e.target.value)}
              className="flex-1 px-2 py-2 rounded-xl bg-arena-bg border border-white/10 text-xs text-slate-200"
            >
              <option value="ALL">Cap/Unc</option>
              <option value="Capped">Capped</option>
              <option value="Uncapped">Uncapped</option>
              <option value="Associate">Associate</option>
            </select>
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-4">
          {loading ? (
            <div className="text-center py-12 text-slate-400">Loading auction pool...</div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-12 text-slate-400">No players match your filters.</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {filtered.map((item) => {
                const p = item.player;
                return (
                  <div
                    key={item.auctionPlayerId}
                    className="flex items-center justify-between gap-3 rounded-2xl bg-arena-surface/85 border border-white/10 hover:border-arena-gold/30 p-3 transition"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <PlayerPortrait imageUrl={p.imageUrl} playerName={p.fullName} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[11px] text-slate-500">#{p.auctionSequence}</span>
                          <span className="font-semibold text-sm text-white truncate">{p.fullName}</span>
                        </div>
                        <div className="text-xs text-slate-400 truncate">
                          {p.countryFlag} {p.country} · {p.role} · {p.officialAuctionSet}
                        </div>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="font-mono text-xs font-semibold text-arena-gold-bright">
                            Base {formatINR(p.basePricePaise, true)}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                              item.status === 'SOLD'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : item.status === 'ACTIVE'
                                  ? 'bg-arena-gold/25 text-arena-gold-bright'
                                  : item.status === 'UNSOLD'
                                    ? 'bg-rose-500/20 text-rose-300'
                                    : item.status === 'SKIPPED'
                                      ? 'bg-amber-500/20 text-amber-300'
                                      : 'bg-white/10 text-slate-300'
                            }`}
                          >
                            {item.status}
                            {item.status === 'SOLD' && item.soldToFranchiseId
                              ? ` · ${item.soldToFranchiseId} (${formatINR(item.soldPricePaise, true)})`
                              : ''}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => onInspectPlayer(p)}
                        className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300"
                        title="View Player Profile"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      {isAdmin && canNominate && item.status === 'PENDING' && (
                        <button
                          onClick={() => {
                            onNominate(p.playerId);
                            onClose();
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-arena-gold text-arena-bg font-bold text-xs hover:bg-arena-gold-bright transition"
                        >
                          <Play className="w-3.5 h-3.5" /> Nominate
                        </button>
                      )}
                      {isAdmin && canNominate && (item.status === 'UNSOLD' || item.status === 'SKIPPED') && (
                        <button
                          onClick={() => {
                            onReopen(p.playerId);
                            onClose();
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-sky-500/20 text-sky-300 border border-sky-400/30 font-bold text-xs hover:bg-sky-500/30 transition"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Reopen
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
