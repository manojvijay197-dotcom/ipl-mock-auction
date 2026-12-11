import type { Env } from '../env';
import type { AuctionConfig, FranchiseCode, ParticipantRole } from '../../shared/types';
import { FRANCHISE_CODES, isValidFranchiseCode } from '../../shared/constants';
import { sanitizeAuctionConfig } from '../../shared/validation';
import {
  buildClearSessionCookieHeader,
  buildSetSessionCookieHeader,
  checkRateLimit,
  createSignedCookieValue,
  generateId,
  generateRoomCode,
  getDisplayLabel,
  randomHex,
  resolveRoomSession,
  sha256Hex,
  verifyCsrf,
} from '../auth';
import {
  buildRoomSnapshotFromDb,
  getRoomByCode,
  getSeasonById,
  nextRoomEventSeq,
  recordRoomEvent,
} from '../db';
import { errorResponse, getClientIp, jsonResponse, parseJsonBody } from '../http';

async function notifyDoRefresh(env: Env, roomCode: string): Promise<void> {
  const id = env.AUCTION_ROOM.idFromName(roomCode.toUpperCase());
  const stub = env.AUCTION_ROOM.get(id);
  await stub.fetch(`https://do.internal/internal/broadcast-refresh?roomCode=${encodeURIComponent(roomCode)}`, {
    method: 'POST',
  });
}

