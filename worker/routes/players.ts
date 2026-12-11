import type { Env } from '../env';
import { getRoomByCode, listSeasons, mapPlayerRow } from '../db';
import { errorResponse, jsonResponse } from '../http';

export async function handleListSeasons(env: Env): Promise<Response> {
  const seasons = await listSeasons(env.DB);
  return jsonResponse({ seasons });
}

export async function handleListSeasonPlayers(request: Request, seasonId: string, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const q = (url.searchParams.get('q') || '').trim();
  const country = (url.searchParams.get('country') || '').trim();
  const role = (url.searchParams.get('role') || '').trim();
  const set = (url.searchParams.get('set') || '').trim();
  const capped = (url.searchParams.get('capped') || '').trim();
  const overseas = url.searchParams.get('overseas');
  const minPrice = url.searchParams.get('minPrice');
  const maxPrice = url.searchParams.get('maxPrice');

  const where: string[] = ['season_id = ?'];
  const binds: unknown[] = [seasonId];

  if (q) {
    where.push('LOWER(full_name) LIKE ?');
    binds.push(`%${q.toLowerCase()}%`);
  }
  if (country) {
    where.push('country = ?');
    binds.push(country);
  }
  if (role) {
    where.push('role = ?');
    binds.push(role);
  }
  if (set) {
    where.push('official_auction_set = ?');
    binds.push(set);
  }
  if (capped) {
    where.push('capped_status = ?');
    binds.push(capped);
  }
  if (overseas === '0' || overseas === '1') {
    where.push('overseas_status = ?');
    binds.push(Number(overseas));
  }
  if (minPrice && Number.isFinite(Number(minPrice))) {
    where.push('base_price_paise >= ?');
    binds.push(Number(minPrice));
  }
  if (maxPrice && Number.isFinite(Number(maxPrice))) {
    where.push('base_price_paise <= ?');
    binds.push(Number(maxPrice));
  }

  const { results } = await env.DB.prepare(
    `SELECT * FROM players WHERE ${where.join(' AND ')} ORDER BY auction_sequence ASC`
  )
    .bind(...binds)
    .all<Record<string, unknown>>();

  return jsonResponse({
    seasonId,
    count: (results || []).length,
    players: (results || []).map(mapPlayerRow),
  });
}

export async function handleGetPlayer(playerId: string, env: Env): Promise<Response> {
  const row = await env.DB.prepare('SELECT * FROM players WHERE player_id = ?')
    .bind(playerId)
    .first<Record<string, unknown>>();
  if (!row) return errorResponse('Player not found.', 404, 'PLAYER_NOT_FOUND');
  return jsonResponse({ player: mapPlayerRow(row) });
}

export async function handleListRoomPlayers(request: Request, roomCode: string, env: Env): Promise<Response> {
  const room = await getRoomByCode(env.DB, roomCode);
  if (!room) return errorResponse('Room not found.', 404, 'ROOM_NOT_FOUND');

  const url = new URL(request.url);
  const q = (url.searchParams.get('q') || '').trim();
  const status = (url.searchParams.get('status') || '').trim().toUpperCase();
  const country = (url.searchParams.get('country') || '').trim();
  const role = (url.searchParams.get('role') || '').trim();
  const set = (url.searchParams.get('set') || '').trim();
  const capped = (url.searchParams.get('capped') || '').trim();
  const overseas = url.searchParams.get('overseas');

  const where: string[] = ['ap.room_id = ?'];
  const binds: unknown[] = [room.room_id];

  if (q) {
    where.push('LOWER(p.full_name) LIKE ?');
    binds.push(`%${q.toLowerCase()}%`);
  }
  if (status && ['PENDING', 'ACTIVE', 'SOLD', 'UNSOLD', 'SKIPPED'].includes(status)) {
    where.push('ap.status = ?');
    binds.push(status);
  }
  if (country) {
    where.push('p.country = ?');
    binds.push(country);
  }
  if (role) {
    where.push('p.role = ?');
    binds.push(role);
  }
  if (set) {
    where.push('p.official_auction_set = ?');
    binds.push(set);
  }
  if (capped) {
    where.push('p.capped_status = ?');
    binds.push(capped);
  }
  if (overseas === '0' || overseas === '1') {
    where.push('p.overseas_status = ?');
    binds.push(Number(overseas));
  }

  const { results } = await env.DB.prepare(
    `SELECT ap.auction_player_id, ap.player_id, ap.sequence_order, ap.status AS ap_status,
            ap.sold_to_franchise_id, ap.sold_price_paise, p.*
     FROM auction_players ap
     JOIN players p ON p.player_id = ap.player_id
     WHERE ${where.join(' AND ')}
     ORDER BY ap.sequence_order ASC`
  )
    .bind(...binds)
    .all<Record<string, unknown>>();

  const items = (results || []).map((row) => ({
    auctionPlayerId: String(row.auction_player_id),
    playerId: String(row.player_id),
    sequenceOrder: Number(row.sequence_order),
    status: String(row.ap_status),
    soldToFranchiseId: row.sold_to_franchise_id ? String(row.sold_to_franchise_id) : null,
    soldPricePaise:
      row.sold_price_paise !== null && row.sold_price_paise !== undefined ? Number(row.sold_price_paise) : null,
    player: mapPlayerRow(row),
  }));

  return jsonResponse({ roomCode: room.room_code, count: items.length, players: items });
}
