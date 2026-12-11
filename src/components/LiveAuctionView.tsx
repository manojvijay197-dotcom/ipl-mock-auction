import { useEffect, useMemo, useState } from 'react';
import {
  Gavel,
  Pause,
  Play,
  SkipForward,
  XCircle,
  Search,
  Flag,
  Undo2,
  Clock,
  Info,
  TrendingUp,
  History,
  Activity,
  BarChart3,
  Hand,
  Wifi,
  AlertTriangle,
} from 'lucide-react';
import type {
  FranchiseCode,
  PlayerRecord,
  RoomStateSnapshot,
  RoomTeamState,
  SessionIdentity,
} from '@shared/types';
import { FRANCHISE_MAP } from '@shared/constants';
import { formatINR } from '@shared/money';
import { validateBid } from '@shared/validation';
import { FranchiseLogo } from './FranchiseLogo';
import { PlayerPortrait } from './PlayerPortrait';
import { soundEngine } from '../lib/sound';

interface LiveAuctionViewProps {
  snapshot: RoomStateSnapshot;
  session: SessionIdentity;
  serverOffsetMs: number;
  bidFeedback: { accepted: boolean; message: string } | null;
  onRaisePaddle: () => void;
  onAdminAction: (
    action:
      | 'PAUSE_AUCTION'
      | 'RESUME_AUCTION'
      | 'NOMINATE_NEXT'
      | 'NOMINATE_PLAYER'
      | 'DECLARE_SOLD'
      | 'DECLARE_UNSOLD'
      | 'SKIP_PLAYER'
      | 'REOPEN_PLAYER'
      | 'CORRECT_RESULT'
      | 'END_AUCTION'
      | 'TOGGLE_TEAM_RESTRICTION',
    opts?: { playerId?: string; franchiseId?: FranchiseCode; reason?: string }
  ) => void;
  onInspectPlayer: (player: PlayerRecord) => void;
  onInspectTeam: (team: RoomTeamState) => void;
  onOpenPool: () => void;
}