export async function handleCreateRoom(request: Request, env: Env): Promise<Response> {
  const ip = getClientIp(request);
  if (!checkRateLimit(`create_room:${ip}`, 20, 60_000)) {
    return errorResponse('Too many room creation requests. Please wait a moment.', 429, 'RATE_LIMITED');
  }

  const body = await parseJsonBody<{ seasonId?: string; config?: Partial<AuctionConfig> }>(request);
  if (!body) return errorResponse('Invalid JSON body', 400);

  const seasonId = (body.seasonId || 'ipl-2027').trim();
  const season = await getSeasonById(env.DB, seasonId);
  if (!season) {
    return errorResponse(`Unsupported season: ${seasonId}`, 400, 'INVALID_SEASON');
  }

  const config = sanitizeAuctionConfig({
    maxSquadSize: season.maxSquadSize,
    minSquadSize: season.minSquadSize,
    maxOverseas: season.maxOverseas,
    ...(body.config || {}),
  });

  // Generate collision-free cryptographic room code
  let roomCode = generateRoomCode(season.year);
  for (let attempt = 0; attempt < 5; attempt++) {
    const exists = await getRoomByCode(env.DB, roomCode);
    if (!exists) break;
    roomCode = generateRoomCode(season.year);
  }

  const roomId = generateId('room');
  const auctionId = generateId('auc');
  const participantId = generateId('part');
  const rawToken = randomHex(32);
  const tokenHash = await sha256Hex(rawToken);
  const csrfToken = randomHex(24);
  const nowIso = new Date().toISOString();

  // Fetch season caps, retained players, and shortlisted auction pool
  const [capsRes, retainedRes, playersRes] = await Promise.all([
    env.DB.prepare('SELECT * FROM season_franchise_caps WHERE season_id = ?')
      .bind(seasonId)
      .all<Record<string, unknown>>(),
    env.DB.prepare('SELECT * FROM retained_players WHERE season_id = ? ORDER BY franchise_id, retention_order')
      .bind(seasonId)
      .all<Record<string, unknown>>(),
    env.DB.prepare('SELECT player_id, auction_sequence FROM players WHERE season_id = ? ORDER BY auction_sequence ASC')
      .bind(seasonId)
      .all<{ player_id: string; auction_sequence: number }>(),
  ]);

  const capsByFranchise = new Map<string, Record<string, unknown>>();
  for (const row of capsRes.results || []) {
    capsByFranchise.set(String(row.franchise_id), row);
  }

  // Insert room, auction, admin participant (NO franchise slot!), room_teams, initial event
  const initStmts: D1PreparedStatement[] = [
    env.DB.prepare(
      `INSERT INTO auction_rooms (room_id, room_code, season_id, status, config_json, created_at, updated_at)
       VALUES (?, ?, ?, 'LOBBY', ?, ?, ?)`
    ).bind(roomId, roomCode, seasonId, JSON.stringify(config), nowIso, nowIso),
    env.DB.prepare(
      `INSERT INTO auctions (auction_id, room_id, status, state_version, last_event_seq, updated_at)
       VALUES (?, ?, 'LOBBY', 1, 1, ?)`
    ).bind(auctionId, roomId, nowIso),
    env.DB.prepare(
      `INSERT INTO room_participants (participant_id, room_id, role, franchise_id, session_token_hash, csrf_token, status, is_connected, last_seen_at, created_at)
       VALUES (?, ?, 'ADMIN', NULL, ?, ?, 'ACTIVE', 1, ?, ?)`
    ).bind(participantId, roomId, tokenHash, csrfToken, nowIso, nowIso),
    env.DB.prepare(
      `INSERT INTO room_events (event_id, room_id, event_seq, event_type, actor_label, payload_json, created_at)
       VALUES (?, ?, 1, 'ROOM_CREATED', 'AUCTIONEER', ?, ?)`
    ).bind(
      generateId('evt'),
      roomId,
      JSON.stringify({
        message: `AUCTIONEER created ${season.name} auction room ${roomCode}.`,
        seasonId,
        roomCode,
      }),
      nowIso
    ),
  ];

  for (const code of FRANCHISE_CODES) {
    const cap = capsByFranchise.get(code);
    const initialPurse = cap ? Number(cap.remaining_purse_paise) : season.salaryCapPaise;
    const retainedCnt = cap ? Number(cap.retained_count) : 0;
    const retainedOvs = cap ? Number(cap.retained_overseas_count) : 0;
    initStmts.push(
      env.DB.prepare(
        `INSERT INTO room_teams
         (room_id, franchise_id, initial_purse_paise, spent_paise, remaining_purse_paise,
          retained_count, retained_overseas_count, purchased_count, purchased_overseas_count,
          max_squad_size, max_overseas, is_bidding_restricted, updated_at)
         VALUES (?, ?, ?, 0, ?, ?, ?, 0, 0, ?, ?, 0, ?)`
      ).bind(
        roomId,
        code,
        initialPurse,
        initialPurse,
        retainedCnt,
        retainedOvs,
        config.maxSquadSize,
        config.maxOverseas,
        nowIso
      )
    );
  }

  await env.DB.batch(initStmts);

  // Batch insert retained players into room-isolated team_squads (chunked for D1 limits)
  const retainedRows = retainedRes.results || [];
  const CHUNK = 80;
  for (let i = 0; i < retainedRows.length; i += CHUNK) {
    const slice = retainedRows.slice(i, i + CHUNK);
    await env.DB.batch(
      slice.map((r) =>
        env.DB.prepare(
          `INSERT INTO team_squads
           (squad_entry_id, room_id, franchise_id, player_id, retained_id, player_name, role, country, overseas_status, acquisition_type, is_traded, purchase_price_paise, acquired_at)
           VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, 'RETAINED', ?, NULL, ?)`
        ).bind(
          generateId('sqd'),
          roomId,
          String(r.franchise_id),
          String(r.retained_id),
          String(r.full_name),
          String(r.role),
          Number(r.overseas_status) === 1 ? 'Overseas' : 'India',
          Number(r.overseas_status),
          Number(r.is_traded || 0),
          nowIso
        )
      )
    );
  }

  // Batch insert official season shortlisted players into room-isolated auction_players
  const poolRows = playersRes.results || [];
  for (let i = 0; i < poolRows.length; i += CHUNK) {
    const slice = poolRows.slice(i, i + CHUNK);
    await env.DB.batch(
      slice.map((p) =>
        env.DB.prepare(
          `INSERT INTO auction_players (auction_player_id, room_id, player_id, sequence_order, status, updated_at)
           VALUES (?, ?, ?, ?, 'PENDING', ?)`
        ).bind(generateId('ap'), roomId, p.player_id, p.auction_sequence, nowIso)
      )
    );
  }

  // Initialize Durable Object for the new room
  const id = env.AUCTION_ROOM.idFromName(roomCode);
  const stub = env.AUCTION_ROOM.get(id);
  const doRes = await stub.fetch(`https://do.internal/internal/state?roomCode=${encodeURIComponent(roomCode)}`);
  const doJson = doRes.ok ? ((await doRes.json()) as { snapshot?: unknown }) : {};
  const snapshot = doJson.snapshot || (await buildRoomSnapshotFromDb(env.DB, roomCode));

  const signed = await createSignedCookieValue(roomCode, rawToken, env);
  const setCookie = buildSetSessionCookieHeader(roomCode, signed, request.url, env);

  return jsonResponse(
    {
      roomId,
      roomCode,
      invitePath: `/join/${roomCode}`,
      session: {
        participantId,
        roomId,
        roomCode,
        role: 'ADMIN' as ParticipantRole,
        franchiseId: null,
        displayLabel: 'AUCTIONEER',
        csrfToken,
      },
      snapshot,
    },
    201,
    { 'Set-Cookie': setCookie }
  );
}

