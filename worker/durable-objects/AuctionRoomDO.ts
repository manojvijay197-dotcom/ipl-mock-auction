import { DurableObject } from 'cloudflare:workers';
import type { Env } from '../env';
import type {
  AuctionConfig,
  FranchiseCode,
  ParticipantRole,
  RoomEventRecord,
  RoomStateSnapshot,
  WsClientMessage,
  WsServerMessage,
} from '../../shared/types';
import { formatINR, getRequiredNextBidPaise } from '../../shared/money';
import { validateBid, validateSoldDecision } from '../../shared/validation';
import { buildRoomSnapshotFromDb, getRoomByCode, nextRoomEventSeq, recordRoomEvent } from '../db';
import { generateId } from '../auth';

interface SocketMeta {
  socketId: string;
  participantId: string;
  role: ParticipantRole;
  franchiseId: FranchiseCode | null;
  roomCode: string;
  connectedAt: number;
}

interface DoCheckpoint {
  roomCode: string;
  roomId: string;
  stateVersion: number;
  lastEventSeq: number;
  countdownEndsAt: number | null;
  updatedAt: number;
}

export class AuctionRoomDO extends DurableObject<Env> {
  private sockets = new Map<WebSocket, SocketMeta>();
  private roomCode: string | null = null;
  private roomId: string | null = null;
  private cachedSnapshot: RoomStateSnapshot | null = null;
  private recentIdempotencyKeys = new Map<string, { accepted: boolean; message: string; amountPaise?: number }>();
  private opQueue: Promise<void> = Promise.resolve();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
  }

  /**
   * Serializes all state mutations inside the Durable Object so simultaneous bids
   * or concurrent admin commands execute strictly one at a time in deterministic order.
   */
  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.opQueue.then(task, task);
    this.opQueue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  private getPresence() {
    let adminConnected = false;
    const connectedFranchises = new Set<FranchiseCode>();
    const spectatorIds = new Set<string>();

    for (const meta of this.sockets.values()) {
      if (meta.role === 'ADMIN') adminConnected = true;
      else if (meta.role === 'TEAM_REP' && meta.franchiseId) connectedFranchises.add(meta.franchiseId);
      else if (meta.role === 'SPECTATOR') spectatorIds.add(meta.participantId);
    }

    return {
      adminConnected,
      connectedFranchises,
      spectatorCount: spectatorIds.size,
    };
  }

  private async ensureHydrated(roomCode: string): Promise<RoomStateSnapshot | null> {
    const code = roomCode.toUpperCase();
    this.roomCode = code;
    const checkpoint = await this.ctx.storage.get<DoCheckpoint>('checkpoint');
    if (checkpoint && checkpoint.roomCode === code) {
      this.roomId = checkpoint.roomId;
    }

    const snapshot = await buildRoomSnapshotFromDb(this.env.DB, code, this.getPresence());
    if (!snapshot) return null;

    this.roomId = snapshot.roomId;
    this.cachedSnapshot = snapshot;

    // Restore alarm if auction is LIVE with an active future countdown after DO cold wake-up
    if (snapshot.status === 'LIVE' && snapshot.countdownEndsAt && snapshot.countdownEndsAt > Date.now()) {
      const existingAlarm = await this.ctx.storage.getAlarm();
      if (!existingAlarm) {
        await this.ctx.storage.setAlarm(snapshot.countdownEndsAt);
      }
    }

    return snapshot;
  }

  private async saveCheckpoint(snapshot: RoomStateSnapshot): Promise<void> {
    await this.ctx.storage.put<DoCheckpoint>('checkpoint', {
      roomCode: snapshot.roomCode,
      roomId: snapshot.roomId,
      stateVersion: snapshot.stateVersion,
      lastEventSeq: snapshot.lastEventSeq,
      countdownEndsAt: snapshot.countdownEndsAt,
      updatedAt: Date.now(),
    });
  }

  private sendTo(ws: WebSocket, msg: WsServerMessage): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      this.sockets.delete(ws);
    }
  }

  private broadcast(msg: WsServerMessage): void {
    const encoded = JSON.stringify(msg);
    for (const ws of Array.from(this.sockets.keys())) {
      try {
        ws.send(encoded);
      } catch {
        this.sockets.delete(ws);
      }
    }
  }

  private async refreshAndBroadcast(roomCode: string): Promise<RoomStateSnapshot | null> {
    const snapshot = await buildRoomSnapshotFromDb(this.env.DB, roomCode, this.getPresence());
    if (!snapshot) return null;
    this.cachedSnapshot = snapshot;
    await this.saveCheckpoint(snapshot);
    this.broadcast({ type: 'STATE_SNAPSHOT', snapshot });
    return snapshot;
  }

  private async bumpAuctionMeta(
    roomId: string,
    updates: {
      status?: string;
      currentAuctionPlayerId?: string | null;
      currentBidPaise?: number | null;
      currentHighestFranchiseId?: FranchiseCode | null;
      countdownEndsAt?: number | null;
      pausedRemainingMs?: number | null;
      lastEventSeq?: number;
      startedAt?: string;
      endedAt?: string;
    }
  ): Promise<void> {
    const sets: string[] = ['state_version = state_version + 1', "updated_at = datetime('now')"];
    const binds: unknown[] = [];

    if (updates.status !== undefined) {
      sets.push('status = ?');
      binds.push(updates.status);
    }
    if (updates.currentAuctionPlayerId !== undefined) {
      sets.push('current_auction_player_id = ?');
      binds.push(updates.currentAuctionPlayerId);
    }
    if (updates.currentBidPaise !== undefined) {
      sets.push('current_bid_paise = ?');
      binds.push(updates.currentBidPaise);
    }
    if (updates.currentHighestFranchiseId !== undefined) {
      sets.push('current_highest_franchise_id = ?');
      binds.push(updates.currentHighestFranchiseId);
    }
    if (updates.countdownEndsAt !== undefined) {
      sets.push('countdown_ends_at = ?');
      binds.push(updates.countdownEndsAt);
    }
    if (updates.pausedRemainingMs !== undefined) {
      sets.push('paused_remaining_ms = ?');
      binds.push(updates.pausedRemainingMs);
    }
    if (updates.lastEventSeq !== undefined) {
      sets.push('last_event_seq = ?');
      binds.push(updates.lastEventSeq);
    }
    if (updates.startedAt !== undefined) {
      sets.push('started_at = ?');
      binds.push(updates.startedAt);
    }
    if (updates.endedAt !== undefined) {
      sets.push('ended_at = ?');
      binds.push(updates.endedAt);
    }

    binds.push(roomId);
    await this.env.DB.prepare(`UPDATE auctions SET ${sets.join(', ')} WHERE room_id = ?`)
      .bind(...binds)
      .run();
  }

  async alarm(): Promise<void> {
    await this.enqueue(async () => {
      const checkpoint = await this.ctx.storage.get<DoCheckpoint>('checkpoint');
      const code = this.roomCode || checkpoint?.roomCode;
      if (!code) return;

      const snapshot = await this.ensureHydrated(code);
      if (!snapshot || snapshot.status !== 'LIVE' || !snapshot.currentPlayer) return;
      if (!snapshot.countdownEndsAt || Date.now() < snapshot.countdownEndsAt - 150) return;

      const seq = await nextRoomEventSeq(this.env.DB, snapshot.roomId);
      const msg = snapshot.currentHighestFranchiseId
        ? `Countdown expired. Highest bid: ${snapshot.currentHighestFranchiseId} at ${formatINR(snapshot.currentBidPaise)}. Awaiting AUCTIONEER decision.`
        : `Countdown expired with no bids for ${snapshot.currentPlayer.player.fullName}. Awaiting AUCTIONEER decision.`;

      await recordRoomEvent(this.env.DB, snapshot.roomId, seq, 'TIMER_EXPIRED', 'SYSTEM', msg, {
        playerId: snapshot.currentPlayer.playerId,
        highestFranchiseId: snapshot.currentHighestFranchiseId,
        currentBidPaise: snapshot.currentBidPaise,
      });
      await this.bumpAuctionMeta(snapshot.roomId, { lastEventSeq: seq });
      await this.refreshAndBroadcast(code);
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const roomCode = (url.searchParams.get('roomCode') || request.headers.get('X-Room-Code') || '').toUpperCase();

    if (url.pathname === '/ws') {
      return this.handleWebSocketUpgrade(request, roomCode);
    }

    if (url.pathname === '/internal/state' && request.method === 'GET') {
      const snapshot = await this.ensureHydrated(roomCode);
      if (!snapshot) return new Response(JSON.stringify({ error: 'Room not found' }), { status: 404 });
      return new Response(JSON.stringify({ snapshot }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.pathname === '/internal/broadcast-refresh' && request.method === 'POST') {
      const snapshot = await this.enqueue(() => this.refreshAndBroadcast(roomCode));
      return new Response(JSON.stringify({ ok: true, snapshot }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.pathname === '/internal/bid' && request.method === 'POST') {
      const body = (await request.json()) as {
        participantId: string;
        role: ParticipantRole;
        franchiseId: FranchiseCode | null;
        amountPaise?: number;
        idempotencyKey: string;
      };
      const result = await this.enqueue(() =>
        this.processBid(roomCode, body.role, body.franchiseId, body.amountPaise, body.idempotencyKey)
      );
      return new Response(JSON.stringify(result), {
        status: result.accepted ? 200 : 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.pathname === '/internal/admin-action' && request.method === 'POST') {
      const body = (await request.json()) as {
        role: ParticipantRole;
        action: string;
        playerId?: string;
        franchiseId?: FranchiseCode;
        reason?: string;
      };
      const result = await this.enqueue(() =>
        this.processAdminAction(roomCode, body.role, body.action, {
          playerId: body.playerId,
          franchiseId: body.franchiseId,
          reason: body.reason,
        })
      );
      return new Response(JSON.stringify(result), {
        status: result.ok ? 200 : 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.pathname === '/internal/kick-participant' && request.method === 'POST') {
      const body = (await request.json()) as { participantId: string };
      for (const [ws, meta] of Array.from(this.sockets.entries())) {
        if (meta.participantId === body.participantId) {
          this.sendTo(ws, {
            type: 'ERROR',
            code: 'REMOVED_BY_ADMIN',
            message: 'Your franchise seat was released by the AUCTIONEER.',
          });
          try {
            ws.close(4003, 'Removed by admin');
          } catch {
            // ignore
          }
          this.sockets.delete(ws);
        }
      }
      const snapshot = await this.enqueue(() => this.refreshAndBroadcast(roomCode));
      return new Response(JSON.stringify({ ok: true, snapshot }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response('Not Found', { status: 404 });
  }

  private async handleWebSocketUpgrade(request: Request, roomCode: string): Promise<Response> {
    const upgradeHeader = request.headers.get('Upgrade');
    if (!upgradeHeader || upgradeHeader.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const participantId = request.headers.get('X-Participant-Id');
    const role = request.headers.get('X-Participant-Role') as ParticipantRole | null;
    const franchiseRaw = request.headers.get('X-Participant-Franchise');
    const franchiseId = franchiseRaw ? (franchiseRaw as FranchiseCode) : null;

    if (!participantId || !role || !roomCode) {
      return new Response('Unauthorized WebSocket connection', { status: 401 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();

    const meta: SocketMeta = {
      socketId: generateId('ws'),
      participantId,
      role,
      franchiseId,
      roomCode,
      connectedAt: Date.now(),
    };

    const wasFranchiseConnected =
      role === 'TEAM_REP' && franchiseId ? this.getPresence().connectedFranchises.has(franchiseId) : false;

    this.sockets.set(server, meta);

    // Update participant online flag in D1 & emit reconnect event if newly connected
    this.ctx.waitUntil(
      this.enqueue(async () => {
        await this.env.DB.prepare(
          "UPDATE room_participants SET is_connected = 1, last_seen_at = datetime('now') WHERE participant_id = ?"
        )
          .bind(participantId)
          .run();

        const snapshot = await this.ensureHydrated(roomCode);
        if (!snapshot) return;

        if (role === 'TEAM_REP' && franchiseId && !wasFranchiseConnected && snapshot.status !== 'LOBBY') {
          const seq = await nextRoomEventSeq(this.env.DB, snapshot.roomId);
          await recordRoomEvent(
            this.env.DB,
            snapshot.roomId,
            seq,
            'TEAM_CONNECTED',
            franchiseId,
            `${franchiseId} connected to the auction room.`,
            { franchiseId }
          );
          await this.bumpAuctionMeta(snapshot.roomId, { lastEventSeq: seq });
        }

        const updated = await this.refreshAndBroadcast(roomCode);
        if (updated) {
          this.sendTo(server, { type: 'STATE_SNAPSHOT', snapshot: updated });
        }
      })
    );

    server.addEventListener('message', (event) => {
      const raw = typeof event.data === 'string' ? event.data : '';
      this.ctx.waitUntil(this.handleSocketMessage(server, meta, raw));
    });

    const handleClose = () => {
      this.sockets.delete(server);
      this.ctx.waitUntil(
        this.enqueue(async () => {
          // Check if participant still has another open socket (duplicate tab handling)
          const stillHasSocket = Array.from(this.sockets.values()).some(
            (m) => m.participantId === meta.participantId
          );
          if (!stillHasSocket) {
            await this.env.DB.prepare(
              "UPDATE room_participants SET is_connected = 0, last_seen_at = datetime('now') WHERE participant_id = ?"
            )
              .bind(meta.participantId)
              .run();

            if (meta.role === 'TEAM_REP' && meta.franchiseId && this.roomId) {
              const stillFranchiseOnline = this.getPresence().connectedFranchises.has(meta.franchiseId);
              if (!stillFranchiseOnline) {
                const room = await getRoomByCode(this.env.DB, meta.roomCode);
                if (room && (room.status === 'LIVE' || room.status === 'PAUSED')) {
                  const seq = await nextRoomEventSeq(this.env.DB, room.room_id);
                  await recordRoomEvent(
                    this.env.DB,
                    room.room_id,
                    seq,
                    'TEAM_DISCONNECTED',
                    meta.franchiseId,
                    `${meta.franchiseId} disconnected from the auction room.`,
                    { franchiseId: meta.franchiseId }
                  );
                  await this.bumpAuctionMeta(room.room_id, { lastEventSeq: seq });
                }
              }
            }
            await this.refreshAndBroadcast(meta.roomCode);
          }
        })
      );
    };

    server.addEventListener('close', handleClose);
    server.addEventListener('error', handleClose);

    return new Response(null, { status: 101, webSocket: client });
  }

  private async handleSocketMessage(ws: WebSocket, meta: SocketMeta, raw: string): Promise<void> {
    let msg: WsClientMessage;
    try {
      msg = JSON.parse(raw) as WsClientMessage;
    } catch {
      this.sendTo(ws, { type: 'ERROR', code: 'INVALID_JSON', message: 'Malformed WebSocket payload.' });
      return;
    }

    if (msg.type === 'PING') {
      this.sendTo(ws, {
        type: 'PONG',
        serverTimeMs: Date.now(),
        clientTimeMs: msg.clientTimeMs || Date.now(),
      });
      return;
    }

    if (msg.type === 'SYNC_REQUEST') {
      const snapshot = await this.ensureHydrated(meta.roomCode);
      if (!snapshot) {
        this.sendTo(ws, { type: 'ERROR', code: 'ROOM_NOT_FOUND', message: 'Auction room not found.' });
        return;
      }
      if (typeof msg.lastEventSeq === 'number' && msg.lastEventSeq < snapshot.lastEventSeq) {
        const { results } = await this.env.DB.prepare(
          'SELECT * FROM room_events WHERE room_id = ? AND event_seq > ? ORDER BY event_seq ASC LIMIT 100'
        )
          .bind(snapshot.roomId, msg.lastEventSeq)
          .all<Record<string, unknown>>();

        const events: RoomEventRecord[] = (results || []).map((e) => {
          let payload: Record<string, unknown> = {};
          try {
            payload = JSON.parse(String(e.payload_json || '{}'));
          } catch {
            payload = {};
          }
          return {
            eventId: String(e.event_id),
            eventSeq: Number(e.event_seq),
            eventType: String(e.event_type) as RoomEventRecord['eventType'],
            actorLabel: String(e.actor_label),
            message: typeof payload.message === 'string' ? payload.message : String(e.event_type),
            payload,
            createdAt: String(e.created_at),
          };
        });
        this.sendTo(ws, { type: 'EVENTS_CATCHUP', events, snapshot });
      } else {
        this.sendTo(ws, { type: 'STATE_SNAPSHOT', snapshot });
      }
      return;
    }

    if (msg.type === 'PLACE_BID') {
      const res = await this.enqueue(() =>
        this.processBid(
          meta.roomCode,
          meta.role,
          meta.franchiseId,
          msg.amountPaise,
          msg.idempotencyKey || generateId('idem')
        )
      );
      this.sendTo(ws, {
        type: 'BID_RESULT',
        accepted: res.accepted,
        message: res.message,
        franchiseId: meta.franchiseId || undefined,
        amountPaise: res.amountPaise,
        idempotencyKey: msg.idempotencyKey,
      });
      return;
    }

    if (msg.type === 'ADMIN_ACTION') {
      const res = await this.enqueue(() =>
        this.processAdminAction(meta.roomCode, meta.role, msg.action, {
          playerId: msg.playerId,
          franchiseId: msg.franchiseId,
          reason: msg.reason,
        })
      );
      this.sendTo(ws, {
        type: 'ACTION_RESULT',
        ok: res.ok,
        action: msg.action,
        message: res.message,
      });
    }
  }

  /**
   * Authoritative, atomic, serialized bid processor.
   * Persists accepted bid to D1 + updates countdown + DO checkpoint BEFORE broadcasting.
   */
  private async processBid(
    roomCode: string,
    role: ParticipantRole,
    franchiseId: FranchiseCode | null,
    requestedAmountPaise: number | undefined,
    idempotencyKey: string
  ): Promise<{ accepted: boolean; message: string; amountPaise?: number; snapshot?: RoomStateSnapshot }> {
    if (role !== 'TEAM_REP' || !franchiseId) {
      return { accepted: false, message: 'Only assigned franchise representatives can raise the paddle.' };
    }

    if (!idempotencyKey || idempotencyKey.length > 128) {
      return { accepted: false, message: `${franchiseId} cannot place this bid: invalid request key.` };
    }

    // In-memory idempotency cache check
    const cached = this.recentIdempotencyKeys.get(idempotencyKey);
    if (cached) {
      return { ...cached, snapshot: this.cachedSnapshot || undefined };
    }

    const snapshot = await this.ensureHydrated(roomCode);
    if (!snapshot) {
      return { accepted: false, message: 'Auction room not found.' };
    }

    // D1 idempotency check (survives DO restarts!)
    const existingBid = await this.env.DB.prepare(
      'SELECT amount_paise FROM bids WHERE room_id = ? AND idempotency_key = ?'
    )
      .bind(snapshot.roomId, idempotencyKey)
      .first<{ amount_paise: number }>();

    if (existingBid) {
      return {
        accepted: true,
        message: `${franchiseId} raised the paddle (${formatINR(existingBid.amount_paise)}).`,
        amountPaise: Number(existingBid.amount_paise),
        snapshot,
      };
    }

    const team = snapshot.teams.find((t) => t.franchiseId === franchiseId);
    const nowMs = Date.now();

    const validation = validateBid({
      roomStatus: snapshot.status,
      currentPlayer: snapshot.currentPlayer,
      team,
      currentBidPaise: snapshot.currentBidPaise,
      currentHighestFranchiseId: snapshot.currentHighestFranchiseId,
      requestedAmountPaise,
      config: snapshot.config,
      countdownEndsAt: snapshot.countdownEndsAt,
      nowMs,
    });

    if (!validation.valid || !validation.acceptedAmountPaise || !snapshot.currentPlayer) {
      const rejectMsg = `${franchiseId} cannot place this bid: ${validation.reason || 'Invalid bid.'}`;
      return { accepted: false, message: rejectMsg };
    }

    const acceptedAmount = validation.acceptedAmountPaise;
    const bidId = generateId('bid');
    const bidSeqRow = await this.env.DB.prepare(
      'SELECT COALESCE(MAX(bid_seq), 0) AS max_seq FROM bids WHERE room_id = ? AND auction_player_id = ?'
    )
      .bind(snapshot.roomId, snapshot.currentPlayer.auctionPlayerId)
      .first<{ max_seq: number }>();
    const nextBidSeq = Number(bidSeqRow?.max_seq || 0) + 1;

    const eventSeq = await nextRoomEventSeq(this.env.DB, snapshot.roomId);
    const extendedEndsAt = Math.max(
      snapshot.countdownEndsAt || nowMs,
      nowMs + snapshot.config.timerExtensionSeconds * 1000
    );

    const isOpeningBid = snapshot.currentBidPaise === null;
    const eventMsg = isOpeningBid
      ? `${franchiseId} raised the paddle at ${formatINR(acceptedAmount)}.`
      : `${franchiseId} increased the bid to ${formatINR(acceptedAmount)}.`;

    // Persist atomically in D1 batch BEFORE announcing success!
    const createdAt = new Date(nowMs).toISOString();
    await this.env.DB.batch([
      this.env.DB.prepare(
        `INSERT INTO bids (bid_id, room_id, auction_player_id, player_id, franchise_id, amount_paise, idempotency_key, bid_seq, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACCEPTED', ?)`
      ).bind(
        bidId,
        snapshot.roomId,
        snapshot.currentPlayer.auctionPlayerId,
        snapshot.currentPlayer.playerId,
        franchiseId,
        acceptedAmount,
        idempotencyKey,
        nextBidSeq,
        createdAt
      ),
      this.env.DB.prepare(
        `UPDATE auctions
         SET current_bid_paise = ?,
             current_highest_franchise_id = ?,
             countdown_ends_at = ?,
             state_version = state_version + 1,
             last_event_seq = ?,
             updated_at = datetime('now')
         WHERE room_id = ?`
      ).bind(acceptedAmount, franchiseId, extendedEndsAt, eventSeq, snapshot.roomId),
      this.env.DB.prepare(
        `INSERT INTO room_events (event_id, room_id, event_seq, event_type, actor_label, payload_json, created_at)
         VALUES (?, ?, ?, 'BID_ACCEPTED', ?, ?, ?)`
      ).bind(
        generateId('evt'),
        snapshot.roomId,
        eventSeq,
        franchiseId,
        JSON.stringify({
          message: eventMsg,
          franchiseId,
          amountPaise: acceptedAmount,
          playerId: snapshot.currentPlayer.playerId,
          playerName: snapshot.currentPlayer.player.fullName,
        }),
        createdAt
      ),
    ]);

    await this.ctx.storage.setAlarm(extendedEndsAt);

    const resultPayload = {
      accepted: true,
      message: `${franchiseId} raised the paddle.`,
      amountPaise: acceptedAmount,
    };
    this.recentIdempotencyKeys.set(idempotencyKey, resultPayload);
    if (this.recentIdempotencyKeys.size > 500) {
      const oldest = this.recentIdempotencyKeys.keys().next().value;
      if (oldest) this.recentIdempotencyKeys.delete(oldest);
    }

    const updated = await this.refreshAndBroadcast(roomCode);
    return { ...resultPayload, snapshot: updated || undefined };
  }

  private async nominatePlayerInternal(
    snapshot: RoomStateSnapshot,
    targetPlayerId?: string
  ): Promise<{ ok: boolean; message: string; snapshot?: RoomStateSnapshot }> {
    if (snapshot.status !== 'LIVE' && snapshot.status !== 'PAUSED') {
      return { ok: false, message: 'Auction must be LIVE to nominate a player.' };
    }

    if (snapshot.currentPlayer && snapshot.currentPlayer.status === 'ACTIVE') {
      return {
        ok: false,
        message: `Resolve ${snapshot.currentPlayer.player.fullName} (SOLD, UNSOLD, or SKIP) before nominating another player.`,
      };
    }

    let nextRow: { auction_player_id: string; player_id: string; full_name: string; official_auction_set: string; base_price_paise: number } | null =
      null;

    if (targetPlayerId) {
      nextRow = await this.env.DB.prepare(
        `SELECT ap.auction_player_id, ap.player_id, p.full_name, p.official_auction_set, p.base_price_paise
         FROM auction_players ap
         JOIN players p ON p.player_id = ap.player_id
         WHERE ap.room_id = ? AND ap.player_id = ? AND ap.status IN ('PENDING', 'UNSOLD', 'SKIPPED')`
      )
        .bind(snapshot.roomId, targetPlayerId)
        .first();
    } else {
      nextRow = await this.env.DB.prepare(
        `SELECT ap.auction_player_id, ap.player_id, p.full_name, p.official_auction_set, p.base_price_paise
         FROM auction_players ap
         JOIN players p ON p.player_id = ap.player_id
         WHERE ap.room_id = ? AND ap.status = 'PENDING'
         ORDER BY ap.sequence_order ASC
         LIMIT 1`
      )
        .bind(snapshot.roomId)
        .first();
    }

    if (!nextRow) {
      return { ok: false, message: 'No eligible pending players remain in the auction pool.' };
    }

    const nowMs = Date.now();
    const countdownEndsAt = nowMs + snapshot.config.countdownSeconds * 1000;
    const seq = await nextRoomEventSeq(this.env.DB, snapshot.roomId);
    const createdAt = new Date(nowMs).toISOString();

    await this.env.DB.batch([
      this.env.DB.prepare(
        `UPDATE auction_players
         SET status = 'ACTIVE', nominated_at = ?, updated_at = datetime('now')
         WHERE auction_player_id = ? AND room_id = ?`
      ).bind(createdAt, nextRow.auction_player_id, snapshot.roomId),
      this.env.DB.prepare(
        `UPDATE auctions
         SET current_auction_player_id = ?,
             current_bid_paise = NULL,
             current_highest_franchise_id = NULL,
             countdown_ends_at = ?,
             paused_remaining_ms = NULL,
             state_version = state_version + 1,
             last_event_seq = ?,
             updated_at = datetime('now')
         WHERE room_id = ?`
      ).bind(nextRow.auction_player_id, countdownEndsAt, seq, snapshot.roomId),
      this.env.DB.prepare(
        `INSERT INTO room_events (event_id, room_id, event_seq, event_type, actor_label, payload_json, created_at)
         VALUES (?, ?, ?, 'PLAYER_NOMINATED', 'AUCTIONEER', ?, ?)`
      ).bind(
        generateId('evt'),
        snapshot.roomId,
        seq,
        JSON.stringify({
          message: `AUCTIONEER nominated ${nextRow.full_name} (${nextRow.official_auction_set}, Base ${formatINR(nextRow.base_price_paise)}).`,
          playerId: nextRow.player_id,
          playerName: nextRow.full_name,
        }),
        createdAt
      ),
    ]);

    if (snapshot.status === 'LIVE') {
      await this.ctx.storage.setAlarm(countdownEndsAt);
    }

    const updated = await this.refreshAndBroadcast(snapshot.roomCode);
    return { ok: true, message: `${nextRow.full_name} is now on the auction block.`, snapshot: updated || undefined };
  }

  private async processAdminAction(
    roomCode: string,
    role: ParticipantRole,
    action: string,
    opts: { playerId?: string; franchiseId?: FranchiseCode; reason?: string }
  ): Promise<{ ok: boolean; message: string; snapshot?: RoomStateSnapshot }> {
    if (role !== 'ADMIN') {
      return { ok: false, message: 'Forbidden: only the AUCTIONEER can perform this action.' };
    }

    const snapshot = await this.ensureHydrated(roomCode);
    if (!snapshot) {
      return { ok: false, message: 'Auction room not found.' };
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    switch (action) {
      case 'START_AUCTION': {
        if (snapshot.status !== 'LOBBY') {
          return { ok: false, message: 'Auction has already started or ended.' };
        }
        const joinedCount = snapshot.teams.filter((t) => t.isOccupied).length;
        if (joinedCount < snapshot.config.minTeamsToStart) {
          return {
            ok: false,
            message: `At least ${snapshot.config.minTeamsToStart} franchises must join before starting (currently ${joinedCount}).`,
          };
        }
        const seq = await nextRoomEventSeq(this.env.DB, snapshot.roomId);
        await this.env.DB.batch([
          this.env.DB.prepare(
            `UPDATE auction_rooms SET status = 'LIVE', started_at = ?, updated_at = datetime('now') WHERE room_id = ?`
          ).bind(nowIso, snapshot.roomId),
          this.env.DB.prepare(
            `UPDATE auctions SET status = 'LIVE', started_at = ?, state_version = state_version + 1, last_event_seq = ?, updated_at = datetime('now') WHERE room_id = ?`
          ).bind(nowIso, seq, snapshot.roomId),
          this.env.DB.prepare(
            `INSERT INTO room_events (event_id, room_id, event_seq, event_type, actor_label, payload_json, created_at)
             VALUES (?, ?, ?, 'AUCTION_STARTED', 'AUCTIONEER', ?, ?)`
          ).bind(
            generateId('evt'),
            snapshot.roomId,
            seq,
            JSON.stringify({ message: `AUCTIONEER started the ${snapshot.season.name} auction with ${joinedCount} franchises.` }),
            nowIso
          ),
        ]);

        const liveSnap = await this.ensureHydrated(roomCode);
        if (
          liveSnap &&
          (liveSnap.config.format === 'STANDARD_SEQUENTIAL' || liveSnap.config.format === 'SET_WISE')
        ) {
          return this.nominatePlayerInternal(liveSnap);
        }
        const updated = await this.refreshAndBroadcast(roomCode);
        return { ok: true, message: 'Auction started!', snapshot: updated || undefined };
      }

      case 'PAUSE_AUCTION': {
        if (snapshot.status !== 'LIVE') {
          return { ok: false, message: 'Auction is not currently live.' };
        }
        const remainingMs = snapshot.countdownEndsAt ? Math.max(0, snapshot.countdownEndsAt - nowMs) : null;
        await this.ctx.storage.deleteAlarm();
        const seq = await nextRoomEventSeq(this.env.DB, snapshot.roomId);
        await this.env.DB.batch([
          this.env.DB.prepare(
            `UPDATE auction_rooms SET status = 'PAUSED', updated_at = datetime('now') WHERE room_id = ?`
          ).bind(snapshot.roomId),
          this.env.DB.prepare(
            `UPDATE auctions SET status = 'PAUSED', countdown_ends_at = NULL, paused_remaining_ms = ?, state_version = state_version + 1, last_event_seq = ?, updated_at = datetime('now') WHERE room_id = ?`
          ).bind(remainingMs, seq, snapshot.roomId),
          this.env.DB.prepare(
            `INSERT INTO room_events (event_id, room_id, event_seq, event_type, actor_label, payload_json, created_at)
             VALUES (?, ?, ?, 'AUCTION_PAUSED', 'AUCTIONEER', ?, ?)`
          ).bind(
            generateId('evt'),
            snapshot.roomId,
            seq,
            JSON.stringify({ message: 'AUCTIONEER paused the auction.' }),
            nowIso
          ),
        ]);
        const updated = await this.refreshAndBroadcast(roomCode);
        return { ok: true, message: 'Auction paused.', snapshot: updated || undefined };
      }

      case 'RESUME_AUCTION': {
        if (snapshot.status !== 'PAUSED') {
          return { ok: false, message: 'Auction is not paused.' };
        }
        const resumeMs =
          snapshot.currentPlayer && snapshot.pausedRemainingMs !== null
            ? Math.max(5000, snapshot.pausedRemainingMs)
            : snapshot.currentPlayer
              ? snapshot.config.countdownSeconds * 1000
              : null;
        const newEndsAt = resumeMs !== null ? nowMs + resumeMs : null;
        const seq = await nextRoomEventSeq(this.env.DB, snapshot.roomId);

        await this.env.DB.batch([
          this.env.DB.prepare(
            `UPDATE auction_rooms SET status = 'LIVE', updated_at = datetime('now') WHERE room_id = ?`
          ).bind(snapshot.roomId),
          this.env.DB.prepare(
            `UPDATE auctions SET status = 'LIVE', countdown_ends_at = ?, paused_remaining_ms = NULL, state_version = state_version + 1, last_event_seq = ?, updated_at = datetime('now') WHERE room_id = ?`
          ).bind(newEndsAt, seq, snapshot.roomId),
          this.env.DB.prepare(
            `INSERT INTO room_events (event_id, room_id, event_seq, event_type, actor_label, payload_json, created_at)
             VALUES (?, ?, ?, 'AUCTION_RESUMED', 'AUCTIONEER', ?, ?)`
          ).bind(
            generateId('evt'),
            snapshot.roomId,
            seq,
            JSON.stringify({ message: 'AUCTIONEER resumed the auction.' }),
            nowIso
          ),
        ]);
        if (newEndsAt) await this.ctx.storage.setAlarm(newEndsAt);
        const updated = await this.refreshAndBroadcast(roomCode);
        return { ok: true, message: 'Auction resumed.', snapshot: updated || undefined };
      }

      case 'NOMINATE_NEXT':
        return this.nominatePlayerInternal(snapshot);

      case 'NOMINATE_PLAYER':
        if (!opts.playerId) return { ok: false, message: 'Missing playerId to nominate.' };
        return this.nominatePlayerInternal(snapshot, opts.playerId);

      case 'DECLARE_SOLD': {
        const winningTeam = snapshot.teams.find((t) => t.franchiseId === snapshot.currentHighestFranchiseId);
        const check = validateSoldDecision(
          snapshot.status,
          snapshot.currentPlayer,
          snapshot.currentBidPaise,
          winningTeam
        );
        if (!check.valid || !snapshot.currentPlayer || !winningTeam || snapshot.currentBidPaise === null) {
          return { ok: false, message: check.reason || 'Cannot declare SOLD.' };
        }

        const p = snapshot.currentPlayer.player;
        const amount = snapshot.currentBidPaise;
        const winnerCode = winningTeam.franchiseId;
        const seq = await nextRoomEventSeq(this.env.DB, snapshot.roomId);
        await this.ctx.storage.deleteAlarm();

        // Atomic D1 transaction batch preventing duplicate purchases, negative purse, or overseas violations
        await this.env.DB.batch([
          this.env.DB.prepare(
            `UPDATE auction_players
             SET status = 'SOLD', sold_to_franchise_id = ?, sold_price_paise = ?, resolved_at = ?, updated_at = datetime('now')
             WHERE auction_player_id = ? AND room_id = ? AND status = 'ACTIVE'`
          ).bind(winnerCode, amount, nowIso, snapshot.currentPlayer.auctionPlayerId, snapshot.roomId),
          this.env.DB.prepare(
            `UPDATE room_teams
             SET spent_paise = spent_paise + ?,
                 remaining_purse_paise = remaining_purse_paise - ?,
                 purchased_count = purchased_count + 1,
                 purchased_overseas_count = purchased_overseas_count + ?,
                 updated_at = datetime('now')
             WHERE room_id = ? AND franchise_id = ? AND remaining_purse_paise >= ?`
          ).bind(amount, amount, p.overseasStatus, snapshot.roomId, winnerCode, amount),
          this.env.DB.prepare(
            `INSERT INTO team_squads
             (squad_entry_id, room_id, franchise_id, player_id, retained_id, player_name, role, country, overseas_status, acquisition_type, is_traded, purchase_price_paise, acquired_at)
             VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, 'AUCTION', 0, ?, ?)`
          ).bind(
            generateId('sqd'),
            snapshot.roomId,
            winnerCode,
            p.playerId,
            p.fullName,
            p.role,
            p.country,
            p.overseasStatus,
            amount,
            nowIso
          ),
          this.env.DB.prepare(
            `INSERT INTO auction_transactions
             (transaction_id, room_id, auction_player_id, player_id, transaction_type, franchise_id, amount_paise, actor_role, reason, metadata_json, created_at)
             VALUES (?, ?, ?, ?, 'SOLD', ?, ?, 'ADMIN', NULL, ?, ?)`
          ).bind(
            generateId('tx'),
            snapshot.roomId,
            snapshot.currentPlayer.auctionPlayerId,
            p.playerId,
            winnerCode,
            amount,
            JSON.stringify({ set: p.officialAuctionSet, overseas: p.overseasStatus === 1 }),
            nowIso
          ),
          this.env.DB.prepare(
            `UPDATE auctions
             SET current_auction_player_id = NULL,
                 current_bid_paise = NULL,
                 current_highest_franchise_id = NULL,
                 countdown_ends_at = NULL,
                 paused_remaining_ms = NULL,
                 state_version = state_version + 1,
                 last_event_seq = ?,
                 updated_at = datetime('now')
             WHERE room_id = ?`
          ).bind(seq, snapshot.roomId),
          this.env.DB.prepare(
            `INSERT INTO room_events (event_id, room_id, event_seq, event_type, actor_label, payload_json, created_at)
             VALUES (?, ?, ?, 'PLAYER_SOLD', 'AUCTIONEER', ?, ?)`
          ).bind(
            generateId('evt'),
            snapshot.roomId,
            seq,
            JSON.stringify({
              message: `${winnerCode} won ${p.fullName} for ${formatINR(amount)}!`,
              franchiseId: winnerCode,
              playerId: p.playerId,
              playerName: p.fullName,
              amountPaise: amount,
            }),
            nowIso
          ),
        ]);

        const updated = await this.refreshAndBroadcast(roomCode);
        return {
          ok: true,
          message: `SOLD! ${winnerCode} won ${p.fullName} for ${formatINR(amount)}.`,
          snapshot: updated || undefined,
        };
      }

      case 'DECLARE_UNSOLD': {
        if (!snapshot.currentPlayer || snapshot.currentPlayer.status !== 'ACTIVE') {
          return { ok: false, message: 'No active player to declare UNSOLD.' };
        }
        const p = snapshot.currentPlayer.player;
        const seq = await nextRoomEventSeq(this.env.DB, snapshot.roomId);
        await this.ctx.storage.deleteAlarm();

        await this.env.DB.batch([
          this.env.DB.prepare(
            `UPDATE auction_players
             SET status = 'UNSOLD', sold_to_franchise_id = NULL, sold_price_paise = NULL, resolved_at = ?, updated_at = datetime('now')
             WHERE auction_player_id = ? AND room_id = ?`
          ).bind(nowIso, snapshot.currentPlayer.auctionPlayerId, snapshot.roomId),
          this.env.DB.prepare(
            `INSERT INTO auction_transactions
             (transaction_id, room_id, auction_player_id, player_id, transaction_type, franchise_id, amount_paise, actor_role, reason, metadata_json, created_at)
             VALUES (?, ?, ?, ?, 'UNSOLD', NULL, NULL, 'ADMIN', NULL, '{}', ?)`
          ).bind(
            generateId('tx'),
            snapshot.roomId,
            snapshot.currentPlayer.auctionPlayerId,
            p.playerId,
            nowIso
          ),
          this.env.DB.prepare(
            `UPDATE auctions
             SET current_auction_player_id = NULL,
                 current_bid_paise = NULL,
                 current_highest_franchise_id = NULL,
                 countdown_ends_at = NULL,
                 paused_remaining_ms = NULL,
                 state_version = state_version + 1,
                 last_event_seq = ?,
                 updated_at = datetime('now')
             WHERE room_id = ?`
          ).bind(seq, snapshot.roomId),
          this.env.DB.prepare(
            `INSERT INTO room_events (event_id, room_id, event_seq, event_type, actor_label, payload_json, created_at)
             VALUES (?, ?, ?, 'PLAYER_UNSOLD', 'AUCTIONEER', ?, ?)`
          ).bind(
            generateId('evt'),
            snapshot.roomId,
            seq,
            JSON.stringify({
              message: `${p.fullName} went UNSOLD.`,
              playerId: p.playerId,
              playerName: p.fullName,
            }),
            nowIso
          ),
        ]);

        const updated = await this.refreshAndBroadcast(roomCode);
        return { ok: true, message: `${p.fullName} declared UNSOLD.`, snapshot: updated || undefined };
      }

      case 'SKIP_PLAYER': {
        if (!snapshot.currentPlayer || snapshot.currentPlayer.status !== 'ACTIVE') {
          return { ok: false, message: 'No active player to skip.' };
        }
        const p = snapshot.currentPlayer.player;
        const seq = await nextRoomEventSeq(this.env.DB, snapshot.roomId);
        await this.ctx.storage.deleteAlarm();

        await this.env.DB.batch([
          this.env.DB.prepare(
            `UPDATE auction_players
             SET status = 'SKIPPED', resolved_at = ?, updated_at = datetime('now')
             WHERE auction_player_id = ? AND room_id = ?`
          ).bind(nowIso, snapshot.currentPlayer.auctionPlayerId, snapshot.roomId),
          this.env.DB.prepare(
            `INSERT INTO auction_transactions
             (transaction_id, room_id, auction_player_id, player_id, transaction_type, franchise_id, amount_paise, actor_role, reason, metadata_json, created_at)
             VALUES (?, ?, ?, ?, 'SKIPPED', NULL, NULL, 'ADMIN', ?, '{}', ?)`
          ).bind(
            generateId('tx'),
            snapshot.roomId,
            snapshot.currentPlayer.auctionPlayerId,
            p.playerId,
            opts.reason || 'Skipped by AUCTIONEER',
            nowIso
          ),
          this.env.DB.prepare(
            `UPDATE auctions
             SET current_auction_player_id = NULL,
                 current_bid_paise = NULL,
                 current_highest_franchise_id = NULL,
                 countdown_ends_at = NULL,
                 paused_remaining_ms = NULL,
                 state_version = state_version + 1,
                 last_event_seq = ?,
                 updated_at = datetime('now')
             WHERE room_id = ?`
          ).bind(seq, snapshot.roomId),
          this.env.DB.prepare(
            `INSERT INTO room_events (event_id, room_id, event_seq, event_type, actor_label, payload_json, created_at)
             VALUES (?, ?, ?, 'PLAYER_SKIPPED', 'AUCTIONEER', ?, ?)`
          ).bind(
            generateId('evt'),
            snapshot.roomId,
            seq,
            JSON.stringify({
              message: `AUCTIONEER skipped ${p.fullName}.`,
              playerId: p.playerId,
              playerName: p.fullName,
            }),
            nowIso
          ),
        ]);

        const updated = await this.refreshAndBroadcast(roomCode);
        return { ok: true, message: `${p.fullName} skipped.`, snapshot: updated || undefined };
      }

      case 'REOPEN_PLAYER': {
        if (!opts.playerId) return { ok: false, message: 'Select an UNSOLD or SKIPPED player to reopen.' };
        if (snapshot.currentPlayer && snapshot.currentPlayer.status === 'ACTIVE') {
          return { ok: false, message: 'Resolve the current active player before reopening another player.' };
        }
        const target = await this.env.DB.prepare(
          `SELECT ap.auction_player_id, ap.status, p.full_name
           FROM auction_players ap JOIN players p ON p.player_id = ap.player_id
           WHERE ap.room_id = ? AND ap.player_id = ?`
        )
          .bind(snapshot.roomId, opts.playerId)
          .first<{ auction_player_id: string; status: string; full_name: string }>();

        if (!target || (target.status !== 'UNSOLD' && target.status !== 'SKIPPED')) {
          return { ok: false, message: 'Only UNSOLD or SKIPPED players can be reopened.' };
        }

        const seq = await nextRoomEventSeq(this.env.DB, snapshot.roomId);
        await this.env.DB.batch([
          this.env.DB.prepare(
            `INSERT INTO auction_transactions
             (transaction_id, room_id, auction_player_id, player_id, transaction_type, franchise_id, amount_paise, actor_role, reason, metadata_json, created_at)
             VALUES (?, ?, ?, ?, 'REOPENED', NULL, NULL, 'ADMIN', ?, '{}', ?)`
          ).bind(
            generateId('tx'),
            snapshot.roomId,
            target.auction_player_id,
            opts.playerId,
            opts.reason || 'Reopened by AUCTIONEER',
            nowIso
          ),
          this.env.DB.prepare(
            `INSERT INTO room_events (event_id, room_id, event_seq, event_type, actor_label, payload_json, created_at)
             VALUES (?, ?, ?, 'PLAYER_REOPENED', 'AUCTIONEER', ?, ?)`
          ).bind(
            generateId('evt'),
            snapshot.roomId,
            seq,
            JSON.stringify({
              message: `AUCTIONEER reopened ${target.full_name} for bidding.`,
              playerId: opts.playerId,
              playerName: target.full_name,
            }),
            nowIso
          ),
        ]);

        const refreshed = await this.ensureHydrated(roomCode);
        if (!refreshed) return { ok: false, message: 'Room state lost.' };
        return this.nominatePlayerInternal(refreshed, opts.playerId);
      }

      case 'CORRECT_RESULT': {
        if (!opts.playerId) return { ok: false, message: 'Specify playerId to undo/correct.' };
        const reason = (opts.reason || '').trim();
        if (reason.length < 3) {
          return { ok: false, message: 'An audit reason (min 3 characters) is required to correct an auction result.' };
        }
        const ap = await this.env.DB.prepare(
          `SELECT ap.auction_player_id, ap.status, ap.sold_to_franchise_id, ap.sold_price_paise,
                  p.full_name, p.overseas_status
           FROM auction_players ap JOIN players p ON p.player_id = ap.player_id
           WHERE ap.room_id = ? AND ap.player_id = ?`
        )
          .bind(snapshot.roomId, opts.playerId)
          .first<{
            auction_player_id: string;
            status: string;
            sold_to_franchise_id: FranchiseCode | null;
            sold_price_paise: number | null;
            full_name: string;
            overseas_status: number;
          }>();

        if (!ap || (ap.status !== 'SOLD' && ap.status !== 'UNSOLD' && ap.status !== 'SKIPPED')) {
          return { ok: false, message: 'Player does not have a completed result to correct.' };
        }

        const seq = await nextRoomEventSeq(this.env.DB, snapshot.roomId);
        const stmts: D1PreparedStatement[] = [
          this.env.DB.prepare(
            `UPDATE auction_players
             SET status = 'PENDING', sold_to_franchise_id = NULL, sold_price_paise = NULL, resolved_at = NULL, updated_at = datetime('now')
             WHERE auction_player_id = ? AND room_id = ?`
          ).bind(ap.auction_player_id, snapshot.roomId),
          this.env.DB.prepare(
            `UPDATE bids SET status = 'REVERTED' WHERE room_id = ? AND auction_player_id = ?`
          ).bind(snapshot.roomId, ap.auction_player_id),
        ];

        if (ap.status === 'SOLD' && ap.sold_to_franchise_id && ap.sold_price_paise) {
          stmts.push(
            this.env.DB.prepare(
              `UPDATE room_teams
               SET spent_paise = MAX(0, spent_paise - ?),
                   remaining_purse_paise = remaining_purse_paise + ?,
                   purchased_count = MAX(0, purchased_count - 1),
                   purchased_overseas_count = MAX(0, purchased_overseas_count - ?),
                   updated_at = datetime('now')
               WHERE room_id = ? AND franchise_id = ?`
            ).bind(
              ap.sold_price_paise,
              ap.sold_price_paise,
              ap.overseas_status,
              snapshot.roomId,
              ap.sold_to_franchise_id
            ),
            this.env.DB.prepare(
              `DELETE FROM team_squads WHERE room_id = ? AND player_id = ? AND acquisition_type = 'AUCTION'`
            ).bind(snapshot.roomId, opts.playerId)
          );
        }

        stmts.push(
          this.env.DB.prepare(
            `INSERT INTO auction_transactions
             (transaction_id, room_id, auction_player_id, player_id, transaction_type, franchise_id, amount_paise, actor_role, reason, metadata_json, created_at)
             VALUES (?, ?, ?, ?, 'CORRECTION_UNDO', ?, ?, 'ADMIN', ?, ?, ?)`
          ).bind(
            generateId('tx'),
            snapshot.roomId,
            ap.auction_player_id,
            opts.playerId,
            ap.sold_to_franchise_id,
            ap.sold_price_paise,
            reason,
            JSON.stringify({ previousStatus: ap.status }),
            nowIso
          ),
          this.env.DB.prepare(
            `UPDATE auctions SET state_version = state_version + 1, last_event_seq = ?, updated_at = datetime('now') WHERE room_id = ?`
          ).bind(seq, snapshot.roomId),
          this.env.DB.prepare(
            `INSERT INTO room_events (event_id, room_id, event_seq, event_type, actor_label, payload_json, created_at)
             VALUES (?, ?, ?, 'RESULT_CORRECTED', 'AUCTIONEER', ?, ?)`
          ).bind(
            generateId('evt'),
            snapshot.roomId,
            seq,
            JSON.stringify({
              message: `AUCTIONEER reversed ${ap.status} result for ${ap.full_name} (Reason: ${reason}).`,
              playerId: opts.playerId,
              previousStatus: ap.status,
              reason,
            }),
            nowIso
          )
        );

        await this.env.DB.batch(stmts);
        const updated = await this.refreshAndBroadcast(roomCode);
        return {
          ok: true,
          message: `Reversed ${ap.status} result for ${ap.full_name} and restored purse/slots.`,
          snapshot: updated || undefined,
        };
      }

      case 'TOGGLE_TEAM_RESTRICTION': {
        if (!opts.franchiseId) return { ok: false, message: 'Missing franchiseId.' };
        const team = snapshot.teams.find((t) => t.franchiseId === opts.franchiseId);
        if (!team) return { ok: false, message: 'Franchise not found.' };
        const nextFlag = team.isBiddingRestricted ? 0 : 1;
        await this.env.DB.prepare(
          "UPDATE room_teams SET is_bidding_restricted = ?, updated_at = datetime('now') WHERE room_id = ? AND franchise_id = ?"
        )
          .bind(nextFlag, snapshot.roomId, opts.franchiseId)
          .run();
        const updated = await this.refreshAndBroadcast(roomCode);
        return {
          ok: true,
          message: nextFlag
            ? `${opts.franchiseId} bidding restricted by AUCTIONEER.`
            : `${opts.franchiseId} bidding restriction lifted.`,
          snapshot: updated || undefined,
        };
      }

      case 'END_AUCTION': {
        if (snapshot.status === 'COMPLETED' || snapshot.status === 'CLOSED') {
          return { ok: false, message: 'Auction is already completed.' };
        }
        await this.ctx.storage.deleteAlarm();
        const seq = await nextRoomEventSeq(this.env.DB, snapshot.roomId);

        const stmts: D1PreparedStatement[] = [];
        if (snapshot.currentPlayer && snapshot.currentPlayer.status === 'ACTIVE') {
          stmts.push(
            this.env.DB.prepare(
              `UPDATE auction_players SET status = 'UNSOLD', resolved_at = ?, updated_at = datetime('now') WHERE auction_player_id = ?`
            ).bind(nowIso, snapshot.currentPlayer.auctionPlayerId)
          );
        }
        stmts.push(
          this.env.DB.prepare(
            `UPDATE auction_rooms SET status = 'COMPLETED', completed_at = ?, updated_at = datetime('now') WHERE room_id = ?`
          ).bind(nowIso, snapshot.roomId),
          this.env.DB.prepare(
            `UPDATE auctions
             SET status = 'COMPLETED', current_auction_player_id = NULL, current_bid_paise = NULL,
                 current_highest_franchise_id = NULL, countdown_ends_at = NULL, paused_remaining_ms = NULL,
                 ended_at = ?, state_version = state_version + 1, last_event_seq = ?, updated_at = datetime('now')
             WHERE room_id = ?`
          ).bind(nowIso, seq, snapshot.roomId),
          this.env.DB.prepare(
            `INSERT INTO room_events (event_id, room_id, event_seq, event_type, actor_label, payload_json, created_at)
             VALUES (?, ?, ?, 'AUCTION_COMPLETED', 'AUCTIONEER', ?, ?)`
          ).bind(
            generateId('evt'),
            snapshot.roomId,
            seq,
            JSON.stringify({ message: 'AUCTIONEER concluded the auction! Final squads are now revealed.' }),
            nowIso
          )
        );

        await this.env.DB.batch(stmts);
        const updated = await this.refreshAndBroadcast(roomCode);
        return { ok: true, message: 'Auction completed! Revealing all ten final squads.', snapshot: updated || undefined };
      }

      case 'CLOSE_ROOM': {
        await this.ctx.storage.deleteAlarm();
        const seq = await nextRoomEventSeq(this.env.DB, snapshot.roomId);
        await this.env.DB.batch([
          this.env.DB.prepare(
            `UPDATE auction_rooms SET status = 'CLOSED', completed_at = COALESCE(completed_at, ?), updated_at = datetime('now') WHERE room_id = ?`
          ).bind(nowIso, snapshot.roomId),
          this.env.DB.prepare(
            `UPDATE auctions SET status = 'CLOSED', current_auction_player_id = NULL, countdown_ends_at = NULL, state_version = state_version + 1, last_event_seq = ?, updated_at = datetime('now') WHERE room_id = ?`
          ).bind(seq, snapshot.roomId),
          this.env.DB.prepare(
            `INSERT INTO room_events (event_id, room_id, event_seq, event_type, actor_label, payload_json, created_at)
             VALUES (?, ?, ?, 'ROOM_CLOSED', 'AUCTIONEER', ?, ?)`
          ).bind(
            generateId('evt'),
            snapshot.roomId,
            seq,
            JSON.stringify({ message: 'AUCTIONEER closed the room.' }),
            nowIso
          ),
        ]);
        const updated = await this.refreshAndBroadcast(roomCode);
        return { ok: true, message: 'Room closed.', snapshot: updated || undefined };
      }

      default:
        return { ok: false, message: `Unknown admin action: ${action}` };
    }
  }
}
