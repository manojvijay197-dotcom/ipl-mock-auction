import type { Env } from '../env';
import type { FranchiseCode } from '../../shared/types';
import { isValidFranchiseCode } from '../../shared/constants';
import { formatINR } from '../../shared/money';
import { checkRateLimit, generateId, resolveRoomSession, verifyCsrf } from '../auth';
import { buildRoomSnapshotFromDb, getRoomByCode, getRoomSquads } from '../db';
import { errorResponse, jsonResponse, parseJsonBody } from '../http';

export async function handleGetRoomState(request: Request, roomCode: string, env: Env): Promise<Response> {
  const code = roomCode.toUpperCase();
  const id = env.AUCTION_ROOM.idFromName(code);
  const stub = env.AUCTION_ROOM.get(id);
  const doRes = await stub.fetch(`https://do.internal/internal/state?roomCode=${encodeURIComponent(code)}`);
  if (doRes.status === 404) {
    return errorResponse('Auction room not found.', 404, 'ROOM_NOT_FOUND');
  }
  const data = await doRes.json();
  return jsonResponse(data);
}

export async function handlePlaceBidHttp(request: Request, roomCode: string, env: Env): Promise<Response> {
  const code = roomCode.toUpperCase();
  const session = await resolveRoomSession(request, code, env);
  if (!session) {
    return errorResponse('Authentication required to place a bid.', 401, 'UNAUTHORIZED');
  }
  if (!verifyCsrf(request, session)) {
    return errorResponse('Invalid CSRF token.', 403, 'CSRF_INVALID');
  }
  if (session.role !== 'TEAM_REP' || !session.franchiseId) {
    return errorResponse('Only franchise representatives can place bids.', 403, 'FORBIDDEN');
  }

  if (!checkRateLimit(`bid:${session.participantId}`, 15, 5_000)) {
    return errorResponse('Bidding too fast. Please wait a moment.', 429, 'RATE_LIMITED');
  }

  const body = await parseJsonBody<{ amountPaise?: number; idempotencyKey?: string }>(request);
  if (!body) return errorResponse('Invalid JSON payload.', 400);

  // Never trust client franchiseId — strictly derive from server-side session!
  const id = env.AUCTION_ROOM.idFromName(code);
  const stub = env.AUCTION_ROOM.get(id);
  const res = await stub.fetch(`https://do.internal/internal/bid?roomCode=${encodeURIComponent(code)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      participantId: session.participantId,
      role: session.role,
      franchiseId: session.franchiseId,
      amountPaise: body.amountPaise,
      idempotencyKey: body.idempotencyKey || generateId('idem'),
    }),
  });

  const payload = await res.json();
  return jsonResponse(payload, res.status);
}

export async function handleAdminActionHttp(request: Request, roomCode: string, env: Env): Promise<Response> {
  const code = roomCode.toUpperCase();
  const session = await resolveRoomSession(request, code, env);
  if (!session) {
    return errorResponse('Authentication required.', 401, 'UNAUTHORIZED');
  }
  if (session.role !== 'ADMIN') {
    return errorResponse('Forbidden: only the AUCTIONEER can execute admin controls.', 403, 'FORBIDDEN');
  }
  if (!verifyCsrf(request, session)) {
    return errorResponse('Invalid CSRF token.', 403, 'CSRF_INVALID');
  }

  const body = await parseJsonBody<{
    action?: string;
    playerId?: string;
    franchiseId?: FranchiseCode;
    reason?: string;
  }>(request);
  if (!body || !body.action) {
    return errorResponse('Missing admin action.', 400);
  }

  const id = env.AUCTION_ROOM.idFromName(code);
  const stub = env.AUCTION_ROOM.get(id);
  const res = await stub.fetch(`https://do.internal/internal/admin-action?roomCode=${encodeURIComponent(code)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      role: session.role,
      action: body.action,
      playerId: body.playerId,
      franchiseId: body.franchiseId,
      reason: body.reason,
    }),
  });

  const payload = await res.json();
  return jsonResponse(payload, res.status);
}