export async function handleGetRoomPreview(roomCode: string, env: Env): Promise<Response> {
  const code = roomCode.toUpperCase();
  const snapshot = await buildRoomSnapshotFromDb(env.DB, code);
  if (!snapshot) {
    return errorResponse('Auction room not found. Check the room code and try again.', 404, 'ROOM_NOT_FOUND');
  }
  return jsonResponse({
    roomCode: snapshot.roomCode,
    status: snapshot.status,
    season: snapshot.season,
    allowSpectators: snapshot.config.allowSpectators,
    joinedCount: snapshot.teams.filter((t) => t.isOccupied).length,
    totalFranchises: 10,
    teams: snapshot.teams,
  });
}

export async function handleJoinRoom(request: Request, roomCode: string, env: Env): Promise<Response> {
  const ip = getClientIp(request);
  if (!checkRateLimit(`join_room:${ip}`, 40, 60_000)) {
    return errorResponse('Too many join attempts. Please slow down.', 429, 'RATE_LIMITED');
  }

  const code = roomCode.toUpperCase();
  const room = await getRoomByCode(env.DB, code);
  if (!room) {
    return errorResponse('Auction room not found.', 404, 'ROOM_NOT_FOUND');
  }
  if (room.status === 'CLOSED') {
    return errorResponse('This auction room has been closed by the AUCTIONEER.', 410, 'ROOM_CLOSED');
  }

  const body = await parseJsonBody<{ role?: 'TEAM_REP' | 'SPECTATOR'; franchiseId?: string }>(request);
  if (!body) return errorResponse('Invalid JSON payload.', 400);

  // Check if caller ALREADY has an active session in this exact room
  const existingSession = await resolveRoomSession(request, code, env);
  if (existingSession) {
    const snapshot = await buildRoomSnapshotFromDb(env.DB, code);
    return jsonResponse({ session: existingSession, snapshot, restored: true });
  }

  const config = JSON.parse(room.config_json) as AuctionConfig;
  const requestedRole = body.role === 'SPECTATOR' ? 'SPECTATOR' : 'TEAM_REP';

  if (requestedRole === 'SPECTATOR') {
    if (!config.allowSpectators) {
      return errorResponse('Spectator access is disabled for this room.', 403, 'SPECTATORS_DISABLED');
    }
    const participantId = generateId('part');
    const rawToken = randomHex(32);
    const tokenHash = await sha256Hex(rawToken);
    const csrfToken = randomHex(24);
    const nowIso = new Date().toISOString();

    await env.DB.prepare(
      `INSERT INTO room_participants (participant_id, room_id, role, franchise_id, session_token_hash, csrf_token, status, is_connected, last_seen_at, created_at)
       VALUES (?, ?, 'SPECTATOR', NULL, ?, ?, 'ACTIVE', 1, ?, ?)`
    )
      .bind(participantId, room.room_id, tokenHash, csrfToken, nowIso, nowIso)
      .run();

    const signed = await createSignedCookieValue(code, rawToken, env);
    const setCookie = buildSetSessionCookieHeader(code, signed, request.url, env);
    const snapshot = await buildRoomSnapshotFromDb(env.DB, code);
    await notifyDoRefresh(env, code);

    return jsonResponse(
      {
        session: {
          participantId,
          roomId: room.room_id,
          roomCode: code,
          role: 'SPECTATOR' as ParticipantRole,
          franchiseId: null,
          displayLabel: 'SPECTATOR',
          csrfToken,
        },
        snapshot,
      },
      200,
      { 'Set-Cookie': setCookie }
    );
  }

  // TEAM_REP join rules
  if (room.status !== 'LOBBY') {
    return errorResponse(
      'Team selection is locked after the auction has started. You may watch as a SPECTATOR if enabled.',
      409,
      'AUCTION_ALREADY_STARTED'
    );
  }

  const franchiseCode = (body.franchiseId || '').toUpperCase();
  if (!isValidFranchiseCode(franchiseCode)) {
    return errorResponse('Please select one of the ten valid IPL franchises.', 400, 'INVALID_FRANCHISE');
  }

  // Check max 10 active franchise reps and duplicate team assignment
  const activeReps = await env.DB.prepare(
    "SELECT franchise_id FROM room_participants WHERE room_id = ? AND role = 'TEAM_REP' AND status = 'ACTIVE'"
  )
    .bind(room.room_id)
    .all<{ franchise_id: FranchiseCode }>();

  const taken = new Set((activeReps.results || []).map((r) => r.franchise_id));
  if (taken.size >= 10) {
    return errorResponse('All ten IPL franchises are already occupied in this room.', 409, 'ROOM_FULL');
  }
  if (taken.has(franchiseCode)) {
    return errorResponse(`${franchiseCode} has already been claimed by another participant.`, 409, 'FRANCHISE_TAKEN');
  }

  const participantId = generateId('part');
  const rawToken = randomHex(32);
  const tokenHash = await sha256Hex(rawToken);
  const csrfToken = randomHex(24);
  const nowIso = new Date().toISOString();

  try {
    await env.DB.prepare(
      `INSERT INTO room_participants (participant_id, room_id, role, franchise_id, session_token_hash, csrf_token, status, is_connected, last_seen_at, created_at)
       VALUES (?, ?, 'TEAM_REP', ?, ?, ?, 'ACTIVE', 1, ?, ?)`
    )
      .bind(participantId, room.room_id, franchiseCode, tokenHash, csrfToken, nowIso, nowIso)
      .run();
  } catch {
    // Unique index idx_room_unique_active_franchise guards race conditions!
    return errorResponse(`${franchiseCode} was just claimed by another participant.`, 409, 'FRANCHISE_TAKEN');
  }

  const seq = await nextRoomEventSeq(env.DB, room.room_id);
  await recordRoomEvent(
    env.DB,
    room.room_id,
    seq,
    'TEAM_JOINED',
    franchiseCode,
    `${franchiseCode} joined the auction lobby.`,
    { franchiseId: franchiseCode }
  );
  await env.DB.prepare(
    "UPDATE auctions SET state_version = state_version + 1, last_event_seq = ?, updated_at = datetime('now') WHERE room_id = ?"
  )
    .bind(seq, room.room_id)
    .run();

  await notifyDoRefresh(env, code);

  const signed = await createSignedCookieValue(code, rawToken, env);
  const setCookie = buildSetSessionCookieHeader(code, signed, request.url, env);
  const snapshot = await buildRoomSnapshotFromDb(env.DB, code);

  return jsonResponse(
    {
      session: {
        participantId,
        roomId: room.room_id,
        roomCode: code,
        role: 'TEAM_REP' as ParticipantRole,
        franchiseId: franchiseCode,
        displayLabel: getDisplayLabel('TEAM_REP', franchiseCode),
        csrfToken,
      },
      snapshot,
    },
    200,
    { 'Set-Cookie': setCookie }
  );
}

