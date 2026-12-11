import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Eye, KeyRound, Lock, Users, CheckCircle2 } from 'lucide-react';
import type { FranchiseCode, RoomTeamState, SeasonInfo } from '@shared/types';
import { formatINR } from '@shared/money';
import { api } from '../lib/api';
import { FranchiseLogo } from '../components/FranchiseLogo';

interface PreviewState {
  roomCode: string;
  status: string;
  season: SeasonInfo;
  allowSpectators: boolean;
  joinedCount: number;
  teams: RoomTeamState[];
}

export function JoinRoomPage() {
  const { roomCode: paramCode } = useParams();
  const navigate = useNavigate();

  const [codeInput, setCodeInput] = useState((paramCode || '').toUpperCase());
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [selectedFranchise, setSelectedFranchise] = useState<FranchiseCode | null>(null);
  const [loading, setLoading] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRoom = async (code: string) => {
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setError(null);
    setSelectedFranchise(null);
    try {
      // Check if user already has an active session in this room -> go straight in!
      const sessRes = await api.restoreSession(clean).catch(() => null);
      if (sessRes?.authenticated && sessRes.session) {
        navigate(`/room/${clean}`, { replace: true });
        return;
      }

      const data = await api.getRoomPreview(clean);
      setPreview(data);
    } catch (err) {
      setPreview(null);
      setError(err instanceof Error ? err.message : 'Unable to find auction room.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (paramCode) {
      setCodeInput(paramCode.toUpperCase());
      loadRoom(paramCode);
    }
  }, [paramCode]);

  const handleJoin = async (role: 'TEAM_REP' | 'SPECTATOR') => {
    if (!preview) return;
    if (role === 'TEAM_REP' && !selectedFranchise) return;

    setJoining(true);
    setError(null);
    try {
      await api.joinRoom(preview.roomCode, {
        role,
        franchiseId: role === 'TEAM_REP' ? selectedFranchise! : undefined,
      });
      navigate(`/room/${preview.roomCode}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to join room.');
      // Refresh availability
      loadRoom(preview.roomCode);
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="min-h-screen stadium-bg py-8 px-4 sm:px-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-400 hover:text-white transition"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Arena Home
        </Link>

        {/* Room Code Lookup Bar */}
        <div className="glass-panel gold-border-glow rounded-3xl p-6">
          <h1 className="font-display text-2xl sm:text-3xl font-black text-white mb-1">
            Join Auction Room
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mb-5">
            Enter your invitation code and claim one of the ten IPL franchises. No personal details required — your chosen franchise is your complete public identity.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadRoom(codeInput);
            }}
            className="flex flex-col sm:flex-row gap-3"
          >
            <div className="relative flex-1">
              <KeyRound className="w-4 h-4 text-arena-gold absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                placeholder="Enter Room Code (e.g. IPL27X9K)"
                className="w-full pl-11 pr-4 py-3.5 rounded-2xl bg-arena-bg border border-white/15 font-mono text-base font-bold tracking-widest text-white placeholder-slate-500 uppercase focus:outline-none focus:border-arena-gold"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !codeInput.trim()}
              className="px-7 py-3.5 rounded-2xl bg-gradient-to-r from-arena-gold to-arena-gold-bright text-arena-bg font-display font-black text-sm tracking-wide hover:brightness-110 disabled:opacity-40 transition"
            >
              {loading ? 'VALIDATING...' : 'FIND ROOM'}
            </button>
          </form>

          {error && (
            <div className="mt-4 rounded-xl bg-rose-500/15 border border-rose-500/35 px-4 py-3 text-sm text-rose-300">
              {error}
            </div>
          )}
        </div>

        {/* Team Selection Grid */}
        {preview && (
          <div className="glass-panel rounded-3xl p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/10">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-lg font-extrabold text-arena-gold-bright">
                    {preview.roomCode}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/10 text-slate-200 uppercase">
                    {preview.season.name}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-300 uppercase">
                    {preview.status}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  {preview.joinedCount}/10 franchises occupied · Select an available IPL franchise to control its paddle
                </p>
              </div>

              {preview.allowSpectators && (
                <button
                  onClick={() => handleJoin('SPECTATOR')}
                  disabled={joining}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-200 transition"
                >
                  <Eye className="w-4 h-4 text-sky-400" /> Watch as Spectator
                </button>
              )}
            </div>

            {preview.status !== 'LOBBY' ? (
              <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-5 text-center space-y-3">
                <p className="text-sm text-amber-200 font-semibold">
                  This auction has already started ({preview.status}). Franchise selection is locked.
                </p>
                {preview.allowSpectators && (
                  <button
                    onClick={() => handleJoin('SPECTATOR')}
                    disabled={joining}
                    className="px-6 py-3 rounded-xl bg-arena-gold text-arena-bg font-display font-extrabold text-sm"
                  >
                    Enter as Spectator
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 gap-3.5">
                  {preview.teams.map((team) => {
                    const isSelected = selectedFranchise === team.franchiseId;
                    const disabled = team.isOccupied;

                    return (
                      <button
                        type="button"
                        key={team.franchiseId}
                        disabled={disabled}
                        onClick={() => setSelectedFranchise(team.franchiseId)}
                        className={`text-left rounded-2xl p-4 border-2 transition-all ${
                          disabled
                            ? 'bg-arena-surface/40 border-white/5 opacity-55 cursor-not-allowed'
                            : isSelected
                              ? 'bg-arena-elevated border-arena-gold shadow-lg shadow-arena-gold/15'
                              : 'bg-arena-surface/85 border-white/10 hover:border-arena-gold/45'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <FranchiseLogo code={team.franchiseId} size="md" />
                            <div className="min-w-0">
                              <div className="font-display font-extrabold text-base text-white flex items-center gap-2">
                                {team.franchise.code}
                                {isSelected && <CheckCircle2 className="w-4 h-4 text-arena-gold-bright" />}
                              </div>
                              <div className="text-xs text-slate-300 truncate">{team.franchise.name}</div>
                            </div>
                          </div>

                          {disabled ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-white/5 text-slate-400">
                              <Lock className="w-3 h-3" /> Taken
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                              Available
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-3 gap-2 mt-3.5 pt-3 border-t border-white/10 text-xs">
                          <div>
                            <div className="text-[10px] uppercase text-slate-400">Starting Purse</div>
                            <div className="font-mono font-bold text-arena-gold-bright">
                              {formatINR(team.remainingPursePaise, true)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] uppercase text-slate-400">Open Slots</div>
                            <div className="font-mono font-semibold text-white">
                              {team.availableSlots} ({team.retainedCount} ret.)
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] uppercase text-slate-400">Overseas Open</div>
                            <div className="font-mono font-semibold text-sky-300">
                              {team.availableOverseasSlots}
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    disabled={!selectedFranchise || joining}
                    onClick={() => handleJoin('TEAM_REP')}
                    className="w-full sm:w-auto px-8 py-4 rounded-2xl bg-gradient-to-r from-arena-gold to-arena-gold-bright text-arena-bg font-display font-black text-base tracking-wide flex items-center justify-center gap-2 hover:brightness-110 disabled:opacity-40 transition shadow-xl shadow-arena-gold/20"
                  >
                    <Users className="w-5 h-5" />
                    {joining
                      ? 'ENTERING LOBBY...'
                      : selectedFranchise
                        ? `CLAIM ${selectedFranchise} & ENTER LOBBY`
                        : 'SELECT A FRANCHISE ABOVE'}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