export async function handleGetRoomSquads(request: Request, roomCode: string, env: Env): Promise<Response> {
  const code = roomCode.toUpperCase();
  const room = await getRoomByCode(env.DB, code);
  if (!room) return errorResponse('Room not found.', 404, 'ROOM_NOT_FOUND');

  const url = new URL(request.url);
  const teamParam = url.searchParams.get('franchiseId')?.toUpperCase();
  let filterTeam: FranchiseCode | undefined;
  if (teamParam) {
    if (!isValidFranchiseCode(teamParam)) return errorResponse('Invalid franchiseId.', 400);
    filterTeam = teamParam;
  }

  const [snapshot, members] = await Promise.all([
    buildRoomSnapshotFromDb(env.DB, code),
    getRoomSquads(env.DB, room.room_id, filterTeam),
  ]);

  const byFranchise: Record<string, typeof members> = {};
  for (const m of members) {
    if (!byFranchise[m.franchiseId]) byFranchise[m.franchiseId] = [];
    byFranchise[m.franchiseId].push(m);
  }

  return jsonResponse({
    roomCode: code,
    teams: snapshot?.teams || [],
    squads: byFranchise,
    totalMembers: members.length,
  });
}

export async function handleGetRoomTransactions(roomCode: string, env: Env): Promise<Response> {
  const code = roomCode.toUpperCase();
  const room = await getRoomByCode(env.DB, code);
  if (!room) return errorResponse('Room not found.', 404, 'ROOM_NOT_FOUND');

  const { results } = await env.DB.prepare(
    `SELECT t.transaction_id, t.auction_player_id, t.player_id, t.transaction_type,
            t.franchise_id, t.amount_paise, t.actor_role, t.reason, t.created_at,
            p.full_name, p.role, p.country, p.overseas_status, p.official_auction_set, p.base_price_paise
     FROM auction_transactions t
     JOIN players p ON p.player_id = t.player_id
     WHERE t.room_id = ?
     ORDER BY t.created_at DESC`
  )
    .bind(room.room_id)
    .all<Record<string, unknown>>();

  return jsonResponse({
    roomCode: code,
    transactions: (results || []).map((t) => ({
      transactionId: String(t.transaction_id),
      auctionPlayerId: String(t.auction_player_id),
      playerId: String(t.player_id),
      playerName: String(t.full_name),
      role: String(t.role),
      country: String(t.country),
      overseasStatus: Number(t.overseas_status) === 1 ? 1 : 0,
      officialAuctionSet: String(t.official_auction_set),
      basePricePaise: Number(t.base_price_paise),
      transactionType: String(t.transaction_type),
      franchiseId: t.franchise_id ? String(t.franchise_id) : null,
      amountPaise: t.amount_paise !== null && t.amount_paise !== undefined ? Number(t.amount_paise) : null,
      actorRole: String(t.actor_role),
      reason: t.reason ? String(t.reason) : null,
      createdAt: String(t.created_at),
    })),
  });
}

