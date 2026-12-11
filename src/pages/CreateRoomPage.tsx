import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Gavel, Shield, Sparkles } from 'lucide-react';
import type { AuctionConfig, SeasonInfo } from '@shared/types';
import { DEFAULT_AUCTION_CONFIG } from '@shared/constants';
import { formatINR, PAISE_PER_LAKH } from '@shared/money';
import { api } from '../lib/api';

export function CreateRoomPage() {
  const navigate = useNavigate();
  const [seasons, setSeasons] = useState<SeasonInfo[]>([]);
  const [seasonId, setSeasonId] = useState('ipl-2027');
  const [config, setConfig] = useState<AuctionConfig>({ ...DEFAULT_AUCTION_CONFIG });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getSeasons()
      .then((res) => {
        setSeasons(res.seasons);
        const def = res.seasons.find((s) => s.isDefault) || res.seasons[0];
        if (def) setSeasonId(def.seasonId);
      })
      .catch(() => {});
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.createRoom({ seasonId, config });
      navigate(`/room/${res.roomCode}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create auction room.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen stadium-bg py-8 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-6">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-400 hover:text-white transition"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Arena Home
        </Link>

        <div className="glass-panel gold-border-glow rounded-3xl p-6 sm:p-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-11 h-11 rounded-2xl bg-arena-gold/20 border border-arena-gold/40 flex items-center justify-center text-arena-gold-bright">
              <Gavel className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-black text-white">
                Create Auction Room
              </h1>
              <p className="text-xs text-slate-400">
                You will automatically enter as the <strong className="text-arena-gold-bright">AUCTIONEER</strong> (without occupying any of the 10 franchise seats).
              </p>
            </div>
          </div>

          <form onSubmit={handleCreate} className="mt-7 space-y-6">
            {/* Season Selection */}
            <div className="space-y-2.5">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Select Official IPL Season
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(seasons.length > 0
                  ? seasons
                  : [
                      {
                        seasonId: 'ipl-2027',
                        name: 'TATA IPL 2027',
                        isDefault: true,
                        playerCount: 282,
                        retainedCount: 184,
                        salaryCapPaise: 130_000_000_000,
                      } as SeasonInfo,
                      {
                        seasonId: 'ipl-2026',
                        name: 'TATA IPL 2026',
                        isDefault: false,
                        playerCount: 369,
                        retainedCount: 173,
                        salaryCapPaise: 125_000_000_000,
                      } as SeasonInfo,
                    ]
                ).map((s) => (
                  <button
                    type="button"
                    key={s.seasonId}
                    onClick={() => setSeasonId(s.seasonId)}
                    className={`text-left rounded-2xl p-4 border-2 transition ${
                      seasonId === s.seasonId
                        ? 'bg-arena-elevated border-arena-gold shadow-lg shadow-arena-gold/10'
                        : 'bg-arena-surface/70 border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-display font-extrabold text-base text-white">{s.name}</span>
                      {s.isDefault && (
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-arena-gold text-arena-bg">
                          Default
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400 mt-1.5">
                      {s.playerCount} shortlisted players · {s.retainedCount} retained · Cap{' '}
                      {formatINR(s.salaryCapPaise, true)}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Rules Configuration */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-white/10">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Auction Format</label>
                <select
                  value={config.format}
                  onChange={(e) =>
                    setConfig({ ...config, format: e.target.value as AuctionConfig['format'] })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-arena-bg border border-white/15 text-sm text-white focus:outline-none focus:border-arena-gold"
                >
                  <option value="SET_WISE">Set-Wise Official Sequence</option>
                  <option value="STANDARD_SEQUENTIAL">Standard Sequential</option>
                  <option value="ADMIN_NOMINATION">Admin-Controlled Nomination</option>
                  <option value="TEAM_NOMINATION">Team Nomination Mode</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Bid Increment Rule</label>
                <select
                  value={config.incrementMode}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      incrementMode: e.target.value as AuctionConfig['incrementMode'],
                    })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-arena-bg border border-white/15 text-sm text-white focus:outline-none focus:border-arena-gold"
                >
                  <option value="IPL_TIERED">Official IPL Tiered (+5L / +10L / +20L / +25L)</option>
                  <option value="FIXED">Fixed Minimum Increment</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Countdown Duration (seconds)
                </label>
                <input
                  type="number"
                  min={5}
                  max={120}
                  value={config.countdownSeconds}
                  onChange={(e) =>
                    setConfig({ ...config, countdownSeconds: Number(e.target.value) })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-arena-bg border border-white/15 text-sm text-white font-mono focus:outline-none focus:border-arena-gold"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Timer Extension on Bid (seconds)
                </label>
                <input
                  type="number"
                  min={3}
                  max={60}
                  value={config.timerExtensionSeconds}
                  onChange={(e) =>
                    setConfig({ ...config, timerExtensionSeconds: Number(e.target.value) })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-arena-bg border border-white/15 text-sm text-white font-mono focus:outline-none focus:border-arena-gold"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Minimum Increment Floor
                </label>
                <select
                  value={config.minIncrementPaise}
                  onChange={(e) =>
                    setConfig({ ...config, minIncrementPaise: Number(e.target.value) })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-arena-bg border border-white/15 text-sm text-white focus:outline-none focus:border-arena-gold"
                >
                  <option value={5 * PAISE_PER_LAKH}>₹5 Lakh</option>
                  <option value={10 * PAISE_PER_LAKH}>₹10 Lakh</option>
                  <option value={20 * PAISE_PER_LAKH}>₹20 Lakh</option>
                  <option value={25 * PAISE_PER_LAKH}>₹25 Lakh</option>
                  <option value={50 * PAISE_PER_LAKH}>₹50 Lakh</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Minimum Franchises to Start
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={config.minTeamsToStart}
                  onChange={(e) =>
                    setConfig({ ...config, minTeamsToStart: Number(e.target.value) })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-arena-bg border border-white/15 text-sm text-white font-mono focus:outline-none focus:border-arena-gold"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-white/10">
              <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.allowSpectators}
                  onChange={(e) => setConfig({ ...config, allowSpectators: e.target.checked })}
                  className="w-4 h-4 rounded accent-arena-gold"
                />
                Allow Spectators to watch the auction
              </label>

              <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                <Shield className="w-3.5 h-3.5 text-emerald-400" />
                Zero personal identity required
              </span>
            </div>

            {error && (
              <div className="rounded-xl bg-rose-500/15 border border-rose-500/35 px-4 py-3 text-sm text-rose-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-4 rounded-2xl bg-gradient-to-r from-arena-gold to-arena-gold-bright text-arena-bg font-display font-black text-base tracking-wide flex items-center justify-center gap-2 hover:brightness-110 disabled:opacity-50 transition shadow-xl shadow-arena-gold/20"
            >
              <Sparkles className="w-5 h-5" />
              {submitting ? 'CREATING AUCTION ROOM...' : 'GENERATE ROOM & ENTER LOBBY'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
