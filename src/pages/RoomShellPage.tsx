import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Gavel,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  LogOut,
  AlertOctagon,
  Home,
} from 'lucide-react';
import type {
  AuctionConfig,
  FranchiseCode,
  PlayerRecord,
  RoomStateSnapshot,
  RoomTeamState,
  SessionIdentity,
} from '@shared/types';
import { api } from '../lib/api';
import { soundEngine } from '../lib/sound';
import { useAuctionSocket } from '../hooks/useAuctionSocket';
import { LobbyView } from '../components/LobbyView';
import { LiveAuctionView } from '../components/LiveAuctionView';
import { FinalSquadRevealView } from '../components/FinalSquadRevealView';
import { PlayerDetailModal } from '../components/PlayerDetailModal';
import { TeamDashboardModal } from '../components/TeamDashboardModal';
import { PlayerPoolModal } from '../components/PlayerPoolModal';
import { SoldUnsoldOverlay, type ResultBannerData } from '../components/SoldUnsoldOverlay';
import { FranchiseLogo } from '../components/FranchiseLogo';

export function RoomShellPage() {
  const { roomCode: rawCode } = useParams();
  const roomCode = (rawCode || '').toUpperCase();
  const navigate = useNavigate();

  const [session, setSession] = useState<SessionIdentity | null>(null);
  const [snapshot, setSnapshot] = useState<RoomStateSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);

  const [bidFeedback, setBidFeedback] = useState<{ accepted: boolean; message: string } | null>(null);
  const [toast, setToast] = useState<{ type: 'info' | 'error'; text: string } | null>(null);
  const [resultOverlay, setResultOverlay] = useState<ResultBannerData | null>(null);

  const [inspectPlayer, setInspectPlayer] = useState<PlayerRecord | null>(null);
  const [inspectTeam, setInspectTeam] = useState<RoomTeamState | null>(null);
  const [showPool, setShowPool] = useState(false);

  const lastSeenEventIdRef = useRef<string | null>(null);

  const showToast = useCallback((text: string, type: 'info' | 'error' = 'info') => {
    setToast({ text, type });
    window.setTimeout(() => setToast((cur) => (cur?.text === text ? null : cur)), 3600);
  }, []);

  // Restore secure HttpOnly cookie session on initial load & browser refresh
  useEffect(() => {
    if (!roomCode) {
      setFatalError('Missing room code.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setFatalError(null);

    api
      .restoreSession(roomCode)
      .then((res) => {
        if (!res.authenticated || !res.session) {
          // If room is completed, allow viewing final reveal; otherwise route to join page
          if (res.snapshot?.status === 'COMPLETED') {
            setSnapshot(res.snapshot);
            setSession({
              participantId: 'public-viewer',
              roomId: res.snapshot.roomId,
              roomCode: res.snapshot.roomCode,
              role: 'SPECTATOR',
              franchiseId: null,
              displayLabel: 'SPECTATOR',
              csrfToken: '',
            });
          } else {
            navigate(`/join/${roomCode}`, { replace: true });
            return;
          }
        } else {
          setSession(res.session);
          setSnapshot(res.snapshot);
          if (res.snapshot.recentEvents[0]) {
            lastSeenEventIdRef.current = res.snapshot.recentEvents[0].eventId;
          }
        }
      })
      .catch((err) => {
        setFatalError(err instanceof Error ? err.message : 'Auction room could not be loaded.');
      })
      .finally(() => setLoading(false));
  }, [roomCode, navigate]);

  const handleSnapshotUpdate = useCallback((next: RoomStateSnapshot) => {
    setSnapshot(next);

    const latest = next.recentEvents[0];
    if (latest && latest.eventId !== lastSeenEventIdRef.current) {
      lastSeenEventIdRef.current = latest.eventId;

      if (latest.eventType === 'BID_ACCEPTED') {
        soundEngine.playBidAccepted();
      } else if (latest.eventType === 'PLAYER_SOLD') {
        soundEngine.playSold();
        setResultOverlay({
          type: 'SOLD',
          playerName: String(latest.payload.playerName || 'Player'),
          franchiseId: latest.payload.franchiseId as FranchiseCode | undefined,
          amountPaise: Number(latest.payload.amountPaise || 0),
        });
        window.setTimeout(() => setResultOverlay(null), 3500);
      } else if (latest.eventType === 'PLAYER_UNSOLD') {
        soundEngine.playUnsold();
        setResultOverlay({
          type: 'UNSOLD',
          playerName: String(latest.payload.playerName || 'Player'),
        });
        window.setTimeout(() => setResultOverlay(null), 2600);
      }
    }
  }, []);

  const { connectionState, serverOffsetMs, sendMessage } = useAuctionSocket({
    roomCode,
    enabled: Boolean(session && session.participantId !== 'public-viewer'),
    onSnapshot: handleSnapshotUpdate,
    onBidResult: (res) => {
      setBidFeedback({ accepted: res.accepted, message: res.message });
      window.setTimeout(() => setBidFeedback(null), 3000);
    },
    onActionResult: (res) => {
      showToast(res.message, res.ok ? 'info' : 'error');
    },
    onError: (code, msg) => {
      showToast(msg, 'error');
      if (code === 'REMOVED_BY_ADMIN') {
        navigate(`/join/${roomCode}`, { replace: true });
      }
    },
  });

  const handleRaisePaddle = useCallback(async () => {
    if (!session || !snapshot) return;
    soundEngine.playPaddleClick();
    const idempotencyKey = `${session.franchiseId || 'T'}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const sentViaWs = sendMessage({
      type: 'PLACE_BID',
      idempotencyKey,
    });

    if (!sentViaWs) {
      // Reliable HTTP fallback when WebSocket is momentarily reconnecting
      try {
        const res = await api.placeBidHttp(roomCode, { idempotencyKey }, session.csrfToken);
        setBidFeedback({ accepted: res.accepted, message: res.message });
        if (res.snapshot) handleSnapshotUpdate(res.snapshot);
      } catch (err) {
        setBidFeedback({
          accepted: false,
          message: err instanceof Error ? err.message : 'Bid rejected.',
        });
      }
    }
  }, [session, snapshot, sendMessage, roomCode, handleSnapshotUpdate]);

  const handleAdminAction = useCallback(
    async (
      action:
        | 'START_AUCTION'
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
        | 'CLOSE_ROOM'
        | 'TOGGLE_TEAM_RESTRICTION',
      opts?: { playerId?: string; franchiseId?: FranchiseCode; reason?: string }
    ) => {
      if (!session) return;
      const sentViaWs = sendMessage({
        type: 'ADMIN_ACTION',
        action,
        playerId: opts?.playerId,
        franchiseId: opts?.franchiseId,
        reason: opts?.reason,
      });

      if (!sentViaWs) {
        try {
          const res = await api.adminActionHttp(
            roomCode,
            { action, ...opts },
            session.csrfToken
          );
          if (res.snapshot) handleSnapshotUpdate(res.snapshot);
          showToast(res.message, res.ok ? 'info' : 'error');
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Admin action failed.', 'error');
        }
      }
    },
    [session, sendMessage, roomCode, handleSnapshotUpdate, showToast]
  );

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  const handleLeave = async () => {
    if (session && session.csrfToken) {
      await api.leaveRoom(roomCode, session.csrfToken).catch(() => {});
    }
    navigate('/');
  };

  if (loading) {
    return (
      <div className="min-h-screen stadium-bg flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-arena-gold/20 border border-arena-gold/40 flex items-center justify-center text-arena-gold-bright animate-pulse">
            <Gavel className="w-6 h-6" />
          </div>
          <p className="text-sm text-slate-300 font-medium">Restoring auction room session...</p>
        </div>
      </div>
    );
  }

  if (fatalError || !snapshot || !session) {
    return (
      <div className="min-h-screen stadium-bg flex items-center justify-center p-4">
        <div className="glass-panel rounded-3xl p-8 max-w-md w-full text-center space-y-4">
          <AlertOctagon className="w-12 h-12 text-rose-400 mx-auto" />
          <h1 className="font-display text-2xl font-extrabold text-white">Room Unavailable</h1>
          <p className="text-sm text-slate-300">{fatalError || 'This auction room does not exist or was closed.'}</p>
          <div className="flex justify-center gap-3 pt-2">
            <Link
              to="/"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-arena-gold text-arena-bg font-bold text-sm"
            >
              <Home className="w-4 h-4" /> Arena Home
            </Link>
            <Link
              to="/join"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white/10 text-white font-bold text-sm"
            >
              Try Another Code
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (snapshot.status === 'CLOSED') {
    return (
      <div className="min-h-screen stadium-bg flex items-center justify-center p-4">
        <div className="glass-panel rounded-3xl p-8 max-w-md w-full text-center space-y-4">
          <Gavel className="w-12 h-12 text-slate-400 mx-auto" />
          <h1 className="font-display text-2xl font-extrabold text-white">Auction Room Closed</h1>
          <p className="text-sm text-slate-300">
            Room <span className="font-mono font-bold text-arena-gold-bright">{snapshot.roomCode}</span> has been closed by the AUCTIONEER.
          </p>
          <Link
            to="/"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-arena-gold text-arena-bg font-bold text-sm"
          >
            <Home className="w-4 h-4" /> Return Home
          </Link>
        </div>
      </div>
    );
  }

  // Keep inspected team synchronized with live snapshot updates
  const liveInspectedTeam = inspectTeam
    ? snapshot.teams.find((t) => t.franchiseId === inspectTeam.franchiseId) || inspectTeam
    : null;

  return (
    <div className="min-h-screen stadium-bg flex flex-col">
      {/* Persistent Top Broadcast Header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-arena-bg/85 backdrop-blur-md">
        <div className="max-w-[1600px] mx-auto px-3 sm:px-5 h-14 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <Link to="/" className="flex items-center gap-2 shrink-0">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-arena-gold to-arena-gold-bright flex items-center justify-center text-arena-bg">
                <Gavel className="w-4 h-4" />
              </div>
              <span className="hidden lg:inline font-display font-black text-sm tracking-wider text-white">
                IPL AUCTION <span className="text-arena-gold-bright">ARENA</span>
              </span>
            </Link>

            <span className="text-slate-600 shrink-0">/</span>

            <span className="shrink-0 font-mono text-xs sm:text-sm font-bold text-arena-gold-bright px-2.5 py-1 rounded-lg bg-arena-gold/10 border border-arena-gold/30">
              {snapshot.roomCode}
            </span>

            <span className="hidden xl:inline text-xs text-slate-400 truncate">
              {snapshot.season.name}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {/* Identity Pill — STRICTLY Franchise or AUCTIONEER/SPECTATOR */}
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-arena-surface border border-white/10 shrink-0">
              {session.franchiseId && <FranchiseLogo code={session.franchiseId} size="xs" />}
              <span className="text-xs font-extrabold tracking-wide text-white whitespace-nowrap">
                {session.displayLabel}
              </span>
            </div>

            {/* Live Connection Status */}
            <div
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold border ${
                connectionState === 'connected'
                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
              }`}
              title={`Real-time WebSocket: ${connectionState}`}
            >
              {connectionState === 'connected' ? (
                <Wifi className="w-3.5 h-3.5" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 animate-pulse" />
              )}
              <span className="hidden sm:inline capitalize">{connectionState}</span>
            </div>

            <button
              onClick={toggleMute}
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 transition"
              title={muted ? 'Unmute audio effects' : 'Mute audio effects'}
              aria-label="Toggle sound"
            >
              {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              onClick={handleLeave}
              className="p-2 rounded-xl bg-white/5 hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 transition"
              title="Leave room"
              aria-label="Leave room"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-16 right-4 z-40 max-w-sm">
          <div
            className={`rounded-2xl px-4 py-3 text-xs font-bold shadow-2xl border backdrop-blur-md ${
              toast.type === 'error'
                ? 'bg-rose-950/90 border-rose-500/50 text-rose-200'
                : 'bg-arena-elevated/95 border-arena-gold/50 text-arena-gold-bright'
            }`}
          >
            {toast.text}
          </div>
        </div>
      )}

      {/* Main Active View */}
      <main className="flex-1">
        {snapshot.status === 'LOBBY' && (
          <LobbyView
            snapshot={snapshot}
            session={session}
            onStartAuction={() => handleAdminAction('START_AUCTION')}
            onUpdateConfig={async (partial: Partial<AuctionConfig>) => {
              const res = await api.updateConfig(roomCode, partial, session.csrfToken);
              setSnapshot(res.snapshot);
              showToast('Auction configuration updated.');
            }}
            onRemoveFranchise={async (franchiseId) => {
              const res = await api.removeParticipant(roomCode, franchiseId, session.csrfToken);
              setSnapshot(res.snapshot);
              showToast(`Released ${franchiseId} seat.`);
            }}
            onReassignFranchise={async (from, to) => {
              const res = await api.reassignParticipant(roomCode, from, to, session.csrfToken);
              setSnapshot(res.snapshot);
              showToast(`Reassigned ${from} representative to ${to}.`);
            }}
            onInspectTeam={(t) => setInspectTeam(t)}
            onOpenPool={() => setShowPool(true)}
          />
        )}

        {(snapshot.status === 'LIVE' || snapshot.status === 'PAUSED') && (
          <LiveAuctionView
            snapshot={snapshot}
            session={session}
            serverOffsetMs={serverOffsetMs}
            bidFeedback={bidFeedback}
            onRaisePaddle={handleRaisePaddle}
            onAdminAction={handleAdminAction}
            onInspectPlayer={(p) => setInspectPlayer(p)}
            onInspectTeam={(t) => setInspectTeam(t)}
            onOpenPool={() => setShowPool(true)}
          />
        )}

        {snapshot.status === 'COMPLETED' && <FinalSquadRevealView snapshot={snapshot} />}
      </main>

      {/* Modals & Overlays */}
      <SoldUnsoldOverlay result={resultOverlay} onDismiss={() => setResultOverlay(null)} />

      <PlayerDetailModal player={inspectPlayer} onClose={() => setInspectPlayer(null)} />

      <TeamDashboardModal
        roomCode={snapshot.roomCode}
        team={liveInspectedTeam}
        onClose={() => setInspectTeam(null)}
      />

      {showPool && (
        <PlayerPoolModal
          roomCode={snapshot.roomCode}
          isAdmin={session.role === 'ADMIN'}
          canNominate={
            (snapshot.status === 'LIVE' || snapshot.status === 'PAUSED') && !snapshot.currentPlayer
          }
          onNominate={(playerId) => handleAdminAction('NOMINATE_PLAYER', { playerId })}
          onReopen={(playerId) => handleAdminAction('REOPEN_PLAYER', { playerId })}
          onInspectPlayer={(p) => setInspectPlayer(p)}
          onClose={() => setShowPool(false)}
        />
      )}
    </div>
  );
}