export function LiveAuctionView({
  snapshot,
  session,
  serverOffsetMs,
  bidFeedback,
  onRaisePaddle,
  onAdminAction,
  onInspectPlayer,
  onInspectTeam,
  onOpenPool,
}: LiveAuctionViewProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [rightTab, setRightTab] = useState<'activity' | 'history' | 'stats'>('activity');
  const [mobilePanel, setMobilePanel] = useState<'stage' | 'teams' | 'activity'>('stage');
  const [correctTarget, setCorrectTarget] = useState<{ playerId: string; playerName: string } | null>(null);
  const [correctReason, setCorrectReason] = useState('');
  const [lastTickSecond, setLastTickSecond] = useState<number | null>(null);

  const isAdmin = session.role === 'ADMIN';
  const isTeamRep = session.role === 'TEAM_REP' && Boolean(session.franchiseId);
  const myTeam = useMemo(
    () => (session.franchiseId ? snapshot.teams.find((t) => t.franchiseId === session.franchiseId) : undefined),
    [snapshot.teams, session.franchiseId]
  );

  // Authoritative server-synced countdown tick (100ms precision)
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 100);
    return () => window.clearInterval(id);
  }, []);

  const serverNow = nowMs + serverOffsetMs;
  const remainingMs = useMemo(() => {
    if (snapshot.status === 'PAUSED' && snapshot.pausedRemainingMs !== null) {
      return Math.max(0, snapshot.pausedRemainingMs);
    }
    if (!snapshot.countdownEndsAt) return 0;
    return Math.max(0, snapshot.countdownEndsAt - serverNow);
  }, [snapshot.status, snapshot.pausedRemainingMs, snapshot.countdownEndsAt, serverNow]);

  const remainingSec = Math.ceil(remainingMs / 1000);
  const totalTimerMs = Math.max(snapshot.config.countdownSeconds * 1000, 1000);
  const timerPct = Math.min(100, Math.round((remainingMs / totalTimerMs) * 100));
  const isLowTime = snapshot.status === 'LIVE' && snapshot.currentPlayer && remainingSec > 0 && remainingSec <= 5;
  const isTimerExpired = snapshot.status === 'LIVE' && snapshot.currentPlayer && remainingMs === 0;

  // Low-time countdown tick sound
  useEffect(() => {
    if (isLowTime && remainingSec !== lastTickSecond) {
      setLastTickSecond(remainingSec);
      soundEngine.playCountdownTick();
    } else if (!isLowTime && lastTickSecond !== null) {
      setLastTickSecond(null);
    }
  }, [isLowTime, remainingSec, lastTickSecond]);

  const myBidCheck = useMemo(() => {
    if (!isTeamRep || !myTeam) return { valid: false, reason: 'Not a franchise representative.' };
    return validateBid({
      roomStatus: snapshot.status,
      currentPlayer: snapshot.currentPlayer,
      team: myTeam,
      currentBidPaise: snapshot.currentBidPaise,
      currentHighestFranchiseId: snapshot.currentHighestFranchiseId,
      config: snapshot.config,
      countdownEndsAt: snapshot.countdownEndsAt,
      nowMs: serverNow,
    });
  }, [isTeamRep, myTeam, snapshot, serverNow]);

  // Keyboard shortcut: Space to raise paddle for Team Rep
  useEffect(() => {
    if (!isTeamRep) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
      if (myBidCheck.valid) {
        e.preventDefault();
        onRaisePaddle();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isTeamRep, myBidCheck.valid, onRaisePaddle]);

  const currentPlayer = snapshot.currentPlayer?.player || null;
  const highestFranchise = snapshot.currentHighestFranchiseId
    ? FRANCHISE_MAP[snapshot.currentHighestFranchiseId]
    : null;

  return (
    <div className="max-w-[1600px] mx-auto px-3 sm:px-5 py-3 sm:py-4 flex flex-col gap-3.5">
      {/* Mobile Section Switcher */}
      <div className="flex lg:hidden rounded-2xl bg-arena-surface border border-white/10 p-1 text-xs font-bold">
        {[
          ['stage', 'Live Stage'],
          ['teams', '10 Franchises'],
          ['activity', 'Activity & Stats'],
        ].map(([id, label]) => (
          <button
            key={id}
            onClick={() => setMobilePanel(id as typeof mobilePanel)}
            className={`flex-1 py-2 rounded-xl transition ${
              mobilePanel === id ? 'bg-arena-gold text-arena-bg' : 'text-slate-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Main 3-Column Broadcast Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LEFT COLUMN — TEN FRANCHISES */}
        <aside
          className={`lg:col-span-3 space-y-2 ${mobilePanel === 'teams' ? 'block' : 'hidden lg:block'}`}
        >
          <div className="flex items-center justify-between px-1 mb-1">
            <h2 className="font-display text-xs font-extrabold uppercase tracking-widest text-slate-400">
              Ten Franchises
            </h2>
            <span className="text-[11px] text-slate-500">Tap for squad</span>
          </div>

          <div className="space-y-2">
            {snapshot.teams.map((team) => {
              const isLeading = snapshot.currentHighestFranchiseId === team.franchiseId;
              const isMine = session.franchiseId === team.franchiseId;
              return (
                <button
                  key={team.franchiseId}
                  onClick={() => onInspectTeam(team)}
                  className={`w-full text-left rounded-2xl p-2.5 border transition-all flex items-center justify-between gap-2.5 ${
                    isLeading
                      ? 'bg-arena-elevated border-arena-gold shadow-lg shadow-arena-gold/20 scale-[1.01]'
                      : isMine
                        ? 'bg-arena-card/95 border-sky-400/50 hover:border-sky-300'
                        : 'bg-arena-surface/85 border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FranchiseLogo code={team.franchiseId} size="sm" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-display font-extrabold text-sm text-white">
                          {team.franchise.code}
                        </span>
                        {isLeading && (
                          <span className="px-1.5 py-0.2 rounded text-[9px] font-black uppercase bg-arena-gold text-arena-bg">
                            LEADING
                          </span>
                        )}
                        {isMine && !isLeading && (
                          <span className="px-1.5 py-0.2 rounded text-[9px] font-bold uppercase bg-sky-500/25 text-sky-300">
                            YOU
                          </span>
                        )}
                        {team.isBiddingRestricted && (
                          <span className="px-1.5 py-0.2 rounded text-[9px] font-bold uppercase bg-rose-500/25 text-rose-300">
                            LOCKED
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 flex items-center gap-2">
                        <span>
                          Squad {team.totalSquadCount}/{team.maxSquadSize}
                        </span>
                        <span>·</span>
                        <span>Ovs {team.totalOverseasCount}/{team.maxOverseas}</span>
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="font-mono text-sm font-bold text-arena-gold-bright">
                      {formatINR(team.remainingPursePaise, true)}
                    </div>
                    <div className="flex items-center justify-end gap-1 text-[10px] text-slate-400">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          team.isConnected ? 'bg-emerald-400' : team.isOccupied ? 'bg-amber-400' : 'bg-slate-600'
                        }`}
                      />
                      <span>{team.availableSlots} open</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* CENTER STAGE — CURRENT PLAYER & LIVE BIDDING BLOCK */}
        <section
          className={`lg:col-span-6 space-y-4 ${mobilePanel === 'stage' ? 'block' : 'hidden lg:block'}`}
        >
          {/* Status / Pool Progress Ribbon */}
          <div className="glass-panel rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                  snapshot.status === 'LIVE'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-current animate-pulse" />
                {snapshot.status}
              </span>
              {snapshot.poolProgress.currentSet && (
                <span className="px-2.5 py-0.5 rounded-full bg-arena-gold/15 text-arena-gold-bright font-semibold">
                  Set {snapshot.poolProgress.currentSet}
                </span>
              )}
            </div>

            <div className="flex items-center gap-3 text-slate-300">
              <span>
                Pool:{' '}
                <strong className="font-mono text-white">
                  {snapshot.poolProgress.auctionedCount}/{snapshot.poolProgress.totalCount}
                </strong>
              </span>
              <button
                onClick={onOpenPool}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-arena-gold-bright font-semibold transition"
              >
                <Search className="w-3.5 h-3.5" /> Browse Pool
              </button>
            </div>
          </div>

          {/* Current Player Showcase Card */}
          {currentPlayer ? (
            <div className="glass-panel gold-border-glow rounded-3xl p-5 sm:p-6 relative overflow-hidden">
              {/* Subtle Franchise Glow when someone leads */}
              {highestFranchise && (
                <div
                  className="pointer-events-none absolute -top-24 -right-24 w-64 h-64 rounded-full blur-3xl opacity-20 transition-colors duration-500"
                  style={{ backgroundColor: highestFranchise.primaryColor }}
                />
              )}

              {/* Authoritative Countdown Timer Bar */}
              <div className="mb-5">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-300">
                    <Clock className={`w-3.5 h-3.5 ${isLowTime ? 'text-rose-400 animate-pulse' : 'text-arena-gold'}`} />
                    {snapshot.status === 'PAUSED'
                      ? 'Timer Paused'
                      : isTimerExpired
                        ? 'Time Expired — Awaiting AUCTIONEER Gavel'
                        : 'Auction Clock'}
                  </span>
                  <span
                    className={`font-mono text-base font-extrabold ${
                      isTimerExpired
                        ? 'text-rose-400'
                        : isLowTime
                          ? 'text-rose-400 animate-pulse'
                          : 'text-arena-gold-bright'
                    }`}
                  >
                    {remainingSec}s
                  </span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-arena-bg/90 overflow-hidden border border-white/10">
                  <div
                    className={`h-full rounded-full transition-all duration-150 ${
                      isTimerExpired || isLowTime
                        ? 'bg-gradient-to-r from-rose-600 to-rose-400'
                        : 'bg-gradient-to-r from-arena-gold-dim via-arena-gold to-arena-gold-bright'
                    }`}
                    style={{ width: `${timerPct}%` }}
                  />
                </div>
              </div>

              {/* Player Identity Hero */}
              <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
                <PlayerPortrait
                  imageUrl={currentPlayer.imageUrl}
                  playerName={currentPlayer.fullName}
                  size="xl"
                  className="shadow-xl ring-2 ring-arena-gold/35"
                />

                <div className="flex-1 text-center sm:text-left min-w-0 w-full">
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5 mb-2">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-arena-gold/20 text-arena-gold-bright border border-arena-gold/35">
                      #{currentPlayer.auctionSequence} · {currentPlayer.officialAuctionSet}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white/10 text-slate-200">
                      {currentPlayer.cappedStatus}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                        currentPlayer.overseasStatus === 1
                          ? 'bg-sky-500/20 text-sky-300 border border-sky-400/30'
                          : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                      }`}
                    >
                      {currentPlayer.overseasStatus === 1 ? 'Overseas' : 'Indian'}
                    </span>
                  </div>

                  <div className="flex items-center justify-center sm:justify-between gap-2">
                    <h1 className="font-display text-3xl sm:text-4xl font-black text-white tracking-tight truncate">
                      {currentPlayer.fullName}
                    </h1>
                    <button
                      onClick={() => onInspectPlayer(currentPlayer)}
                      className="p-2 rounded-xl bg-white/5 hover:bg-white/15 text-slate-300 shrink-0 transition"
                      title="View full verified profile & stats"
                    >
                      <Info className="w-4 h-4" />
                    </button>
                  </div>

                  <p className="text-sm text-slate-300 mt-1">
                    {currentPlayer.countryFlag} {currentPlayer.country}
                    {currentPlayer.age ? ` · Age ${currentPlayer.age}` : ''}
                    {currentPlayer.previousTeam ? ` · Prev: ${currentPlayer.previousTeam}` : ''}
                  </p>

                  {/* Playing Variant / Style Pills */}
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mt-3">
                    <span className="px-3 py-1 rounded-xl bg-arena-elevated border border-arena-gold/30 text-xs font-bold text-arena-gold-bright">
                      {currentPlayer.role}
                    </span>
                    {currentPlayer.secondaryRole && (
                      <span className="px-2.5 py-1 rounded-xl bg-white/5 border border-white/10 text-xs text-slate-300">
                        {currentPlayer.secondaryRole}
                      </span>
                    )}
                    <span className="px-2.5 py-1 rounded-xl bg-white/5 border border-white/10 text-xs text-slate-300">
                      Bat: {currentPlayer.battingHand}
                    </span>
                    {currentPlayer.bowlingStyle && (
                      <span className="px-2.5 py-1 rounded-xl bg-white/5 border border-white/10 text-xs text-slate-300">
                        Bowl: {currentPlayer.bowlingStyle}
                      </span>
                    )}
                  </div>

                  {/* Verified IPL Quick Stats Strip */}
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 mt-4">
                    {[
                      ['Base', formatINR(currentPlayer.basePricePaise, true)],
                      ['IPL Mat', currentPlayer.iplMatches ?? 'N/A'],
                      ['Runs', currentPlayer.iplRuns ?? 'N/A'],
                      ['SR', currentPlayer.iplStrikeRate ?? 'N/A'],
                      ['Wkts', currentPlayer.iplWickets ?? 'N/A'],
                      ['Econ', currentPlayer.iplEconomy ?? 'N/A'],
                    ].map(([lbl, val]) => (
                      <div
                        key={String(lbl)}
                        className="rounded-xl bg-arena-bg/75 border border-white/10 px-2 py-2 text-center"
                      >
                        <div className="text-[10px] uppercase tracking-wider text-slate-400">{lbl}</div>
                        <div className="font-mono text-xs sm:text-sm font-bold text-white mt-0.5">
                          {val}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* LIVE BIDDING STAGE BANNER */}
              <div className="mt-6 pt-5 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <div className="rounded-2xl bg-arena-bg/85 border border-arena-gold/30 p-4 flex items-center justify-between">
                  <div>
                    <div className="text-[11px] uppercase tracking-widest text-slate-400">
                      {snapshot.currentBidPaise ? 'Current Highest Bid' : 'Opening Base Price'}
                    </div>
                    <div className="font-mono text-3xl sm:text-4xl font-black text-arena-gold-bright mt-0.5">
                      {formatINR(snapshot.currentBidPaise ?? currentPlayer.basePricePaise)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] uppercase text-slate-400">Next Paddle</div>
                    <div className="font-mono text-sm font-bold text-slate-200">
                      {formatINR(snapshot.nextRequiredBidPaise)}
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl bg-arena-bg/85 border border-white/10 p-4 flex items-center gap-3.5">
                  {highestFranchise ? (
                    <>
                      <FranchiseLogo code={highestFranchise.code} size="md" />
                      <div className="min-w-0">
                        <div className="text-[11px] uppercase tracking-widest text-emerald-400 font-semibold">
                          Highest Bidder
                        </div>
                        <div className="font-display text-xl font-extrabold text-white truncate">
                          {highestFranchise.code} — {highestFranchise.name}
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="text-sm text-slate-400 flex items-center gap-2.5">
                      <Gavel className="w-5 h-5 text-arena-gold/70" />
                      <span>Awaiting opening paddle raise at {formatINR(currentPlayer.basePricePaise)}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="glass-panel rounded-3xl p-10 text-center space-y-4">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-arena-gold/15 border border-arena-gold/35 flex items-center justify-center text-arena-gold-bright">
                <Gavel className="w-8 h-8" />
              </div>
              <h2 className="font-display text-2xl font-extrabold text-white">
                Auction Stage Ready for Next Player
              </h2>
              <p className="text-sm text-slate-400 max-w-md mx-auto">
                {isAdmin
                  ? 'Nominate the next player in sequence or browse the official shortlisted pool to bring a player onto the block.'
                  : 'Waiting for the AUCTIONEER to nominate the next player onto the auction block.'}
              </p>
              {isAdmin && (
                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <button
                    onClick={() => onAdminAction('NOMINATE_NEXT')}
                    className="px-6 py-3 rounded-2xl bg-gradient-to-r from-arena-gold to-arena-gold-bright text-arena-bg font-display font-extrabold text-sm flex items-center gap-2 hover:brightness-110 transition"
                  >
                    <Play className="w-4 h-4 fill-current" /> Nominate Next Player
                  </button>
                  <button
                    onClick={onOpenPool}
                    className="px-5 py-3 rounded-2xl bg-white/10 hover:bg-white/15 text-white font-semibold text-sm flex items-center gap-2 transition"
                  >
                    <Search className="w-4 h-4 text-arena-gold" /> Search & Select Player
                  </button>
                </div>
              )}
            </div>
          )}

          {/* BOTTOM INTERACTION DOCK — TEAM PADDLE OR ADMIN AUCTIONEER PANEL */}
          {isTeamRep && myTeam && (
            <div className="glass-panel rounded-3xl p-4 sm:p-5 border-2" style={{ borderColor: `${myTeam.franchise.primaryColor}88` }}>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <FranchiseLogo code={myTeam.franchiseId} size="md" />
                  <div>
                    <div className="text-xs text-slate-400 uppercase tracking-wider">Your Franchise Paddle</div>
                    <div className="font-display text-lg font-extrabold text-white">
                      {myTeam.franchise.code} · {myTeam.franchise.name}
                    </div>
                    <div className="text-xs text-slate-300 font-mono">
                      Purse: <span className="text-arena-gold-bright font-bold">{formatINR(myTeam.remainingPursePaise)}</span> · Slots: {myTeam.availableSlots} · Ovs: {myTeam.availableOverseasSlots}
                    </div>
                  </div>
                </div>

                <button
                  onClick={onRaisePaddle}
                  disabled={!myBidCheck.valid}
                  className="relative px-7 py-4 rounded-2xl font-display font-black text-base sm:text-lg tracking-wide flex items-center justify-center gap-3 transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed shadow-xl"
                  style={{
                    background: myBidCheck.valid
                      ? `linear-gradient(135deg, ${myTeam.franchise.primaryColor}, ${myTeam.franchise.accentColor})`
                      : '#1E293B',
                    color:
                      myTeam.franchise.code === 'CSK' && myBidCheck.valid ? '#0B1226' : '#FFFFFF',
                  }}
                >
                  <Hand className="w-6 h-6" />
                  <div className="text-left leading-tight">
                    <div>{myTeam.franchise.code} RAISE PADDLE</div>
                    {snapshot.nextRequiredBidPaise && (
                      <div className="font-mono text-xs opacity-90">
                        Bid {formatINR(snapshot.nextRequiredBidPaise)} (Space)
                      </div>
                    )}
                  </div>
                </button>
              </div>

              {bidFeedback && (
                <div
                  className={`mt-3 rounded-xl px-3.5 py-2 text-xs font-semibold flex items-center gap-2 ${
                    bidFeedback.accepted
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                  }`}
                >
                  {bidFeedback.accepted ? <Wifi className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
                  {bidFeedback.message}
                </div>
              )}

              {!bidFeedback && !myBidCheck.valid && currentPlayer && (
                <div className="mt-3 rounded-xl px-3.5 py-2 text-xs text-slate-400 bg-arena-bg/60 border border-white/5">
                  {myBidCheck.reason}
                </div>
              )}
            </div>
          )}

          {isAdmin && (
            <div className="glass-panel gold-border-glow rounded-3xl p-4 sm:p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-arena-gold text-arena-bg font-extrabold text-[11px] uppercase tracking-wider">
                    AUCTIONEER CONTROLS
                  </span>
                  <span className="text-xs text-slate-400">Authoritative gavel & sequence management</span>
                </div>
                <button
                  onClick={() => onAdminAction(snapshot.status === 'PAUSED' ? 'RESUME_AUCTION' : 'PAUSE_AUCTION')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white transition"
                >
                  {snapshot.status === 'PAUSED' ? (
                    <>
                      <Play className="w-3.5 h-3.5 text-emerald-400" /> Resume
                    </>
                  ) : (
                    <>
                      <Pause className="w-3.5 h-3.5 text-amber-400" /> Pause
                    </>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <button
                  onClick={() => onAdminAction('DECLARE_SOLD')}
                  disabled={!currentPlayer || !snapshot.currentHighestFranchiseId}
                  className="py-3 px-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-35 disabled:cursor-not-allowed text-white font-display font-extrabold text-sm flex items-center justify-center gap-1.5 transition shadow-lg shadow-emerald-900/30"
                >
                  <Gavel className="w-4 h-4" /> DECLARE SOLD
                </button>

                <button
                  onClick={() => onAdminAction('DECLARE_UNSOLD')}
                  disabled={!currentPlayer}
                  className="py-3 px-3 rounded-2xl bg-rose-600/85 hover:bg-rose-500 disabled:opacity-35 disabled:cursor-not-allowed text-white font-display font-extrabold text-sm flex items-center justify-center gap-1.5 transition"
                >
                  <XCircle className="w-4 h-4" /> UNSOLD
                </button>

                <button
                  onClick={() => onAdminAction('NOMINATE_NEXT')}
                  disabled={Boolean(currentPlayer)}
                  className="py-3 px-3 rounded-2xl bg-gradient-to-r from-arena-gold to-arena-gold-bright disabled:opacity-35 disabled:cursor-not-allowed text-arena-bg font-display font-extrabold text-sm flex items-center justify-center gap-1.5 transition"
                >
                  <Play className="w-4 h-4 fill-current" /> NEXT PLAYER
                </button>

                <button
                  onClick={() => onAdminAction('SKIP_PLAYER')}
                  disabled={!currentPlayer}
                  className="py-3 px-3 rounded-2xl bg-white/10 hover:bg-white/15 disabled:opacity-35 disabled:cursor-not-allowed text-slate-100 font-bold text-sm flex items-center justify-center gap-1.5 transition"
                >
                  <SkipForward className="w-4 h-4" /> SKIP
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-xs">
                <button
                  onClick={onOpenPool}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 font-semibold transition"
                >
                  <Search className="w-3.5 h-3.5 text-arena-gold" /> Search / Nominate / Reopen Player
                </button>

                <button
                  onClick={() => {
                    if (
                      window.confirm(
                        'End the auction and reveal all ten final squads? This concludes live bidding.'
                      )
                    ) {
                      onAdminAction('END_AUCTION');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 font-bold transition"
                >
                  <Flag className="w-3.5 h-3.5" /> End Auction & Reveal Squads
                </button>
              </div>
            </div>
          )}

          {session.role === 'SPECTATOR' && (
            <div className="glass-panel rounded-2xl p-3.5 text-center text-xs text-slate-300">
              Watching live as <span className="font-bold text-arena-gold-bright">SPECTATOR</span> · Click any franchise on the left to inspect their squad & purse.
            </div>
          )}
        </section>

        {/* RIGHT COLUMN — LIVE ACTIVITY, BIDS, TRANSACTIONS & STATS */}
        <aside
          className={`lg:col-span-3 glass-panel rounded-3xl overflow-hidden flex flex-col max-h-[760px] ${
            mobilePanel === 'activity' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <div className="grid grid-cols-3 border-b border-white/10 bg-arena-surface/70 p-1.5 gap-1 text-[11px] font-bold">
            <button
              onClick={() => setRightTab('activity')}
              className={`py-2 rounded-xl flex items-center justify-center gap-1 transition ${
                rightTab === 'activity' ? 'bg-arena-gold text-arena-bg' : 'text-slate-300 hover:bg-white/5'
              }`}
            >
              <Activity className="w-3.5 h-3.5" /> Live
            </button>
            <button
              onClick={() => setRightTab('history')}
              className={`py-2 rounded-xl flex items-center justify-center gap-1 transition ${
                rightTab === 'history' ? 'bg-arena-gold text-arena-bg' : 'text-slate-300 hover:bg-white/5'
              }`}
            >
              <History className="w-3.5 h-3.5" /> Sold/Log
            </button>
            <button
              onClick={() => setRightTab('stats')}
              className={`py-2 rounded-xl flex items-center justify-center gap-1 transition ${
                rightTab === 'stats' ? 'bg-arena-gold text-arena-bg' : 'text-slate-300 hover:bg-white/5'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" /> Stats
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            {rightTab === 'activity' && (
              <>
                {snapshot.currentPlayerBids.length > 0 && (
                  <div className="space-y-1.5 pb-3 border-b border-white/10">
                    <div className="text-[10px] font-bold uppercase tracking-widest text-arena-gold-bright flex items-center gap-1">
                      <TrendingUp className="w-3 h-3" /> Current Player Bid Ladder
                    </div>
                    {snapshot.currentPlayerBids.slice(0, 8).map((b, idx) => (
                      <div
                        key={b.bidId}
                        className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs ${
                          idx === 0
                            ? 'bg-arena-gold/15 border border-arena-gold/40 animate-bid-flash'
                            : 'bg-arena-bg/60 border border-white/5'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <FranchiseLogo code={b.franchiseId} size="xs" />
                          <span className="font-bold text-white">{b.franchiseId}</span>
                        </div>
                        <span className="font-mono font-bold text-arena-gold-bright">
                          {formatINR(b.amountPaise)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                    Live Room Feed
                  </div>
                  {snapshot.recentEvents.map((ev) => (
                    <div
                      key={ev.eventId}
                      className="rounded-xl bg-arena-bg/55 border border-white/5 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2 mb-0.5">
                        <span className="font-bold text-arena-gold-bright">{ev.actorLabel}</span>
                        <span className="text-[10px] text-slate-500 font-mono">
                          {new Date(ev.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </span>
                      </div>
                      <div className="text-slate-200 leading-snug">{ev.message}</div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {rightTab === 'history' && (
              <div className="space-y-2">
                {snapshot.recentTransactions.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-8">No auction transactions recorded yet.</p>
                ) : (
                  snapshot.recentTransactions.map((tx) => (
                    <div
                      key={tx.transactionId}
                      className="rounded-xl bg-arena-bg/65 border border-white/10 p-2.5 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white truncate">{tx.playerName}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            tx.transactionType === 'SOLD'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : tx.transactionType === 'UNSOLD'
                                ? 'bg-rose-500/20 text-rose-300'
                                : tx.transactionType === 'CORRECTION_UNDO'
                                  ? 'bg-purple-500/20 text-purple-300'
                                  : 'bg-white/10 text-slate-300'
                          }`}
                        >
                          {tx.transactionType.replace('_', ' ')}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-slate-400">
                        <span>
                          {tx.franchiseId ? `${tx.franchiseId}` : tx.role}
                        </span>
                        <span className="font-mono font-bold text-arena-gold-bright">
                          {tx.amountPaise ? formatINR(tx.amountPaise) : '—'}
                        </span>
                      </div>
                      {tx.reason && (
                        <div className="text-[11px] text-slate-400 italic">Audit: {tx.reason}</div>
                      )}
                      {isAdmin && (tx.transactionType === 'SOLD' || tx.transactionType === 'UNSOLD') && (
                        <button
                          onClick={() =>
                            setCorrectTarget({ playerId: tx.playerId, playerName: tx.playerName })
                          }
                          className="inline-flex items-center gap-1 text-[11px] text-amber-300 hover:underline pt-1"
                        >
                          <Undo2 className="w-3 h-3" /> Undo / Correct Result
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {rightTab === 'stats' && (
              <div className="space-y-2.5 text-xs">
                {[
                  ['Players Sold', snapshot.stats.soldCount],
                  ['Players Unsold', snapshot.stats.unsoldCount],
                  ['Remaining Pool', snapshot.stats.pendingCount],
                  ['Total Money Spent', formatINR(snapshot.stats.totalSpentPaise)],
                  ['Average Sale Price', formatINR(snapshot.stats.averageSoldPricePaise)],
                  [
                    'Highest Purchase',
                    snapshot.stats.highestSale
                      ? `${snapshot.stats.highestSale.playerName} (${snapshot.stats.highestSale.franchiseId}) · ${formatINR(snapshot.stats.highestSale.amountPaise, true)}`
                      : 'N/A',
                  ],
                ].map(([label, val]) => (
                  <div
                    key={String(label)}
                    className="rounded-xl bg-arena-bg/70 border border-white/10 p-3 flex items-center justify-between gap-2"
                  >
                    <span className="text-slate-400">{label}</span>
                    <span className="font-mono font-bold text-white text-right">{val}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Audit Correction Modal (Admin Only) */}
      {correctTarget && isAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setCorrectTarget(null)}
        >
          <div
            className="glass-panel gold-border-glow rounded-3xl p-6 max-w-md w-full space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-xl font-bold text-white flex items-center gap-2">
              <Undo2 className="w-5 h-5 text-amber-400" />
              Undo / Correct Auction Result
            </h3>
            <p className="text-xs text-slate-300">
              Reversing the result for <strong>{correctTarget.playerName}</strong> will restore any deducted purse,
              squad slot, and overseas slot, and write a permanent audit entry.
            </p>
            <input
              type="text"
              value={correctReason}
              onChange={(e) => setCorrectReason(e.target.value)}
              placeholder="Required audit reason (e.g., Accidental gavel click)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-arena-bg border border-white/15 text-sm text-white focus:outline-none focus:border-arena-gold"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setCorrectTarget(null)}
                className="px-4 py-2 rounded-xl bg-white/10 text-xs font-bold text-slate-200"
              >
                Cancel
              </button>
              <button
                disabled={correctReason.trim().length < 3}
                onClick={() => {
                  onAdminAction('CORRECT_RESULT', {
                    playerId: correctTarget.playerId,
                    reason: correctReason.trim(),
                  });
                  setCorrectTarget(null);
                  setCorrectReason('');
                }}
                className="px-4 py-2 rounded-xl bg-amber-500 text-arena-bg text-xs font-extrabold disabled:opacity-40"
              >
                Confirm Correction
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