export async function handleRestoreSession(request: Request, roomCode: string, env: Env): Promise<Response> {
  const code = roomCode.toUpperCase();
  const room = await getRoomByCode(env.DB, code);
  if (!room) {
    return errorResponse('Auction room not found.', 404, 'ROOM_NOT_FOUND');
  }

  const session = await resolveRoomSession(request, code, env);
  const id = env.AUCTION_ROOM.idFromName(code);
  const stub = env.AUCTION_ROOM.get(id);
  const doRes = await stub.fetch(`https://do.internal/internal/state?roomCode=${encodeURIComponent(code)}`);
  const doData = doRes.ok ? ((await doRes.json()) as { snapshot?: unknown }) : {};
  const snapshot = doData.snapshot || (await buildRoomSnapshotFromDb(env.DB, code));

  return jsonResponse({
    authenticated: Boolean(session),
    session,
    snapshot,
  });
}

export async function handleLeaveRoom(request: Request, roomCode: string, env: Env): Promise<Response> {
  const code = roomCode.toUpperCase();
  const session = await resolveRoomSession(request, code, env);
  if (!session) {
    return jsonResponse({ ok: true }, 200, { 'Set-Cookie': buildClearSessionCookieHeader(code) });
  }
  if (!verifyCsrf(request, session)) {
    return errorResponse('Invalid CSRF token.', 403, 'CSRF_INVALID');
  }

  const room = await getRoomByCode(env.DB, code);
  if (room && room.status === 'LOBBY' && session.role === 'TEAM_REP') {
    await env.DB.prepare("UPDATE room_participants SET status = 'LEFT', is_connected = 0 WHERE participant_id = ?")
      .bind(session.participantId)
      .run();
    await notifyDoRefresh(env, code);
  }

  return jsonResponse({ ok: true }, 200, { 'Set-Cookie': buildClearSessionCookieHeader(code) });
}

