import { useState } from 'react';
import {
  Copy,
  Check,
  Users,
  Shield,
  Play,
  Settings2,
  UserMinus,
  ArrowRightLeft,
  CheckCircle2,
  Circle,
  Wifi,
  WifiOff,
  Search,
} from 'lucide-react';
import type {
  AuctionConfig,
  FranchiseCode,
  RoomStateSnapshot,
  RoomTeamState,
  SessionIdentity,
} from '@shared/types';
import { formatINR, PAISE_PER_LAKH } from '@shared/money';
import { FranchiseLogo } from './FranchiseLogo';

interface LobbyViewProps {
  snapshot: RoomStateSnapshot;
  session: SessionIdentity;
  onStartAuction: () => void;
  onUpdateConfig: (partial: Partial<AuctionConfig>) => Promise<void>;
  onRemoveFranchise: (franchiseId: FranchiseCode) => Promise<void>;
  onReassignFranchise: (from: FranchiseCode, to: FranchiseCode) => Promise<void>;
  onInspectTeam: (team: RoomTeamState) => void;
  onOpenPool: () => void;
}

export function LobbyView({
  snapshot,
  session,
  onStartAuction,
  onUpdateConfig,
  onRemoveFranchise,
  onReassignFranchise,
  onInspectTeam,
  onOpenPool,
}: LobbyViewProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showConfig, setShowConfig] = useState(false);
  const [reassignFrom, setReassignFrom] = useState<FranchiseCode | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);

  const isAdmin = session.role === 'ADMIN';
  const inviteUrl = `${window.location.origin}/join/${snapshot.roomCode}`;
  const joinedTeams = snapshot.teams.filter((t) => t.isOccupied);
  const vacantTeams = snapshot.teams.filter((t) => !t.isOccupied);
  const readyToStart = joinedTeams.length >= snapshot.config.minTeamsToStart;

  const copyText = async (text: string, which: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'code') {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 1800);
      } else {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 1800);
      }
    } catch {
      // clipboard fallback ignored
    }
  };

  const handleConfigChange = async (partial: Partial<AuctionConfig>) => {
    setSavingConfig(true);
    try {
      await onUpdateConfig(partial);
    } finally {
      setSavingConfig(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Top Room Banner */}
      <div className="glass-panel gold-border-glow rounded-3xl p-5 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className="px-3 py-1 rounded-full bg-arena-gold/15 border border-arena-gold/40 text-arena-gold-bright text-xs font-bold tracking-wider uppercase">
              {snapshot.season.name} Lobby
            </span>
            <span className="px-3 py-1 rounded-full bg-white/10 text-slate-200 text-xs font-semibold">
              {snapshot.poolProgress.totalCount} Shortlisted Players
            </span>
            <span className="px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-xs font-semibold">
              Your Identity: {session.displayLabel}
            </span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
            Auction Room Waiting Hall
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Share the room code or invite link below. Up to 10 IPL franchises can claim seats before the AUCTIONEER begins.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="rounded-2xl bg-arena-bg/85 border border-arena-gold/35 px-4 py-3 flex items-center justify-between gap-4">
            <div>
              <div className="text-[10px] uppercase tracking-widest text-slate-400">Room Code</div>
              <div className="font-mono text-xl font-extrabold tracking-widest text-arena-gold-bright">
                {snapshot.roomCode}
              </div>
            </div>
            <button
              onClick={() => copyText(snapshot.roomCode, 'code')}
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 transition"
              title="Copy room code"
            >
              {copiedCode ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>

          <button
            onClick={() => copyText(inviteUrl, 'link')}
            className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-arena-elevated hover:bg-arena-border border border-white/10 text-sm font-semibold text-white transition"
          >
            {copiedLink ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-arena-gold" />}
            {copiedLink ? 'Invite Link Copied!' : 'Copy Invite Link'}
          </button>

          <button
            onClick={onOpenPool}
            className="inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 text-sm font-semibold text-slate-200 transition"
          >
            <Search className="w-4 h-4 text-arena-gold" />
            Player Pool
          </button>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Ten Franchises Grid */}
        <div className="lg:col-span-8 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-arena-gold" />
              Ten IPL Franchises ({joinedTeams.length}/10 Joined)
            </h2>
            <span className="text-xs text-slate-400">Click any franchise to inspect retained squad & purse</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {snapshot.teams.map((team) => {
              const isMine = session.franchiseId === team.franchiseId;
              return (
                <div
                  key={team.franchiseId}
                  onClick={() => onInspectTeam(team)}
                  className={`group cursor-pointer rounded-2xl p-4 border transition-all ${
                    isMine
                      ? 'bg-arena-elevated/95 border-arena-gold shadow-lg shadow-arena-gold/10'
                      : team.isOccupied
                        ? 'bg-arena-card/90 border-emerald-500/35 hover:border-emerald-400/60'
                        : 'bg-arena-surface/75 border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <FranchiseLogo code={team.franchiseId} size="md" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-display font-extrabold text-base text-white">
                            {team.franchise.code}
                          </span>
                          {isMine && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-arena-gold text-arena-bg">
                              YOUR TEAM
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-300 truncate">{team.franchise.name}</div>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      {team.isOccupied ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                          {team.isConnected ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3 text-amber-400" />}
                          {team.isConnected ? 'Online' : 'Joined'}
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white/5 text-slate-400 border border-white/10">
                          Available
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-white/10 text-xs">
                    <div>
                      <div className="text-[10px] uppercase text-slate-400">Purse</div>
                      <div className="font-mono font-bold text-arena-gold-bright">
                        {formatINR(team.remainingPursePaise, true)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-slate-400">Retained</div>
                      <div className="font-mono font-semibold text-white">
                        {team.retainedCount} ({team.availableSlots} open)
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-slate-400">Ovs Slots</div>
                      <div className="font-mono font-semibold text-sky-300">
                        {team.availableOverseasSlots} left
                      </div>
                    </div>
                  </div>

                  {/* Admin Lobby Controls for occupied team */}
                  {isAdmin && team.isOccupied && (
                    <div
                      className="flex items-center justify-end gap-2 mt-3 pt-2.5 border-t border-white/5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {reassignFrom === team.franchiseId ? (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[11px] text-slate-400">Move to:</span>
                          {vacantTeams.map((v) => (
                            <button
                              key={v.franchiseId}
                              onClick={() => {
                                onReassignFranchise(team.franchiseId, v.franchiseId);
                                setReassignFrom(null);
                              }}
                              className="px-2 py-0.5 rounded-lg bg-sky-500/20 text-sky-300 text-[11px] font-bold hover:bg-sky-500/30"
                            >
                              {v.franchiseId}
                            </button>
                          ))}
                          <button
                            onClick={() => setReassignFrom(null)}
                            className="text-[11px] text-slate-400 px-1.5"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          {vacantTeams.length > 0 && (
                            <button
                              onClick={() => setReassignFrom(team.franchiseId)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] text-slate-300"
                            >
                              <ArrowRightLeft className="w-3 h-3" /> Reassign
                            </button>
                          )}
                          <button
                            onClick={() => onRemoveFranchise(team.franchiseId)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-[11px] text-rose-300"
                          >
                            <UserMinus className="w-3 h-3" /> Release Seat
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Sidebar: Readiness Checklist + Config + Start CTA */}
        <div className="lg:col-span-4 space-y-5">
          {/* Readiness Checklist */}
          <div className="glass-panel rounded-3xl p-5 space-y-4">
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Shield className="w-4 h-4 text-arena-gold" />
              Auction Readiness Checklist
            </h3>

            <div className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-200">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  AUCTIONEER present
                </span>
                <span className="text-xs font-semibold text-emerald-400">Ready</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-200">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  {snapshot.season.name} pool loaded
                </span>
                <span className="font-mono text-xs text-slate-300">{snapshot.poolProgress.totalCount}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-200">
                  {readyToStart ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Circle className="w-4 h-4 text-amber-400" />
                  )}
                  Min {snapshot.config.minTeamsToStart} franchises joined
                </span>
                <span className={`font-mono text-xs font-bold ${readyToStart ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {joinedTeams.length}/{snapshot.config.minTeamsToStart}
                </span>
              </div>
            </div>

            {isAdmin ? (
              <button
                onClick={onStartAuction}
                disabled={!readyToStart}
                className="w-full mt-2 py-3.5 px-5 rounded-2xl bg-gradient-to-r from-arena-gold to-arena-gold-bright text-arena-bg font-display font-extrabold text-base tracking-wide flex items-center justify-center gap-2 hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed transition shadow-lg shadow-arena-gold/20"
              >
                <Play className="w-5 h-5 fill-current" />
                START LIVE AUCTION
              </button>
            ) : (
              <div className="rounded-2xl bg-arena-bg/70 border border-white/10 p-3.5 text-center text-xs text-slate-300">
                Waiting for the <span className="font-bold text-arena-gold-bright">AUCTIONEER</span> to start the auction...
              </div>
            )}
          </div>

          {/* Auction Rules / Config */}
          <div className="glass-panel rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                <Settings2 className="w-4 h-4 text-arena-gold" />
                Auction Configuration
              </h3>
              {isAdmin && (
                <button
                  onClick={() => setShowConfig((v) => !v)}
                  className="text-xs font-semibold text-arena-gold hover:underline"
                >
                  {showConfig ? 'Done' : 'Edit Rules'}
                </button>
              )}
            </div>

            {showConfig && isAdmin ? (
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block text-slate-400 mb-1">Auction Format</label>
                  <select
                    value={snapshot.config.format}
                    disabled={savingConfig}
                    onChange={(e) =>
                      handleConfigChange({ format: e.target.value as AuctionConfig['format'] })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-arena-bg border border-white/10 text-white"
                  >
                    <option value="SET_WISE">Set-Wise Official Sequence</option>
                    <option value="STANDARD_SEQUENTIAL">Standard Sequential</option>
                    <option value="ADMIN_NOMINATION">Admin-Controlled Nomination</option>
                    <option value="TEAM_NOMINATION">Team Nomination Mode</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-slate-400 mb-1">Countdown (sec)</label>
                    <input
                      type="number"
                      min={5}
                      max={120}
                      value={snapshot.config.countdownSeconds}
                      onChange={(e) => handleConfigChange({ countdownSeconds: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-xl bg-arena-bg border border-white/10 text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Bid Extend (sec)</label>
                    <input
                      type="number"
                      min={3}
                      max={60}
                      value={snapshot.config.timerExtensionSeconds}
                      onChange={(e) =>
                        handleConfigChange({ timerExtensionSeconds: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-arena-bg border border-white/10 text-white font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-slate-400 mb-1">Increment Rule</label>
                    <select
                      value={snapshot.config.incrementMode}
                      onChange={(e) =>
                        handleConfigChange({
                          incrementMode: e.target.value as AuctionConfig['incrementMode'],
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-arena-bg border border-white/10 text-white"
                    >
                      <option value="IPL_TIERED">Official IPL Tiered</option>
                      <option value="FIXED">Fixed Step</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Min Increment</label>
                    <select
                      value={snapshot.config.minIncrementPaise}
                      onChange={(e) =>
                        handleConfigChange({ minIncrementPaise: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-arena-bg border border-white/10 text-white"
                    >
                      <option value={5 * PAISE_PER_LAKH}>₹5 Lakh</option>
                      <option value={10 * PAISE_PER_LAKH}>₹10 Lakh</option>
                      <option value={20 * PAISE_PER_LAKH}>₹20 Lakh</option>
                      <option value={25 * PAISE_PER_LAKH}>₹25 Lakh</option>
                      <option value={50 * PAISE_PER_LAKH}>₹50 Lakh</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-slate-400 mb-1">Max Squad</label>
                    <input
                      type="number"
                      min={18}
                      max={30}
                      value={snapshot.config.maxSquadSize}
                      onChange={(e) => handleConfigChange({ maxSquadSize: Number(e.target.value) })}
                      className="w-full px-2.5 py-2 rounded-xl bg-arena-bg border border-white/10 text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Max Ovs</label>
                    <input
                      type="number"
                      min={4}
                      max={12}
                      value={snapshot.config.maxOverseas}
                      onChange={(e) => handleConfigChange({ maxOverseas: Number(e.target.value) })}
                      className="w-full px-2.5 py-2 rounded-xl bg-arena-bg border border-white/10 text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Min Teams</label>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={snapshot.config.minTeamsToStart}
                      onChange={(e) => handleConfigChange({ minTeamsToStart: Number(e.target.value) })}
                      className="w-full px-2.5 py-2 rounded-xl bg-arena-bg border border-white/10 text-white font-mono"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 pt-1 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={snapshot.config.allowSpectators}
                    onChange={(e) => handleConfigChange({ allowSpectators: e.target.checked })}
                    className="rounded accent-arena-gold"
                  />
                  Allow Spectators to watch auction
                </label>
              </div>
            ) : (
              <dl className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl bg-arena-bg/60 p-2.5">
                  <dt className="text-slate-400">Format</dt>
                  <dd className="font-semibold text-white mt-0.5">
                    {snapshot.config.format.replace(/_/g, ' ')}
                  </dd>
                </div>
                <div className="rounded-xl bg-arena-bg/60 p-2.5">
                  <dt className="text-slate-400">Countdown</dt>
                  <dd className="font-mono font-semibold text-white mt-0.5">
                    {snapshot.config.countdownSeconds}s (+{snapshot.config.timerExtensionSeconds}s)
                  </dd>
                </div>
                <div className="rounded-xl bg-arena-bg/60 p-2.5">
                  <dt className="text-slate-400">Bid Increments</dt>
                  <dd className="font-semibold text-white mt-0.5">
                    {snapshot.config.incrementMode === 'IPL_TIERED'
                      ? 'Official IPL Tiered'
                      : `Fixed ${formatINR(snapshot.config.minIncrementPaise, true)}`}
                  </dd>
                </div>
                <div className="rounded-xl bg-arena-bg/60 p-2.5">
                  <dt className="text-slate-400">Squad Limits</dt>
                  <dd className="font-mono font-semibold text-white mt-0.5">
                    Max {snapshot.config.maxSquadSize} ({snapshot.config.maxOverseas} Ovs)
                  </dd>
                </div>
              </dl>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
