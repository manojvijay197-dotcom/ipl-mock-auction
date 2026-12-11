import type {
  AuctionConfig,
  AuctionPlayerItem,
  AuctionTransactionRecord,
  FranchiseCode,
  PlayerRecord,
  RoomStateSnapshot,
  RoomTeamState,
  SeasonInfo,
  SessionIdentity,
  SquadMember,
} from '@shared/types';

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code = 'API_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  csrfToken?: string
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (csrfToken) {
    headers.set('X-CSRF-Token', csrfToken);
  }

  const res = await fetch(url, {
    ...options,
    credentials: 'include',
    headers,
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(
      String(data.error || data.message || `Request failed (${res.status})`),
      res.status,
      String(data.code || 'API_ERROR')
    );
  }
  return data as T;
}

export const api = {
  getSeasons: () => requestJson<{ seasons: SeasonInfo[] }>('/api/seasons'),

  createRoom: (payload: { seasonId: string; config?: Partial<AuctionConfig> }) =>
    requestJson<{
      roomId: string;
      roomCode: string;
      invitePath: string;
      session: SessionIdentity;
      snapshot: RoomStateSnapshot;
    }>('/api/rooms', { method: 'POST', body: JSON.stringify(payload) }),

  getRoomPreview: (roomCode: string) =>
    requestJson<{
      roomCode: string;
      status: string;
      season: SeasonInfo;
      allowSpectators: boolean;
      joinedCount: number;
      totalFranchises: number;
      teams: RoomTeamState[];
    }>(`/api/rooms/${encodeURIComponent(roomCode.toUpperCase())}`),

  joinRoom: (roomCode: string, payload: { role: 'TEAM_REP' | 'SPECTATOR'; franchiseId?: FranchiseCode }) =>
    requestJson<{
      session: SessionIdentity;
      snapshot: RoomStateSnapshot;
      restored?: boolean;
    }>(`/api/rooms/${encodeURIComponent(roomCode.toUpperCase())}/join`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  restoreSession: (roomCode: string) =>
    requestJson<{
      authenticated: boolean;
      session: SessionIdentity | null;
      snapshot: RoomStateSnapshot;
    }>(`/api/rooms/${encodeURIComponent(roomCode.toUpperCase())}/session`),

  leaveRoom: (roomCode: string, csrfToken: string) =>
    requestJson<{ ok: boolean }>(
      `/api/rooms/${encodeURIComponent(roomCode.toUpperCase())}/leave`,
      { method: 'POST' },
      csrfToken
    ),

  updateConfig: (roomCode: string, config: Partial<AuctionConfig>, csrfToken: string) =>
    requestJson<{ ok: boolean; config: AuctionConfig; snapshot: RoomStateSnapshot }>(
      `/api/rooms/${encodeURIComponent(roomCode.toUpperCase())}/config`,
      { method: 'PATCH', body: JSON.stringify(config) },
      csrfToken
    ),

  removeParticipant: (roomCode: string, franchiseId: FranchiseCode, csrfToken: string) =>
    requestJson<{ ok: boolean; snapshot: RoomStateSnapshot }>(
      `/api/rooms/${encodeURIComponent(roomCode.toUpperCase())}/participants/remove`,
      { method: 'POST', body: JSON.stringify({ franchiseId }) },
      csrfToken
    ),

  reassignParticipant: (
    roomCode: string,
    fromFranchiseId: FranchiseCode,
    toFranchiseId: FranchiseCode,
    csrfToken: string
  ) =>
    requestJson<{ ok: boolean; snapshot: RoomStateSnapshot }>(
      `/api/rooms/${encodeURIComponent(roomCode.toUpperCase())}/participants/reassign`,
      { method: 'POST', body: JSON.stringify({ fromFranchiseId, toFranchiseId }) },
      csrfToken
    ),

  placeBidHttp: (
    roomCode: string,
    payload: { amountPaise?: number; idempotencyKey: string },
    csrfToken: string
  ) =>
    requestJson<{ accepted: boolean; message: string; amountPaise?: number; snapshot?: RoomStateSnapshot }>(
      `/api/rooms/${encodeURIComponent(roomCode.toUpperCase())}/bid`,
      { method: 'POST', body: JSON.stringify(payload) },
      csrfToken
    ),

  adminActionHttp: (
    roomCode: string,
    payload: { action: string; playerId?: string; franchiseId?: FranchiseCode; reason?: string },
    csrfToken: string
  ) =>
    requestJson<{ ok: boolean; message: string; snapshot?: RoomStateSnapshot }>(
      `/api/rooms/${encodeURIComponent(roomCode.toUpperCase())}/admin/action`,
      { method: 'POST', body: JSON.stringify(payload) },
      csrfToken
    ),

  getRoomPlayers: (roomCode: string, params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return requestJson<{ roomCode: string; count: number; players: AuctionPlayerItem[] }>(
      `/api/rooms/${encodeURIComponent(roomCode.toUpperCase())}/players${qs}`
    );
  },

  getPlayerDetail: (playerId: string) =>
    requestJson<{ player: PlayerRecord }>(`/api/players/${encodeURIComponent(playerId)}`),

  getRoomSquads: (roomCode: string, franchiseId?: FranchiseCode) => {
    const qs = franchiseId ? `?franchiseId=${encodeURIComponent(franchiseId)}` : '';
    return requestJson<{
      roomCode: string;
      teams: RoomTeamState[];
      squads: Record<string, SquadMember[]>;
      totalMembers: number;
    }>(`/api/rooms/${encodeURIComponent(roomCode.toUpperCase())}/squads${qs}`);
  },

  getRoomTransactions: (roomCode: string) =>
    requestJson<{ roomCode: string; transactions: AuctionTransactionRecord[] }>(
      `/api/rooms/${encodeURIComponent(roomCode.toUpperCase())}/transactions`
    ),
};