export async function handleUpdateConfig(request: Request, roomCode: string, env: Env): Promise<Response> {
  const code = roomCode.toUpperCase();
  const session = await resolveRoomSession(request, code, env);
  if (!session || session.role !== 'ADMIN') {
    return errorResponse('Only the AUCTIONEER can update room configuration.', 403, 'FORBIDDEN');
  }
  if (!verifyCsrf(request, session)) {
    return errorResponse('Invalid CSRF token.', 403, 'CSRF_INVALID');
  }

  const room = await getRoomByCode(env.DB, code);
  if (!room) return errorResponse('Room not found.', 404);
  if (room.status !== 'LOBBY') {
    return errorResponse('Configuration can only be modified in the lobby before auction start.', 409);
  }

  const body = await parseJsonBody<Partial<AuctionConfig>>(request);
  if (!body) return errorResponse('Invalid JSON payload.', 400);

  const currentConfig = JSON.parse(room.config_json) as AuctionConfig;
  const nextConfig = sanitizeAuctionConfig({ ...currentConfig, ...body });

  const seq = await nextRoomEventSeq(env.DB, room.room_id);
  await env.DB.batch([
    env.DB.prepare("UPDATE auction_rooms SET config_json = ?, updated_at = datetime('now') WHERE room_id = ?").bind(
      JSON.stringify(nextConfig),
      room.room_id
    ),
    env.DB.prepare(
      "UPDATE room_teams SET max_squad_size = ?, max_overseas = ?, updated_at = datetime('now') WHERE room_id = ?"
    ).bind(nextConfig.maxSquadSize, nextConfig.maxOverseas, room.room_id),
    env.DB.prepare(
      "UPDATE auctions SET state_version = state_version + 1, last_event_seq = ?, updated_at = datetime('now') WHERE room_id = ?"
    ).bind(seq, room.room_id),
    env.DB.prepare(
      `INSERT INTO room_events (event_id, room_id, event_seq, event_type, actor_label, payload_json, created_at)
       VALUES (?, ?, ?, 'CONFIG_UPDATED', 'AUCTIONEER', ?, ?)`
    ).bind(
      generateId('evt'),
      room.room_id,
      seq,
      JSON.stringify({ message: 'AUCTIONEER updated auction configuration.' }),
      new Date().toISOString()
    ),
  ]);

  await notifyDoRefresh(env, code);
  const snapshot = await buildRoomSnapshotFromDb(env.DB, code);
  return jsonResponse({ ok: true, config: nextConfig, snapshot });
}

