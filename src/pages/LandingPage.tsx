import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Gavel, Users, ShieldCheck, Globe, Zap, Trophy, ArrowRight } from 'lucide-react';
import type { SeasonInfo } from '@shared/types';
import { FRANCHISE_CODES, FRANCHISE_MAP } from '@shared/constants';
import { formatINR } from '@shared/money';
import { api } from '../lib/api';
import { FranchiseLogo } from '../components/FranchiseLogo';

export function LandingPage() {
  const [seasons, setSeasons] = useState<SeasonInfo[]>([]);

  useEffect(() => {
    api
      .getSeasons()
      .then((res) => setSeasons(res.seasons))
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen stadium-bg flex flex-col">
      {/* Top Navbar */}
      <header className="border-b border-white/10 bg-arena-bg/70 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-arena-gold to-arena-gold-bright flex items-center justify-center text-arena-bg shadow-lg shadow-arena-gold/25">
              <Gavel className="w-5 h-5" />
            </div>
            <span className="font-display font-black text-lg tracking-wider text-white">
              IPL AUCTION <span className="text-arena-gold-bright">ARENA</span>
            </span>
          </Link>

          <div className="flex items-center gap-2.5">
            <Link
              to="/join"
              className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-slate-200 hover:bg-white/10 transition"
            >
              Join Room
            </Link>
            <Link
              to="/create"
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-arena-gold to-arena-gold-bright text-arena-bg text-xs sm:text-sm font-extrabold hover:brightness-110 transition"
            >
              Create Room
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1">
        <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-14 pb-16 sm:pt-20 sm:pb-24 text-center">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-arena-gold/15 border border-arena-gold/40 text-arena-gold-bright text-xs font-extrabold uppercase tracking-widest mb-6">
            <Zap className="w-3.5 h-3.5" /> Real-Time Multiplayer · Official TATA IPL 2027 & 2026 Pools
          </div>

          <h1 className="font-display text-4xl sm:text-6xl lg:text-7xl font-black text-white tracking-tight max-w-4xl mx-auto leading-[1.06]">
            Command Your Franchise.{' '}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-arena-gold via-arena-gold-bright to-amber-200">
              Raise The Paddle Live.
            </span>
          </h1>

          <p className="mt-6 text-base sm:text-lg text-slate-300 max-w-2xl mx-auto leading-relaxed">
            Host private, real-time multiplayer IPL mock auctions with friends anywhere in the world.
            Zero personal sign-ups — pick one of the ten IPL franchises, manage official purses and
            overseas limits, and battle under an authoritative live auction clock.
          </p>

          {/* Primary Actions */}
          <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link
              to="/create"
              className="w-full sm:w-auto px-8 py-4 rounded-2xl bg-gradient-to-r from-arena-gold to-arena-gold-bright text-arena-bg font-display font-black text-base tracking-wide flex items-center justify-center gap-2.5 hover:brightness-110 transition shadow-2xl shadow-arena-gold/25"
            >
              <Gavel className="w-5 h-5" />
              CREATE AUCTION ROOM
              <ArrowRight className="w-4 h-4" />
            </Link>

            <Link
              to="/join"
              className="w-full sm:w-auto px-8 py-4 rounded-2xl glass-panel hover:border-arena-gold/60 text-white font-display font-extrabold text-base tracking-wide flex items-center justify-center gap-2.5 transition"
            >
              <Users className="w-5 h-5 text-arena-gold" />
              JOIN AUCTION ROOM
            </Link>
          </div>

          {/* 10 Franchises Crest Strip */}
          <div className="mt-14 pt-8 border-t border-white/10">
            <div className="text-[11px] font-bold uppercase tracking-[0.22em] text-slate-400 mb-5">
              All Ten Official IPL Franchises Supported
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4">
              {FRANCHISE_CODES.map((code) => (
                <div
                  key={code}
                  className="flex items-center gap-2 px-3 py-2 rounded-2xl bg-arena-surface/80 border border-white/10"
                >
                  <FranchiseLogo code={code} size="xs" />
                  <span className="font-display font-bold text-xs text-slate-200">
                    {FRANCHISE_MAP[code].code}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-16">
          <div className="text-center mb-10">
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
              How IPL Auction Arena Works
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              Built on Cloudflare Durable Objects & D1 for deterministic, real-time multiplayer reliability
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                step: '01',
                icon: Gavel,
                title: 'Create Room as AUCTIONEER',
                desc: 'Pick IPL 2027 or 2026, customize countdown and increment rules, and generate a secure invite link.',
              },
              {
                step: '02',
                icon: Users,
                title: 'Claim Your IPL Franchise',
                desc: 'Up to 10 participants join via room code and pick a franchise. No personal names or registration.',
              },
              {
                step: '03',
                icon: Zap,
                title: 'Raise Paddles in Real Time',
                desc: 'Every bid is serialized atomically on the server with live purse, squad, and overseas validation.',
              },
              {
                step: '04',
                icon: Trophy,
                title: 'Final Squad Reveal & Exports',
                desc: 'Conclude the auction to reveal all ten squads with analytics plus PDF, CSV, and JSON downloads.',
              },
            ].map((item) => (
              <div key={item.step} className="glass-panel rounded-3xl p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="w-11 h-11 rounded-2xl bg-arena-gold/15 border border-arena-gold/30 flex items-center justify-center text-arena-gold-bright">
                    <item.icon className="w-5 h-5" />
                  </div>
                  <span className="font-mono text-xs font-bold text-slate-500">{item.step}</span>
                </div>
                <h3 className="font-display text-lg font-bold text-white">{item.title}</h3>
                <p className="text-xs text-slate-300 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Supported Seasons */}
        {seasons.length > 0 && (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-20">
            <div className="glass-panel rounded-3xl p-6 sm:p-8">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-6">
                <div>
                  <h2 className="font-display text-2xl font-extrabold text-white flex items-center gap-2">
                    <Globe className="w-5 h-5 text-arena-gold" />
                    Verified Official Seasons
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Strictly separated official shortlisted player pools, retentions, and franchise purses
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400 font-semibold">
                  <ShieldCheck className="w-4 h-4" /> Sourced from iplt20.com & Cricsheet
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {seasons.map((s) => (
                  <div
                    key={s.seasonId}
                    className={`rounded-2xl p-5 border ${
                      s.isDefault
                        ? 'bg-arena-elevated/80 border-arena-gold/45'
                        : 'bg-arena-surface/80 border-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-display text-xl font-black text-white">{s.name}</span>
                      {s.isDefault && (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-arena-gold text-arena-bg">
                          Default Season
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 mb-4">
                      {s.auctionVenue} · {s.auctionDate}
                    </p>
                    <div className="grid grid-cols-3 gap-2 text-center text-xs">
                      <div className="rounded-xl bg-arena-bg/70 p-2.5">
                        <div className="text-[10px] text-slate-400">Shortlisted Pool</div>
                        <div className="font-mono font-bold text-arena-gold-bright text-sm mt-0.5">
                          {s.playerCount ?? '—'}
                        </div>
                      </div>
                      <div className="rounded-xl bg-arena-bg/70 p-2.5">
                        <div className="text-[10px] text-slate-400">Retained</div>
                        <div className="font-mono font-bold text-white text-sm mt-0.5">
                          {s.retainedCount ?? '—'}
                        </div>
                      </div>
                      <div className="rounded-xl bg-arena-bg/70 p-2.5">
                        <div className="text-[10px] text-slate-400">Salary Cap</div>
                        <div className="font-mono font-bold text-emerald-400 text-sm mt-0.5">
                          {formatINR(s.salaryCapPaise, true)}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-white/10 py-6 text-center text-xs text-slate-500">
        IPL AUCTION ARENA · Real-Time Multiplayer Cricket Auction Engine · Franchise-Identity Architecture
      </footer>
    </div>
  );
}