function escapeCsv(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function handleExportTransactionsCsv(roomCode: string, env: Env): Promise<Response> {
  const code = roomCode.toUpperCase();
  const room = await getRoomByCode(env.DB, code);
  if (!room) return errorResponse('Room not found.', 404, 'ROOM_NOT_FOUND');

  const { results } = await env.DB.prepare(
    `SELECT t.transaction_id, t.transaction_type, t.franchise_id, t.amount_paise, t.actor_role, t.reason, t.created_at,
            p.full_name, p.country, p.role, p.official_auction_set, p.base_price_paise
     FROM auction_transactions t
     JOIN players p ON p.player_id = t.player_id
     WHERE t.room_id = ?
     ORDER BY t.created_at ASC`
  )
    .bind(room.room_id)
    .all<Record<string, unknown>>();

  const headers = [
    'Transaction ID',
    'Timestamp',
    'Type',
    'Player Name',
    'Country',
    'Role',
    'Set',
    'Base Price',
    'Franchise',
    'Final Amount',
    'Amount (Paise)',
    'Actor',
    'Audit Reason',
  ];

  const lines = [headers.join(',')];
  for (const r of results || []) {
    lines.push(
      [
        r.transaction_id,
        r.created_at,
        r.transaction_type,
        r.full_name,
        r.country,
        r.role,
        r.official_auction_set,
        formatINR(Number(r.base_price_paise)),
        r.franchise_id || '',
        r.amount_paise ? formatINR(Number(r.amount_paise)) : '',
        r.amount_paise || '',
        r.actor_role === 'ADMIN' ? 'AUCTIONEER' : 'SYSTEM',
        r.reason || '',
      ]
        .map(escapeCsv)
        .join(',')
    );
  }

  return new Response(lines.join('\n'), {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="ipl-auction-${code}-transactions.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}

export async function handleExportSummaryJson(roomCode: string, env: Env): Promise<Response> {
  const code = roomCode.toUpperCase();
  const room = await getRoomByCode(env.DB, code);
  if (!room) return errorResponse('Room not found.', 404, 'ROOM_NOT_FOUND');

  const [snapshot, members, unsoldRes] = await Promise.all([
    buildRoomSnapshotFromDb(env.DB, code),
    getRoomSquads(env.DB, room.room_id),
    env.DB.prepare(
      `SELECT p.player_id, p.full_name, p.country, p.role, p.official_auction_set, p.base_price_paise
       FROM auction_players ap JOIN players p ON p.player_id = ap.player_id
       WHERE ap.room_id = ? AND ap.status = 'UNSOLD'
       ORDER BY ap.sequence_order ASC`
    )
      .bind(room.room_id)
      .all<Record<string, unknown>>(),
  ]);

  const summary = {
    exportedAt: new Date().toISOString(),
    platform: 'IPL AUCTION ARENA',
    roomCode: code,
    season: snapshot?.season,
    status: snapshot?.status,
    stats: snapshot?.stats,
    teams: snapshot?.teams.map((t) => ({
      franchiseId: t.franchiseId,
      franchiseName: t.franchise.name,
      initialPurse: formatINR(t.initialPursePaise),
      spent: formatINR(t.spentPaise),
      remainingPurse: formatINR(t.remainingPursePaise),
      totalSquadCount: t.totalSquadCount,
      totalOverseasCount: t.totalOverseasCount,
      squad: members
        .filter((m) => m.franchiseId === t.franchiseId)
        .map((m) => ({
          playerName: m.playerName,
          role: m.role,
          country: m.country,
          overseas: m.overseasStatus === 1,
          acquisitionType: m.acquisitionType,
          price: m.purchasePricePaise ? formatINR(m.purchasePricePaise) : 'Retained',
        })),
    })),
    unsoldPlayers: unsoldRes.results || [],
  };

  return new Response(JSON.stringify(summary, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="ipl-auction-${code}-summary.json"`,
      'Cache-Control': 'no-store',
    },
  });
}

export async function handleWebSocketRoute(request: Request, roomCode: string, env: Env): Promise<Response> {
  const code = roomCode.toUpperCase();
  const session = await resolveRoomSession(request, code, env);
  if (!session) {
    return errorResponse('Unauthorized WebSocket handshake.', 401, 'UNAUTHORIZED');
  }

  const id = env.AUCTION_ROOM.idFromName(code);
  const stub = env.AUCTION_ROOM.get(id);

  const forwardHeaders = new Headers(request.headers);
  forwardHeaders.set('X-Room-Code', code);
  forwardHeaders.set('X-Participant-Id', session.participantId);
  forwardHeaders.set('X-Participant-Role', session.role);
  if (session.franchiseId) {
    forwardHeaders.set('X-Participant-Franchise', session.franchiseId);
  } else {
    forwardHeaders.delete('X-Participant-Franchise');
  }

  return stub.fetch(
    new Request(`https://do.internal/ws?roomCode=${encodeURIComponent(code)}`, {
      method: request.method,
      headers: forwardHeaders,
    })
  );
}
