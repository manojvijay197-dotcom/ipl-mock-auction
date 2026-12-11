import type { Env } from './env';
import type { FranchiseCode, ParticipantRole, SessionIdentity } from '../shared/types';

const COOKIE_PREFIX = 'ipl_arena_room_';
const DEFAULT_DEV_SECRET = 'dev-local-ipl-auction-arena-secret-change-in-production-32bytes';

function getSecret(env: Env): string {
  return env.SESSION_SECRET || DEFAULT_DEV_SECRET;
}

export function getRoomCookieName(roomCode: string): string {
  return `${COOKIE_PREFIX}${roomCode.toUpperCase().replace(/[^A-Z0-9]/g, '')}`;
}

export function randomHex(bytes = 32): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function generateId(prefix: string): string {
  return `${prefix}_${randomHex(12)}`;
}

/**
 * Cryptographically secure room code, e.g. "IPL27X9K" or "IPL26M4P"
 */
export function generateRoomCode(seasonYear: number): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // omits confusing 0/O/1/I
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  let suffix = '';
  for (let i = 0; i < bytes.length; i++) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  const yr = String(seasonYear).slice(-2);
  return `IPL${yr}${suffix}`;
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function hmacSign(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function createSignedCookieValue(
  roomCode: string,
  rawToken: string,
  env: Env
): Promise<string> {
  const payload = `${roomCode.toUpperCase()}.${rawToken}`;
  const sig = await hmacSign(payload, getSecret(env));
  return `${payload}.${sig}`;
}

export async function verifySignedCookieValue(
  cookieValue: string,
  expectedRoomCode: string,
  env: Env
): Promise<string | null> {
  const parts = cookieValue.split('.');
  if (parts.length !== 3) return null;
  const [code, rawToken, sig] = parts;
  if (code !== expectedRoomCode.toUpperCase() || rawToken.length < 32) return null;
  const expectedSig = await hmacSign(`${code}.${rawToken}`, getSecret(env));
  if (!timingSafeEqual(sig, expectedSig)) return null;
  return rawToken;
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

export function buildSetSessionCookieHeader(
  roomCode: string,
  signedValue: string,
  requestUrl: string,
  env: Env
): string {
  const name = getRoomCookieName(roomCode);
  const isHttps = requestUrl.startsWith('https://') || env.ENVIRONMENT === 'production';
  const attrs = [
    `${name}=${encodeURIComponent(signedValue)}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    'Max-Age=604800', // 7 days
  ];
  if (isHttps && !requestUrl.includes('127.0.0.1') && !requestUrl.includes('localhost')) {
    attrs.push('Secure');
  }
  return attrs.join('; ');
}

export function buildClearSessionCookieHeader(roomCode: string): string {
  const name = getRoomCookieName(roomCode);
  return `${name}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`;
}

export function getDisplayLabel(role: ParticipantRole, franchiseId: FranchiseCode | null): string {
  if (role === 'ADMIN') return 'AUCTIONEER';
  if (role === 'TEAM_REP' && franchiseId) return franchiseId;
  return 'SPECTATOR';
}

/**
 * Validates room-scoped HttpOnly session cookie against Cloudflare D1.
 * Guarantees strict room-level isolation: a cookie from Room A can NEVER authenticate Room B.
 */
export async function resolveRoomSession(
  request: Request,
  roomCode: string,
  env: Env
): Promise<SessionIdentity | null> {
  const normalizedCode = roomCode.toUpperCase();
  const cookies = parseCookies(request.headers.get('Cookie'));
  const rawCookie = cookies[getRoomCookieName(normalizedCode)];
  if (!rawCookie) return null;

  const rawToken = await verifySignedCookieValue(rawCookie, normalizedCode, env);
  if (!rawToken) return null;

  const tokenHash = await sha256Hex(rawToken);
  const row = await env.DB.prepare(
    `SELECT p.participant_id, p.room_id, r.room_code, p.role, p.franchise_id, p.csrf_token, p.status
     FROM room_participants p
     JOIN auction_rooms r ON r.room_id = p.room_id
     WHERE p.session_token_hash = ? AND r.room_code = ? AND p.status = 'ACTIVE'`
  )
    .bind(tokenHash, normalizedCode)
    .first<{
      participant_id: string;
      room_id: string;
      room_code: string;
      role: ParticipantRole;
      franchise_id: FranchiseCode | null;
      csrf_token: string;
      status: string;
    }>();

  if (!row) return null;

  return {
    participantId: row.participant_id,
    roomId: row.room_id,
    roomCode: row.room_code,
    role: row.role,
    franchiseId: row.franchise_id,
    displayLabel: getDisplayLabel(row.role, row.franchise_id),
    csrfToken: row.csrf_token,
  };
}

/**
 * Verify CSRF token & Origin on mutating authenticated requests.
 */
export function verifyCsrf(request: Request, session: SessionIdentity): boolean {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  const headerToken = request.headers.get('X-CSRF-Token');
  if (!headerToken || !timingSafeEqual(headerToken, session.csrfToken)) {
    return false;
  }
  const origin = request.headers.get('Origin');
  if (origin) {
    try {
      const reqHost = new URL(request.url).host;
      const originHost = new URL(origin).host;
      // Allow Vite dev proxy (5173 -> 8787) in local development
      const isLocalDev =
        (reqHost.startsWith('127.0.0.1') || reqHost.startsWith('localhost')) &&
        (originHost.startsWith('127.0.0.1') || originHost.startsWith('localhost'));
      if (reqHost !== originHost && !isLocalDev) {
        return false;
      }
    } catch {
      return false;
    }
  }
  return true;
}

/**
 * Simple sliding-window in-isolate rate limiter (complemented by DO bid throttling).
 */
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (!entry || now >= entry.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) {
    return false;
  }
  entry.count += 1;
  return true;
}

export function resetRateLimitsForTests(): void {
  rateBuckets.clear();
}
