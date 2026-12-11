import { beforeEach, describe, expect, it } from 'vitest';
import { handleWorkerRequest } from '../worker/index';
import { resetRateLimitsForTests } from '../worker/auth';
import { FRANCHISE_CODES } from '../shared/constants';
import { croreToPaise, lakhToPaise } from '../shared/money';
import type { FranchiseCode, RoomStateSnapshot, SessionIdentity } from '../shared/types';
import { createTestEnv, extractCookiePair } from './helpers/test-runtime';

interface ClientSession {
  cookie: string;
  session: SessionIdentity;
}

describe('IPL Auction Arena — Full End-to-End Backend & Durable Object Integration Suite', () => {
  beforeEach(() => {
    resetRateLimitsForTests();
  });

  async function apiCall(
    env: Awaited<ReturnType<typeof createTestEnv>>['env'],
    method: string,
    path: string,
    opts: { body?: unknown; cookie?: string; csrf?: string } = {}
  ) {
    const headers: Record<string, string> = {};
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (opts.cookie) headers['Cookie'] = opts.cookie;
    if (opts.csrf) headers['X-CSRF-Token'] = opts.csrf;

    const req = new Request(`https://arena.test${path}`, {
      method,
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const res = await handleWorkerRequest(req, env);
    const text = await res.text();
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(text);
    } catch {
      // non-JSON (e.g. CSV)
    }
    return { res, json, text };
  }

  it('covers scenarios 1-11: room creation, admin isolation, 10 franchises, no 11th, no personal names, RBAC', async () => {
    const { env } = await createTestEnv();

    // 1, 2, 3, 5: Create room without personal name -> creator becomes ADMIN & occupies 0 franchise seats
    const createRes = await apiCall(env, 'POST', '/api/rooms', {
      body: { seasonId: 'ipl-2027', config: { minTeamsToStart: 2, countdownSeconds: 20 } },
    });
    expect(createRes.res.status).toBe(201);
    const roomCode = String(createRes.json.roomCode);
    const adminCookie = extractCookiePair(createRes.res);
    const adminSession = createRes.json.session as SessionIdentity;
    const initialSnapshot = createRes.json.snapshot as RoomStateSnapshot;

    expect(roomCode).toMatch(/^IPL27[A-Z0-9]{5}$/);
    expect(adminSession.role).toBe('ADMIN');
    expect(adminSession.franchiseId).toBeNull();
    expect(adminSession.displayLabel).toBe('AUCTIONEER');
    expect(initialSnapshot.teams.every((t) => !t.isOccupied)).toBe(true); // Admin does NOT occupy a team seat!
    expect(initialSnapshot.poolProgress.totalCount).toBe(282);

    // 4, 6: Join with room code and select CSK (no personal name)
    const joinCsk = await apiCall(env, 'POST', `/api/rooms/${roomCode}/join`, {
      body: { role: 'TEAM_REP', franchiseId: 'CSK' },
    });
    expect(joinCsk.res.status).toBe(200);
    const cskCookie = extractCookiePair(joinCsk.res);
    const cskSession = joinCsk.json.session as SessionIdentity;
    expect(cskSession.role).toBe('TEAM_REP');
    expect(cskSession.franchiseId).toBe('CSK');
    expect(cskSession.displayLabel).toBe('CSK');

    // 7: Prevent duplicate CSK selection
    const dupCsk = await apiCall(env, 'POST', `/api/rooms/${roomCode}/join`, {
      body: { role: 'TEAM_REP', franchiseId: 'CSK' },
    });
    expect(dupCsk.res.status).toBe(409);

    // 8: Join remaining 9 franchises so all 10 seats are filled
    const teamClients = new Map<FranchiseCode, ClientSession>();
    teamClients.set('CSK', { cookie: cskCookie, session: cskSession });

    for (const code of FRANCHISE_CODES.filter((c) => c !== 'CSK')) {
      const r = await apiCall(env, 'POST', `/api/rooms/${roomCode}/join`, {
        body: { role: 'TEAM_REP', franchiseId: code },
      });
      expect(r.res.status).toBe(200);
      teamClients.set(code, {
        cookie: extractCookiePair(r.res),
        session: r.json.session as SessionIdentity,
      });
    }
    expect(teamClients.size).toBe(10);

    // 9: Prevent an 11th team assignment
    const eleventh = await apiCall(env, 'POST', `/api/rooms/${roomCode}/join`, {
      body: { role: 'TEAM_REP', franchiseId: 'MI' },
    });
    expect(eleventh.res.status).toBe(409);
    expect(eleventh.json.code).toBe('ROOM_FULL');

    // 10: Admin-only controls rejected for TEAM_REP and SPECTATOR
    const cskStartAttempt = await apiCall(env, 'POST', `/api/rooms/${roomCode}/admin/action`, {
      cookie: cskCookie,
      csrf: cskSession.csrfToken,
      body: { action: 'START_AUCTION' },
    });
    expect(cskStartAttempt.res.status).toBe(403);

    const specJoin = await apiCall(env, 'POST', `/api/rooms/${roomCode}/join`, {
      body: { role: 'SPECTATOR' },
    });
    expect(specJoin.res.status).toBe(200);
    const specCookie = extractCookiePair(specJoin.res);
    const specSession = specJoin.json.session as SessionIdentity;

    const specAdminAttempt = await apiCall(env, 'POST', `/api/rooms/${roomCode}/admin/action`, {
      cookie: specCookie,
      csrf: specSession.csrfToken,
      body: { action: 'START_AUCTION' },
    });
    expect(specAdminAttempt.res.status).toBe(403);

    // Admin starts auction -> first player nominated automatically
    const startRes = await apiCall(env, 'POST', `/api/rooms/${roomCode}/admin/action`, {
      cookie: adminCookie,
      csrf: adminSession.csrfToken,
      body: { action: 'START_AUCTION' },
    });
    expect(startRes.res.status).toBe(200);
    const liveSnap = startRes.json.snapshot as RoomStateSnapshot;
    expect(liveSnap.status).toBe('LIVE');
    expect(liveSnap.currentPlayer).not.toBeNull();

    // 11: Team-specific paddle identity — even if client tries to send franchiseId: 'MI' in body,
    // backend strictly assigns the bid to CSK from the authenticated session cookie!
    const cskBid = await apiCall(env, 'POST', `/api/rooms/${roomCode}/bid`, {
      cookie: cskCookie,
      csrf: cskSession.csrfToken,
      body: { franchiseId: 'MI', idempotencyKey: 'csk-identity-check-1' },
    });
    expect(cskBid.res.status).toBe(200);
    const afterBidSnap = cskBid.json.snapshot as RoomStateSnapshot;
    expect(afterBidSnap.currentHighestFranchiseId).toBe('CSK');

    // Spectator cannot bid
    const specBid = await apiCall(env, 'POST', `/api/rooms/${roomCode}/bid`, {
      cookie: specCookie,
      csrf: specSession.csrfToken,
      body: { idempotencyKey: 'spec-bid-1' },
    });
    expect(specBid.res.status).toBe(403);
  });

  it('covers scenarios 12-20: simultaneous bids, concurrency ordering, idempotency, purse/overseas/squad caps, timer, SOLD/UNSOLD/UNDO', async () => {
    const { env } = await createTestEnv();

    const createRes = await apiCall(env, 'POST', '/api/rooms', {
      body: { seasonId: 'ipl-2027', config: { minTeamsToStart: 2, countdownSeconds: 20, timerExtensionSeconds: 10 } },
    });
    const roomCode = String(createRes.json.roomCode);
    const adminCookie = extractCookiePair(createRes.res);
    const adminSession = createRes.json.session as SessionIdentity;

    // Join CSK, MI, RCB (7 retained overseas -> only 1 overseas slot!), GT (22 retained -> only 3 squad slots & ₹8.75 Cr purse!)
    const join = async (franchiseId: FranchiseCode): Promise<ClientSession> => {
      const r = await apiCall(env, 'POST', `/api/rooms/${roomCode}/join`, {
        body: { role: 'TEAM_REP', franchiseId },
      });
      return { cookie: extractCookiePair(r.res), session: r.json.session as SessionIdentity };
    };

    const csk = await join('CSK');
    const mi = await join('MI');
    const rcb = await join('RCB');
    const gt = await join('GT');

    // Start auction (Player #1 Bevon Jacobs, New Zealand overseas, Base ₹2.00 Cr)
    const startRes = await apiCall(env, 'POST', `/api/rooms/${roomCode}/admin/action`, {
      cookie: adminCookie,
      csrf: adminSession.csrfToken,
      body: { action: 'START_AUCTION' },
    });
    expect(startRes.res.status).toBe(200);
    const firstPlayer = (startRes.json.snapshot as RoomStateSnapshot).currentPlayer!;
    expect(firstPlayer.player.overseasStatus).toBe(1);
    expect(firstPlayer.player.basePricePaise).toBe(croreToPaise(2));

    // 12 & 13: Two simultaneous bid requests at the exact same opening amount (₹2.00 Cr)
    const [sim1, sim2] = await Promise.all([
      apiCall(env, 'POST', `/api/rooms/${roomCode}/bid`, {
        cookie: csk.cookie,
        csrf: csk.session.csrfToken,
        body: { amountPaise: croreToPaise(2), idempotencyKey: 'sim-csk-1' },
      }),
      apiCall(env, 'POST', `/api/rooms/${roomCode}/bid`, {
        cookie: mi.cookie,
        csrf: mi.session.csrfToken,
        body: { amountPaise: croreToPaise(2), idempotencyKey: 'sim-mi-1' },
      }),
    ]);

    // Exactly ONE must succeed and the other must be rejected due to serialized ordering!
    const statuses = [sim1.res.status, sim2.res.status].sort();
    expect(statuses).toEqual([200, 400]);

    // Idempotency key deduplication: retrying the exact accepted key returns 200 without incrementing the price
    const winnerKey = sim1.res.status === 200 ? 'sim-csk-1' : 'sim-mi-1';
    const winnerClient = sim1.res.status === 200 ? csk : mi;
    const retryRes = await apiCall(env, 'POST', `/api/rooms/${roomCode}/bid`, {
      cookie: winnerClient.cookie,
      csrf: winnerClient.session.csrfToken,
      body: { amountPaise: croreToPaise(2), idempotencyKey: winnerKey },
    });
    expect(retryRes.res.status).toBe(200);
    expect((retryRes.json.snapshot as RoomStateSnapshot).currentBidPaise).toBe(croreToPaise(2));

    // 14: Insufficient purse rejection (GT has ₹8.75 Cr -> bidding ₹9.00 Cr must fail)
    const gtOverPurse = await apiCall(env, 'POST', `/api/rooms/${roomCode}/bid`, {
      cookie: gt.cookie,
      csrf: gt.session.csrfToken,
      body: { amountPaise: croreToPaise(9), idempotencyKey: 'gt-over-purse' },
    });
    expect(gtOverPurse.res.status).toBe(400);
    expect(String(gtOverPurse.json.message)).toContain('insufficient');

    // 15: Invalid increment rejection (current ₹2.00 Cr requires >= ₹2.20 Cr)
    const invalidInc = await apiCall(env, 'POST', `/api/rooms/${roomCode}/bid`, {
      cookie: rcb.cookie,
      csrf: rcb.session.csrfToken,
      body: { amountPaise: croreToPaise(2.05), idempotencyKey: 'rcb-bad-inc' },
    });
    expect(invalidInc.res.status).toBe(400);

    // 18: Pause & Resume timer synchronization
    const pauseRes = await apiCall(env, 'POST', `/api/rooms/${roomCode}/admin/action`, {
      cookie: adminCookie,
      csrf: adminSession.csrfToken,
      body: { action: 'PAUSE_AUCTION' },
    });
    expect((pauseRes.json.snapshot as RoomStateSnapshot).status).toBe('PAUSED');
    expect((pauseRes.json.snapshot as RoomStateSnapshot).pausedRemainingMs).toBeGreaterThan(0);

    const resumeRes = await apiCall(env, 'POST', `/api/rooms/${roomCode}/admin/action`, {
      cookie: adminCookie,
      csrf: adminSession.csrfToken,
      body: { action: 'RESUME_AUCTION' },
    });
    expect((resumeRes.json.snapshot as RoomStateSnapshot).status).toBe('LIVE');
    expect((resumeRes.json.snapshot as RoomStateSnapshot).countdownEndsAt).toBeGreaterThan(Date.now());

    // 16 & 19: RCB bids ₹2.20 Cr on overseas player #1 & wins SOLD -> RCB now has 8/8 overseas (0 left!)
    const rcbWinBid = await apiCall(env, 'POST', `/api/rooms/${roomCode}/bid`, {
      cookie: rcb.cookie,
      csrf: rcb.session.csrfToken,
      body: { amountPaise: croreToPaise(2.2), idempotencyKey: 'rcb-valid-ovs-1' },
    });
    expect(rcbWinBid.res.status).toBe(200);

    const soldRes = await apiCall(env, 'POST', `/api/rooms/${roomCode}/admin/action`, {
      cookie: adminCookie,
      csrf: adminSession.csrfToken,
      body: { action: 'DECLARE_SOLD' },
    });
    expect(soldRes.res.status).toBe(200);
    const afterSoldSnap = soldRes.json.snapshot as RoomStateSnapshot;
    const rcbState = afterSoldSnap.teams.find((t) => t.franchiseId === 'RCB')!;
    expect(rcbState.spentPaise).toBe(croreToPaise(2.2));
    expect(rcbState.remainingPursePaise).toBe(croreToPaise(14.15) - croreToPaise(2.2));
    expect(rcbState.totalOverseasCount).toBe(8);
    expect(rcbState.availableOverseasSlots).toBe(0);

    // Nominate player #2 (Daryl Mitchell, overseas) -> RCB MUST be blocked by overseas limit!
    await apiCall(env, 'POST', `/api/rooms/${roomCode}/admin/action`, {
      cookie: adminCookie,
      csrf: adminSession.csrfToken,
      body: { action: 'NOMINATE_NEXT' },
    });
    const rcbSecondOvs = await apiCall(env, 'POST', `/api/rooms/${roomCode}/bid`, {
      cookie: rcb.cookie,
      csrf: rcb.session.csrfToken,
      body: { idempotencyKey: 'rcb-ovs-blocked' },
    });
    expect(rcbSecondOvs.res.status).toBe(400);
    expect(String(rcbSecondOvs.json.message)).toContain('overseas');

    // 20: Declare UNSOLD -> zero purse/squad change
    const unsoldRes = await apiCall(env, 'POST', `/api/rooms/${roomCode}/admin/action`, {
      cookie: adminCookie,
      csrf: adminSession.csrfToken,
      body: { action: 'DECLARE_UNSOLD' },
    });
    expect(unsoldRes.res.status).toBe(200);
    expect((unsoldRes.json.snapshot as RoomStateSnapshot).stats.unsoldCount).toBe(1);

    // 17: Squad size constraint — GT has 22 retained (3 open slots). Buy 3 ₹30L Indian players, then 4th MUST fail!
    const indianPlayersRes = await apiCall(env, 'GET', `/api/rooms/${roomCode}/players?overseas=0&status=PENDING`);
    const indianPlayers = indianPlayersRes.json.players as Array<{ playerId: string }>;
    for (let i = 0; i < 3; i++) {
      await apiCall(env, 'POST', `/api/rooms/${roomCode}/admin/action`, {
        cookie: adminCookie,
        csrf: adminSession.csrfToken,
        body: { action: 'NOMINATE_PLAYER', playerId: indianPlayers[i].playerId },
      });
      const b = await apiCall(env, 'POST', `/api/rooms/${roomCode}/bid`, {
        cookie: gt.cookie,
        csrf: gt.session.csrfToken,
        body: { idempotencyKey: `gt-fill-${i}` },
      });
      expect(b.res.status).toBe(200);
      const s = await apiCall(env, 'POST', `/api/rooms/${roomCode}/admin/action`, {
        cookie: adminCookie,
        csrf: adminSession.csrfToken,
        body: { action: 'DECLARE_SOLD' },
      });
      expect(s.res.status).toBe(200);
    }

    // 4th Indian player -> GT is now 25/25 full -> must reject!
    await apiCall(env, 'POST', `/api/rooms/${roomCode}/admin/action`, {
      cookie: adminCookie,
      csrf: adminSession.csrfToken,
      body: { action: 'NOMINATE_PLAYER', playerId: indianPlayers[3].playerId },
    });
    const gtFullBid = await apiCall(env, 'POST', `/api/rooms/${roomCode}/bid`, {
      cookie: gt.cookie,
      csrf: gt.session.csrfToken,
      body: { idempotencyKey: 'gt-full-rejected' },
    });
    expect(gtFullBid.res.status).toBe(400);
    expect(String(gtFullBid.json.message)).toContain('maximum squad size');

    // Audit-logged correction/undo reverses RCB's SOLD purchase & restores ₹2.20 Cr + overseas slot!
    const undoRes = await apiCall(env, 'POST', `/api/rooms/${roomCode}/admin/action`, {
      cookie: adminCookie,
      csrf: adminSession.csrfToken,
      body: {
        action: 'CORRECT_RESULT',
        playerId: firstPlayer.playerId,
        reason: 'Accidental gavel test verification',
      },
    });
    expect(undoRes.res.status).toBe(200);
    const afterUndoRcb = (undoRes.json.snapshot as RoomStateSnapshot).teams.find((t) => t.franchiseId === 'RCB')!;
    expect(afterUndoRcb.spentPaise).toBe(0);
    expect(afterUndoRcb.remainingPursePaise).toBe(croreToPaise(14.15));
    expect(afterUndoRcb.availableOverseasSlots).toBe(1);
  });

  it('covers scenarios 21-29: refresh restore, cold DO restart recovery, cross-room isolation, security, final squads & exports', async () => {
    const { env, doNamespace } = await createTestEnv();

    // Create Room A & Room B
    const createA = await apiCall(env, 'POST', '/api/rooms', {
      body: { seasonId: 'ipl-2027', config: { minTeamsToStart: 1 } },
    });
    const roomA = String(createA.json.roomCode);
    const adminACookie = extractCookiePair(createA.res);
    const adminASession = createA.json.session as SessionIdentity;

    const createB = await apiCall(env, 'POST', '/api/rooms', {
      body: { seasonId: 'ipl-2026', config: { minTeamsToStart: 1 } },
    });
    const roomB = String(createB.json.roomCode);

    const joinACsk = await apiCall(env, 'POST', `/api/rooms/${roomA}/join`, {
      body: { role: 'TEAM_REP', franchiseId: 'CSK' },
    });
    const cskACookie = extractCookiePair(joinACsk.res);
    const cskASession = joinACsk.json.session as SessionIdentity;

    // 26: Cross-room isolation — Room A cookie cannot restore or act in Room B
    const crossSession = await apiCall(env, 'GET', `/api/rooms/${roomB}/session`, {
      cookie: cskACookie,
    });
    expect(crossSession.json.authenticated).toBe(false);
    expect(crossSession.json.session).toBeNull();

    const crossAdmin = await apiCall(env, 'POST', `/api/rooms/${roomB}/admin/action`, {
      cookie: adminACookie,
      csrf: adminASession.csrfToken,
      body: { action: 'START_AUCTION' },
    });
    expect(crossAdmin.res.status).toBe(401);

    // 27: Security — tampered cookie signature & missing CSRF token rejected
    const tamperedCookie = cskACookie.slice(0, -4) + 'dead';
    const tamperedRes = await apiCall(env, 'POST', `/api/rooms/${roomA}/bid`, {
      cookie: tamperedCookie,
      csrf: cskASession.csrfToken,
      body: { idempotencyKey: 'tampered-1' },
    });
    expect(tamperedRes.res.status).toBe(401);

    const noCsrfRes = await apiCall(env, 'POST', `/api/rooms/${roomA}/admin/action`, {
      cookie: adminACookie,
      body: { action: 'START_AUCTION' },
    });
    expect(noCsrfRes.res.status).toBe(403);

    // Start Room A, place a bid from CSK, then simulate COLD BACKEND DO RESTART!
    await apiCall(env, 'POST', `/api/rooms/${roomA}/admin/action`, {
      cookie: adminACookie,
      csrf: adminASession.csrfToken,
      body: { action: 'START_AUCTION' },
    });
    await apiCall(env, 'POST', `/api/rooms/${roomA}/bid`, {
      cookie: cskACookie,
      csrf: cskASession.csrfToken,
      body: { idempotencyKey: 'before-restart-bid' },
    });

    // 25: Simulate cold DO restart (evict in-memory Durable Object instance)
    doNamespace.simulateColdRestart(roomA);

    // 21, 22, 23, 24: Browser refresh & reconnection after cold DO restart restores exact identity + bid state
    const cskRefresh = await apiCall(env, 'GET', `/api/rooms/${roomA}/session`, {
      cookie: cskACookie,
    });
    expect(cskRefresh.res.status).toBe(200);
    expect(cskRefresh.json.authenticated).toBe(true);
    expect((cskRefresh.json.session as SessionIdentity).franchiseId).toBe('CSK');
    const recoveredSnap = cskRefresh.json.snapshot as RoomStateSnapshot;
    expect(recoveredSnap.status).toBe('LIVE');
    expect(recoveredSnap.currentHighestFranchiseId).toBe('CSK');
    expect(recoveredSnap.currentBidPaise).toBe(lakhToPaise(200));

    const adminRefresh = await apiCall(env, 'GET', `/api/rooms/${roomA}/session`, {
      cookie: adminACookie,
    });
    expect((adminRefresh.json.session as SessionIdentity).role).toBe('ADMIN');

    // Declare SOLD after restart & End Auction -> verify final squads + CSV + JSON exports!
    const soldAfterRestart = await apiCall(env, 'POST', `/api/rooms/${roomA}/admin/action`, {
      cookie: adminACookie,
      csrf: adminASession.csrfToken,
      body: { action: 'DECLARE_SOLD' },
    });
    expect(soldAfterRestart.res.status).toBe(200);

    // 28: End auction & check final squad purse math + Room B isolation
    const endRes = await apiCall(env, 'POST', `/api/rooms/${roomA}/admin/action`, {
      cookie: adminACookie,
      csrf: adminASession.csrfToken,
      body: { action: 'END_AUCTION' },
    });
    expect(endRes.res.status).toBe(200);
    const finalSnap = endRes.json.snapshot as RoomStateSnapshot;
    expect(finalSnap.status).toBe('COMPLETED');
    for (const t of finalSnap.teams) {
      expect(t.initialPursePaise).toBe(t.spentPaise + t.remainingPursePaise);
    }

    // Room B CSK purse must remain untouched (IPL 2026 ₹43.40 Cr)
    const roomBPreview = await apiCall(env, 'GET', `/api/rooms/${roomB}`);
    const roomBCsk = (roomBPreview.json.teams as RoomStateSnapshot['teams']).find(
      (t) => t.franchiseId === 'CSK'
    )!;
    expect(roomBCsk.spentPaise).toBe(0);
    expect(roomBCsk.remainingPursePaise).toBe(croreToPaise(43.4));

    // 29: Verify CSV and Summary JSON exports
    const csvRes = await apiCall(env, 'GET', `/api/rooms/${roomA}/export/transactions.csv`);
    expect(csvRes.res.status).toBe(200);
    expect(csvRes.res.headers.get('Content-Type')).toContain('text/csv');
    expect(csvRes.text).toContain('Transaction ID,Timestamp,Type,Player Name');
    expect(csvRes.text).toContain('SOLD');
    expect(csvRes.text).toContain('CSK');

    const summaryRes = await apiCall(env, 'GET', `/api/rooms/${roomA}/export/summary.json`);
    expect(summaryRes.res.status).toBe(200);
    expect(summaryRes.json.platform).toBe('IPL AUCTION ARENA');
    expect((summaryRes.json.teams as unknown[]).length).toBe(10);
  });
});
