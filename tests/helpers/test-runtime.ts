import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { type Database } from 'sql.js';
import type { Env } from '../../worker/env';
import { AuctionRoomDO } from '../../worker/durable-objects/AuctionRoomDO';

class SqlJsPreparedStatement {
  private boundParams: unknown[] = [];

  constructor(
    private db: Database,
    private query: string
  ) {}

  bind(...values: unknown[]) {
    this.boundParams = values.map((v) => (v === undefined ? null : v));
    return this;
  }

  private execSelect(): Record<string, unknown>[] {
    const stmt = this.db.prepare(this.query);
    try {
      stmt.bind(this.boundParams as (string | number | null | Uint8Array)[]);
      const rows: Record<string, unknown>[] = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject() as Record<string, unknown>);
      }
      return rows;
    } finally {
      stmt.free();
    }
  }

  async first<T = Record<string, unknown>>(): Promise<T | null> {
    const rows = this.execSelect();
    return (rows[0] as T) ?? null;
  }

  async all<T = Record<string, unknown>>(): Promise<{ results: T[]; success: boolean }> {
    const rows = this.execSelect();
    return { results: rows as T[], success: true };
  }

  async run(): Promise<{ success: boolean; meta: { changes: number } }> {
    this.db.run(this.query, this.boundParams as (string | number | null | Uint8Array)[]);
    return { success: true, meta: { changes: this.db.getRowsModified() } };
  }
}

export class SqlJsD1Adapter {
  constructor(public rawDb: Database) {}

  prepare(query: string) {
    return new SqlJsPreparedStatement(this.rawDb, query);
  }

  async batch(statements: SqlJsPreparedStatement[]) {
    this.rawDb.run('BEGIN TRANSACTION');
    try {
      const results = [];
      for (const s of statements) {
        results.push(await s.run());
      }
      this.rawDb.run('COMMIT');
      return results;
    } catch (err) {
      this.rawDb.run('ROLLBACK');
      throw err;
    }
  }
}

export class MockDurableObjectStorage {
  private store = new Map<string, unknown>();
  public alarmAt: number | null = null;

  async get<T>(key: string): Promise<T | undefined> {
    return this.store.get(key) as T | undefined;
  }

  async put<T>(key: string, value: T): Promise<void> {
    this.store.set(key, structuredClone(value));
  }

  async delete(key: string): Promise<boolean> {
    return this.store.delete(key);
  }

  async getAlarm(): Promise<number | null> {
    return this.alarmAt;
  }

  async setAlarm(scheduledTime: number | Date): Promise<void> {
    this.alarmAt = scheduledTime instanceof Date ? scheduledTime.getTime() : scheduledTime;
  }

  async deleteAlarm(): Promise<void> {
    this.alarmAt = null;
  }
}

export class MockDurableObjectNamespace {
  private storages = new Map<string, MockDurableObjectStorage>();
  private instances = new Map<string, AuctionRoomDO>();
  private envRef!: Env;

  attachEnv(env: Env) {
    this.envRef = env;
  }

  idFromName(name: string): DurableObjectId {
    return { toString: () => name, name } as unknown as DurableObjectId;
  }

  get(id: DurableObjectId): DurableObjectStub {
    const key = id.toString();
    if (!this.storages.has(key)) {
      this.storages.set(key, new MockDurableObjectStorage());
    }
    if (!this.instances.has(key)) {
      const storage = this.storages.get(key)!;
      const ctx = {
        storage,
        waitUntil: (p: Promise<unknown>) => {
          void p;
        },
      } as unknown as DurableObjectState;
      this.instances.set(key, new AuctionRoomDO(ctx, this.envRef));
    }
    const inst = this.instances.get(key)!;
    return {
      fetch: (input: RequestInfo | URL, init?: RequestInit) => {
        const req = input instanceof Request ? input : new Request(input, init);
        return inst.fetch(req);
      },
    } as unknown as DurableObjectStub;
  }

  /**
   * Simulates a cold Cloudflare Durable Object restart (evicting all in-memory state
   * while preserving DO persistent storage and D1 database).
   */
  simulateColdRestart(roomCode: string) {
    this.instances.delete(roomCode.toUpperCase());
  }

  getInstance(roomCode: string): AuctionRoomDO | undefined {
    return this.instances.get(roomCode.toUpperCase());
  }
}

let cachedSqlJs: Awaited<ReturnType<typeof initSqlJs>> | null = null;
let cachedMigrationSql: string[] | null = null;

export async function createTestEnv(): Promise<{
  env: Env;
  doNamespace: MockDurableObjectNamespace;
  db: SqlJsD1Adapter;
}> {
  if (!cachedSqlJs) {
    cachedSqlJs = await initSqlJs();
  }
  if (!cachedMigrationSql) {
    const migDir = path.resolve(__dirname, '../../migrations');
    const files = fs
      .readdirSync(migDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();
    cachedMigrationSql = files.map((f) => fs.readFileSync(path.join(migDir, f), 'utf8'));
  }

  const rawDb = new cachedSqlJs.Database();
  for (const sql of cachedMigrationSql) {
    rawDb.exec(sql);
  }

  const db = new SqlJsD1Adapter(rawDb);
  const doNamespace = new MockDurableObjectNamespace();
  const env: Env = {
    DB: db as unknown as D1Database,
    AUCTION_ROOM: doNamespace as unknown as DurableObjectNamespace,
    SESSION_SECRET: 'test-secret-ipl-auction-arena-32-bytes-minimum',
    ENVIRONMENT: 'test',
  };
  doNamespace.attachEnv(env);
  return { env, doNamespace, db };
}

export function extractCookiePair(res: Response): string {
  const setCookie = res.headers.get('Set-Cookie') || '';
  return setCookie.split(';')[0];
}
