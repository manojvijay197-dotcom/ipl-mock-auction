import type { Env } from './env';
import { errorResponse, jsonResponse } from './http';
import {
  handleCreateRoom,
  handleGetRoomPreview,
  handleJoinRoom,
  handleLeaveRoom,
  handleReassignParticipant,
  handleRemoveParticipant,
  handleRestoreSession,
  handleUpdateConfig,
} from './routes/rooms';
import {
  handleGetPlayer,
  handleListRoomPlayers,
  handleListSeasonPlayers,
  handleListSeasons,
} from './routes/players';
import {
  handleAdminActionHttp,
  handleExportSummaryJson,
  handleExportTransactionsCsv,
  handleGetRoomSquads,
  handleGetRoomState,
  handleGetRoomTransactions,
  handlePlaceBidHttp,
  handleWebSocketRoute,
} from './routes/auction';

export { AuctionRoomDO } from './durable-objects/AuctionRoomDO';

export async function handleWorkerRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  try {
    // WebSocket route: /ws/:roomCode
    const wsMatch = path.match(/^\/ws\/([A-Za-z0-9_-]+)$/);
    if (wsMatch) {
      return handleWebSocketRoute(request, wsMatch[1], env);
    }

    // Health check
    if (path === '/api/health' && method === 'GET') {
      const seasonRow = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM seasons').first<{ cnt: number }>();
      return jsonResponse({
        ok: true,
        service: 'IPL AUCTION ARENA',
        seasonsLoaded: Number(seasonRow?.cnt || 0),
        timestamp: new Date().toISOString(),
      });
    }

    // Seasons & Players
    if (path === '/api/seasons' && method === 'GET') {
      return handleListSeasons(env);
    }

    const seasonPlayersMatch = path.match(/^\/api\/seasons\/([A-Za-z0-9_-]+)\/players$/);
    if (seasonPlayersMatch && method === 'GET') {
      return handleListSeasonPlayers(request, seasonPlayersMatch[1], env);
    }

    const playerMatch = path.match(/^\/api\/players\/([A-Za-z0-9_-]+)$/);
    if (playerMatch && method === 'GET') {
      return handleGetPlayer(playerMatch[1], env);
    }

    // Room creation
    if (path === '/api/rooms' && method === 'POST') {
      return handleCreateRoom(request, env);
    }

    // Room-scoped routes
    const roomPreviewMatch = path.match(/^\/api\/rooms\/([A-Za-z0-9_-]+)$/);
    if (roomPreviewMatch && method === 'GET') {
      return handleGetRoomPreview(roomPreviewMatch[1], env);
    }

    const roomSubMatch = path.match(/^\/api\/rooms\/([A-Za-z0-9_-]+)\/(.+)$/);
    if (roomSubMatch) {
      const [, roomCode, sub] = roomSubMatch;

      if (sub === 'join' && method === 'POST') return handleJoinRoom(request, roomCode, env);
      if (sub === 'session' && method === 'GET') return handleRestoreSession(request, roomCode, env);
      if (sub === 'leave' && method === 'POST') return handleLeaveRoom(request, roomCode, env);
      if (sub === 'config' && method === 'PATCH') return handleUpdateConfig(request, roomCode, env);
      if (sub === 'participants/remove' && method === 'POST') {
        return handleRemoveParticipant(request, roomCode, env);
      }
      if (sub === 'participants/reassign' && method === 'POST') {
        return handleReassignParticipant(request, roomCode, env);
      }
      if (sub === 'state' && method === 'GET') return handleGetRoomState(request, roomCode, env);
      if (sub === 'players' && method === 'GET') return handleListRoomPlayers(request, roomCode, env);
      if (sub === 'squads' && method === 'GET') return handleGetRoomSquads(request, roomCode, env);
      if (sub === 'transactions' && method === 'GET') return handleGetRoomTransactions(roomCode, env);
      if (sub === 'bid' && method === 'POST') return handlePlaceBidHttp(request, roomCode, env);
      if (sub === 'admin/action' && method === 'POST') return handleAdminActionHttp(request, roomCode, env);
      if (sub === 'export/transactions.csv' && method === 'GET') {
        return handleExportTransactionsCsv(roomCode, env);
      }
      if (sub === 'export/summary.json' && method === 'GET') {
        return handleExportSummaryJson(roomCode, env);
      }
    }

    if (path.startsWith('/api/')) {
      return errorResponse('API endpoint not found.', 404, 'NOT_FOUND');
    }

    // Static assets (SPA fallback) via Wrangler [assets] binding
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return errorResponse('Not found.', 404, 'NOT_FOUND');
  } catch (err) {
    console.error('[IPL Auction Arena Worker Error]', err);
    return errorResponse('Internal server error.', 500, 'INTERNAL_ERROR');
  }
}

export default {
  fetch: handleWorkerRequest,
};
