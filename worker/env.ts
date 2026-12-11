export interface Env {
  DB: D1Database;
  AUCTION_ROOM: DurableObjectNamespace;
  ASSETS?: Fetcher;
  MEDIA_BUCKET?: R2Bucket;
  SESSION_SECRET?: string;
  ENVIRONMENT?: string;
}