export async function handleRemoveParticipant(request: Request, roomCode: string, env: Env): Promise<Response> {
  const code = roomCode.toUpperCase();
  const session = await resolveRoomSession(request, code, env);
  if (!session || session.role !== 'ADMIN') {
    return errorResponse('Only the AUCTIONEER can remove a franchise seat.', 403, 'FORBIDDEN');
  }
  if (!verifyCsrf(request, session)) {
    return errorResponse('Invalid CSRF token.', 403, 'CSRF_INVALID');
  }

  const room = await getRoomByCode(env.DB, code);
  if (!room) return errorResponse('Room not found.', 404);
  if (room.status !== 'LOBBY') {
    return errorResponse('Participants can only be removed before the auction starts.', 409);
  }

  const body = await parseJsonBody<{ franchiseId?: string }>(request);
  const franchiseCode = (body?.franchiseId || '').toUpperCase();
  if (!isValidFranchiseCode(franchiseCode)) {
    return errorResponse('Invalid franchise code.', 400);
  }

  const target = await env.DB.prepare(
    "SELECT participant_id FROM room_participants WHERE room_id = ? AND franchise_id = ? AND role = 'TEAM_REP' AND status = 'ACTIVE'"
  )
    .bind(room.room_id, franchiseCode)
    .first<{ participant_id: string }>();

  if (!target) {
    return errorResponse(`${franchiseCode} is not currently occupied.`, 404);
  }

  const seq = await nextRoomEventSeq(env.DB, room.room_id);
  await env.DB.batch([
    env.DB.prepare("UPDATE room_participants SET status = 'REMOVED', is_connected = 0 WHERE participant_id = ?").bind(
      target.participant_id
    ),
    env.DB.prepare(
      "UPDATE auctions SET state_version = state_version + 1, last_event_seq = ?, updated_at = datetime('now') WHERE room_id = ?"
    ).bind(seq, room.room_id),
    env.DB.prepare(
      `INSERT INTO room_events (event_id, room_id, event_seq, event_type, actor_label, payload_json, created_at)
       VALUES (?, ?, ?, 'TEAM_REMOVED', 'AUCTIONEER', ?, ?)`
    ).bind(
      generateId('evt'),
      room.room_id,
      seq,
      JSON.stringify({ message: `AUCTIONEER freed the ${franchiseCode} franchise seat.` }),
      new Date().toISOString()
    ),
  ]);

  const id = env.AUCTION_ROOM.idFromName(code);
  const stub = env.AUCTION_ROOM.get(id);
  await stub.fetch(`https://do.internal/internal/kick-participant?roomCode=${encodeURIComponent(code)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ participantId: target.participant_id }),
  });

  const snapshot = await buildRoomSnapshotFromDb(env.DB, code);
  return jsonResponse({ ok: true, snapshot });
}

export async function handleReassignParticipant(request: Request, roomCode: string, env: Env): Promise<Response> {
  const code = roomCode.toUpperCase();
  const session = await resolveRoomSession(request, code, env);
  if (!session || session.role !== 'ADMIN') {
    return errorResponse('Only the AUCTIONEER can reassign franchises.', 403, 'FORBIDDEN');
  }
  if (!verifyCsrf(request, session)) {
    return errorResponse('Invalid CSRF token.', 403, 'CSRF_INVALID');
  }

  const room = await getRoomByCode(env.DB, code);
  if (!room) return errorResponse('Room not found.', 404);
  if (room.status !== 'LOBBY') {
    return errorResponse('Franchises cannot be reassigned after the auction starts.', 409);
  }

  const body = await parseJsonBody<{ fromFranchiseId?: string; toFranchiseId?: string }>(request);
  const fromCode = (body?.fromFranchiseId || '').toUpperCase();
  const toCode = (body?.toFranchiseId || '').toUpperCase();
  if (!isValidFranchiseCode(fromCode) || !isValidFranchiseCode(toCode) || fromCode === toCode) {
    return errorResponse('Specify two distinct valid IPL franchise codes.', 400);
  }

  const existingTo = await env.DB.prepare(
    "SELECT participant_id FROM room_participants WHERE room_id = ? AND franchise_id = ? AND role = 'TEAM_REP' AND status = 'ACTIVE'"
  )
    .bind(room.room_id, toCode)
    .first();

  if (existingTo) {
    return errorResponse(`${toCode} is already occupied.`, 409);
  }

  const existingFrom = await env.DB.prepare(
    "SELECT participant_id FROM room_participants WHERE room_id = ? AND franchise_id = ? AND role = 'TEAM_REP' AND status = 'ACTIVE'"
  )
    .bind(room.room_id, fromCode)
    .first<{ participant_id: string }>();

  if (!existingFrom) {
    return errorResponse(`${fromCode} is currently vacant.`, 404);
  }

  const seq = await nextRoomEventSeq(env.DB, room.room_id);
  await env.DB.batch([
    env.DB.prepare('UPDATE room_participants SET franchise_id = ? WHERE participant_id = ?').bind(
      toCode,
      existingFrom.participant_id
    ),
    env.DB.prepare(
      "UPDATE auctions SET state_version = state_version + 1, last_event_seq = ?, updated_at = datetime('now') WHERE room_id = ?"
    ).bind(seq, room.room_id),
    env.DB.prepare(
      `INSERT INTO room_events (event_id, room_id, event_seq, event_type, actor_label, payload_json, created_at)
       VALUES (?, ?, ?, 'TEAM_REASSIGNED', 'AUCTIONEER', ?, ?)`
    ).bind(
      generateId('evt'),
      room.room_id,
      seq,
      JSON.stringify({ message: `AUCTIONEER reassigned ${fromCode} representative to ${toCode}.` }),
      new Date().toISOString()
    ),
  ]);

  await notifyDoRefresh(env, code);
  const snapshot = await buildRoomSnapshotFromDb(env.DB, code);
  return jsonResponse({ ok: true, snapshot });
}
