# IPL AUCTION ARENA

A real-time, multiplayer IPL mock auction platform built on **React + TypeScript + Tailwind CSS**, **Cloudflare Workers**, **Cloudflare Durable Objects (WebSockets)**, and **Cloudflare D1 (SQLite)**.

Participants join from anywhere in the world using a private room code, select one of the **10 IPL franchises** as their complete public identity (zero personal-name registration), and bid live against each other while the room creator operates the authoritative **AUCTIONEER** gavel.

---

## Key Capabilities

- **Non-Negotiable Franchise Identity**: No personal names, emails, phone numbers, or usernames. Every participant's public identity across the lobby, live paddle, bid ticker, notifications, team dashboards, and final squad reveal is strictly their selected franchise (`CSK`, `MI`, `RCB`, `KKR`, `SRH`, `DC`, `RR`, `PBKS`, `GT`, `LSG`) or `AUCTIONEER` / `SPECTATOR`.
- **Three Enforced Roles**:
  - `AUCTIONEER` (Admin — room creator, does not occupy any franchise seat)
  - `TEAM_REP` (up to 10 unique franchise representatives, one per team per room)
  - `SPECTATOR` (read-only live broadcast viewer, toggleable by Admin)
- **Official Multi-Season Data**:
  - **TATA IPL 2027 (Default)**: Complete official **282-player** shortlisted auction pool (208 Indian, 74 Overseas; 12 Capped Indian, 64 Capped Overseas, 196 Uncapped Indian, 10 Uncapped Overseas; official sets `BA1`, `AL1`, `WK1`, `FA1`, `SP1`, `UBA1`... and official reserve prices) + official 184 retained players and exact ₹130 Cr team purses.
  - **TATA IPL 2026**: Complete official **369-player** shortlisted auction pool + official 173 retained players and ₹125 Cr team purses.
  - Verified IPL career batting & bowling statistics (sourced from Cricsheet 2008–2025 historical ball-by-ball records), strictly displaying `N/A` where unavailable — zero fabricated stats or players.
  - Adding future seasons requires only adding a season JSON/CSV seed without modifying application logic.
- **Server-Authoritative Real-Time Engine (`AuctionRoomDO`)**:
  - One Cloudflare Durable Object per auction room.
  - Strictly serialized bid processing queue guaranteeing deterministic ordering of simultaneous bids.
  - Idempotency key deduplication (in-memory + D1 `UNIQUE` constraint).
  - Server-authoritative countdown using absolute UTC deadlines (`countdownEndsAt`), DO `alarm()` tracking, pause/resume remaining time, and auto-extension on valid bids.
  - Exact 64-bit integer **paise** monetary math (`1 Lakh = 10,000,000 paise`, `1 Crore = 1,000,000,000 paise`) — zero floating-point drift.
- **Complete Broadcast UX**:
  - Stadium-inspired deep navy, charcoal, and auction-gold aesthetic with team colors.
  - Responsive desktop three-column broadcast stage + one-handed mobile paddle mode.
  - Web Audio synthesized auction sounds (paddle click, bid chime, warning ticks, SOLD fanfare, UNSOLD buzzer) with mute toggle.
  - Cinematic SOLD / UNSOLD overlays, Player Detail Modal, Searchable Player Pool Modal, Team Purse & Role Balance Dashboard, and Final Squad Reveal with **PDF**, **Transaction CSV**, and **JSON Summary** downloads.
  - Consistent humanized male cricket-player SVG avatar fallback + verified image manifest (`data/image_manifest.json`) — never displays broken images or blank frames.

---

## Architecture Overview

```text
Browser Clients (Admin + up to 10 Franchises + Spectators)
   │  HTTPS REST (/api/*) + WebSocket (/ws/:roomCode)
   │  Auth: Room-scoped HttpOnly HMAC-SHA256 Session Cookie + CSRF Token
   ▼
Cloudflare Worker (worker/index.ts)
   ├── Static React SPA Assets (env.ASSETS)
   ├── REST Routes (worker/routes/{rooms,players,auction}.ts)
   │     ├── Cryptographic room code generation
   │     ├── Room creation, joining, team selection & session restore
   │     ├── Player pool search/filter, team squads, CSV/JSON exports
   │     └── Rate limiting, Origin & CSRF verification
   ├── Cloudflare Durable Object (AuctionRoomDO — 1 instance per room)
   │     ├── WebSocket hub (heartbeat PING/PONG, reconnect catchup via eventSeq)
   │     ├── Serialized bid & admin command queue
   │     ├── Server-authoritative countdown & pause/resume
   │     ├── Persistent DO storage checkpoints (crash/cold-restart recovery)
   │     └── Transactional D1 writes BEFORE broadcasting state updates
   └── Cloudflare D1 (SQLite — Permanent Relational Storage)
         └── 14 normalized tables across migrations/0001..0004
```

### Consistency, Concurrency & Crash-Recovery Strategy

1. **Serialized Mutation Queue**: Every bid and admin mutation inside `AuctionRoomDO` runs inside an async promise chain (`this.enqueue(...)`), ensuring two simultaneous bids from different franchises are always ordered deterministically by server arrival without race conditions.
2. **Idempotency Keys**: Every bid carries a unique `idempotencyKey` checked both in DO memory and enforced by a `UNIQUE(room_id, idempotency_key)` constraint in D1 `bids`. Network retries never create duplicate bids.
3. **Persist-Before-Broadcast**: Every accepted bid, nomination, SOLD/UNSOLD transaction, result correction, or auction transition is committed to **D1** (and checkpointed in Durable Object persistent storage) *before* broadcasting `ROOM_SNAPSHOT` to connected WebSockets.
4. **Cold-Restart & Reconnection Recovery**: If the Durable Object evicts or restarts, `hydrateFromStorage()` restores active auction state directly from D1 + DO storage. Clients automatically reconnect with exponential backoff and send `SYNC_REQUEST` with `lastEventSeq` to recover any missed events cleanly.
5. **Audit Trail & Result Corrections**: Every significant action writes a structured record into `room_events`. Admin corrections (`CORRECT_RESULT`) require an explicit audit reason and atomically refund the franchise's purse, release the squad & overseas slot, mark the transaction `REVERSED`, and reopen the player.

---

## Database Schema (Cloudflare D1)

Defined in `migrations/0001_initial_schema.sql`:

1. `seasons` — Season metadata, cap in paise, squad & overseas limits, official source URLs.
2. `franchises` — Ten IPL franchises with colors, city, and logo URLs.
3. `season_franchise_caps` — Official per-season remaining purse & slot baseline for each franchise.
4. `players` — Normalized shortlisted auction pools per season, detailed primary/secondary roles, batting/bowling styles, verified IPL career stats (nullable, never fake zeroes), auction set/sequence, image metadata, and source provenance.
5. `retained_players` — Official retained & traded-in players per franchise per season.
6. `auction_rooms` — Room metadata, cryptographically random `room_code`, status (`LOBBY`/`LIVE`/`PAUSED`/`COMPLETED`/`CLOSED`), JSON config, and `state_version`.
7. `room_participants` — Secure room-scoped sessions (`token_hash` SHA-256), role (`ADMIN`/`TEAM_REP`/`SPECTATOR`), assigned `franchise_id` (unique per room), CSRF token, connection status.
8. `room_teams` — **Room-isolated** franchise purses (`starting_purse_paise`, `remaining_purse_paise`, `spent_paise`), squad counts, overseas counts, and bidding restrictions. Simultaneous rooms never share financial state.
9. `auctions` — Active auction state, current player on block, current highest bid & bidder, authoritative `countdown_ends_at`, pause remaining time, and pool progress counters.
10. `auction_players` — Per-room player status (`PENDING`/`ON_BLOCK`/`SOLD`/`UNSOLD`/`SKIPPED`), winning franchise, sold price, reopen count.
11. `bids` — Accepted bid log with `idempotency_key` and `event_seq`.
12. `team_squads` — Complete room-isolated squads (`RETAINED` + `AUCTION` purchases).
13. `auction_transactions` — Immutable financial ledger (`SOLD`/`UNSOLD`/`REVERSED`) with audit reasons.
14. `room_events` — Monotonically sequenced room event log (`event_seq`) powering live feed, timeline, and missed-event recovery.

---

## Project Structure

```text
├── data/                         # Generated & validated official JSON/CSV datasets + image_manifest.json
├── migrations/                   # Cloudflare D1 SQL schema (0001) & official seed migrations (0002–0004)
├── scripts/
│   ├── build-datasets.py         # Parses official IPL 2027 & 2026 sources + Cricsheet stats -> JSON/CSV/SQL
│   ├── validate-datasets.mjs     # Strict verification of counts, duplicates, purses, and schemas
│   └── data-sources/             # Official TATA IPL 2027 PDF, raw lists, and Cricsheet stat CSVs
├── shared/                       # Shared TypeScript contracts, paise money math, constants, Zod schemas
├── worker/                       # Cloudflare Worker backend + AuctionRoomDO Durable Object
│   ├── durable-objects/          # AuctionRoomDO.ts (WebSocket hub, serialized bidding, timer, recovery)
│   ├── routes/                   # rooms.ts, players.ts, auction.ts
│   ├── auth.ts                   # Room codes, HMAC-SHA256 HttpOnly cookies, CSRF, rate limiting
│   ├── db.ts                     # Parameterized D1 queries & RoomStateSnapshot hydration
│   └── index.ts                  # Worker fetch router + SPA static asset fallback
├── src/                          # React + TypeScript + Tailwind CSS frontend
│   ├── components/               # LobbyView, LiveAuctionView, FinalSquadRevealView, Modals, Portraits
│   ├── hooks/                    # useAuctionSocket.ts (reconnect + heartbeat + clock sync)
│   ├── lib/                      # api.ts, sound.ts, exportPdf.ts
│   └── pages/                    # LandingPage, CreateRoomPage, JoinRoomPage, RoomShellPage
├── tests/                        # Automated Vitest unit & full-stack integration suite (30 scenarios)
├── wrangler.toml                 # Cloudflare Workers, D1, Durable Objects, Assets & optional R2 config
└── package.json
```

---

## Prerequisites

- **Node.js 20+** (Wrangler v4 requires Node 20+)
- **npm 10+**
- **Python 3.9+** (only needed if regenerating datasets from `scripts/data-sources/`)
- **Cloudflare account** (only needed for production deployment; local development runs completely offline via Wrangler's local D1 & Durable Objects simulator)

---

## Local Setup & Development

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Local Session Secret

Copy the example local dev environment file:

```bash
cp .dev.vars.example .dev.vars
```

Edit `.dev.vars` and set a strong random `SESSION_SECRET` (at least 32 characters):

```bash
SESSION_SECRET="replace-with-a-64-char-random-hex-secret"
```

### 3. Validate Datasets (Optional — Already Built)

```bash
npm run data:validate
```

To rebuild all JSON, CSV, `data/image_manifest.json`, and SQL seed migrations from `scripts/data-sources/`:

```bash
npm run data:build && npm run data:validate
```

### 4. Apply D1 Database Migrations Locally

```bash
npm run db:migrate:local
```

This creates the local SQLite D1 database and seeds TATA IPL 2027 (282 shortlisted players + 184 retained players), TATA IPL 2026 (369 shortlisted players + 173 retained players), and all 10 IPL franchises.

### 5. Run Automated Tests

```bash
npm test
```

This runs the unit test suite (`tests/unit.rules.test.ts`) and full end-to-end integration test suite (`tests/integration.auction.test.ts`) against an in-memory SQLite instance running all 4 real D1 migrations, the real Worker HTTP router, and the real `AuctionRoomDO` Durable Object, covering all 30 acceptance and security scenarios (including simultaneous bids, purse/overseas/squad limits, cold restart recovery, cross-room isolation, unauthorized API rejection, CSV export, and browser session refresh).

### 6. Build & Run Locally

Build the frontend bundle and type-check the Worker:

```bash
npm run build
```

Run the full-stack local Cloudflare Worker + D1 + Durable Objects server:

```bash
npx wrangler dev --local --port 8787
```

Open **http://127.0.0.1:8787** in your browser. Open additional incognito/private browser windows or different browsers to join the same room as different IPL franchises (`CSK`, `MI`, `RCB`, etc.) and test live multiplayer bidding!

*(For frontend hot-reload during UI development, you can also run `npm run dev:client` on port 5173 while `wrangler dev` runs on port 8787 — Vite proxies `/api/*` and `/ws/*` to port 8787 automatically.)*

---

## Cloudflare Production Deployment Guide

Follow these exact commands to deploy **IPL AUCTION ARENA** to Cloudflare Workers with D1 and Durable Objects.

### 1. Authenticate Wrangler

```bash
npx wrangler login
```

Verify your active Cloudflare account:

```bash
npx wrangler whoami
```

### 2. Create the Production D1 Database

```bash
npx wrangler d1 create ipl-auction-arena-db
```

Wrangler outputs a `database_id` UUID. Open `wrangler.toml` and replace `REPLACE_WITH_YOUR_D1_DATABASE_ID` with the returned `database_id`:

```toml
[[d1_databases]]
binding = "DB"
database_name = "ipl-auction-arena-db"
database_id = "<YOUR_PRODUCTION_D1_DATABASE_ID>"
migrations_dir = "migrations"
```

### 3. Apply Migrations & Official IPL Seed Data to Production D1

```bash
npm run db:migrate:remote
```

*(Runs `wrangler d1 migrations apply ipl-auction-arena-db --remote` across `0001_initial_schema.sql` through `0004_seed_players_2026.sql`.)*

### 4. (Optional) Create an R2 Bucket for Custom Media & Reports

If you wish to self-host player portraits, team crests, or archived PDF reports on Cloudflare R2:

```bash
npx wrangler r2 bucket create ipl-auction-arena-assets
```

Then uncomment the `[[r2_buckets]]` block in `wrangler.toml`:

```toml
[[r2_buckets]]
binding = "ASSETS_BUCKET"
bucket_name = "ipl-auction-arena-assets"
```

### 5. Configure Production Secrets

Generate a cryptographically random 64-character secret and upload it securely via Wrangler (never commit secrets to `wrangler.toml` or git):

```bash
openssl rand -hex 32
npx wrangler secret put SESSION_SECRET
```

Paste the generated hex string when prompted.

### 6. Durable Objects Configuration

`wrangler.toml` is already configured with the `AUCTION_ROOM` Durable Object binding and SQLite-backed `new_sqlite_classes = ["AuctionRoomDO"]` migration (compatible with Cloudflare Workers Free & Paid plans):

```toml
[[durable_objects.bindings]]
name = "AUCTION_ROOM"
class_name = "AuctionRoomDO"

[[migrations]]
tag = "v1"
new_sqlite_classes = ["AuctionRoomDO"]
```

### 7. Build & Deploy to Cloudflare

```bash
npm run deploy
```

*(Executes `npm run build && npx wrangler deploy`, publishing both the Vite production static bundle and the Worker + Durable Object script to `https://ipl-auction-arena.<your-subdomain>.workers.dev` or your configured custom domain.)*

### 8. Verify Production Deployment

Replace `<YOUR_DEPLOYED_URL>` with your live Workers URL:

```bash
# 1. Verify health & D1 connectivity
curl -sS https://<YOUR_DEPLOYED_URL>/api/health

# 2. Verify TATA IPL 2027 & 2026 seasons + 10 franchises loaded from remote D1
curl -sS https://<YOUR_DEPLOYED_URL>/api/seasons

# 3. Verify 282 official IPL 2027 shortlisted players exist
curl -sS "https://<YOUR_DEPLOYED_URL>/api/seasons/ipl-2027/players?limit=5"
```

Then open `https://<YOUR_DEPLOYED_URL>` in two separate browsers/devices:
1. Click **CREATE AUCTION ROOM** in Browser A -> verify room code & `AUCTIONEER` identity + WebSocket `Connected`.
2. Open the invite link `/join/<ROOM_CODE>` in Browser B -> select `CSK` -> verify Browser A lobby updates immediately in real time without refreshing.
3. Click **START LIVE AUCTION** -> raise the `CSK` paddle -> declare `SOLD` -> reload both browsers to confirm `HttpOnly` cookie session restoration and persistent D1 state.

---

## Security Guarantees

- **HttpOnly, SameSite=Lax, Secure (in HTTPS) Cookies**: Signed with HMAC-SHA256 (`SESSION_SECRET`) and verified against SHA-256 token hashes stored in D1 `room_participants`.
- **Room-Scoped Isolation**: Sessions are strictly bound to a single `room_id`; a session from Room A cannot access, bid in, or mutate Room B.
- **CSRF & Origin Protection**: Every state-changing REST endpoint validates both the request `Origin` header and the per-session `X-CSRF-Token` header.
- **Zero Client Trust**: Financial amounts, bid increments, team ownership, purse sufficiency, squad & overseas slot limits, and admin privileges are validated exclusively on the server.
- **Rate Limiting**: In-isolate sliding window rate limiting guards room creation, room joining, and rapid bid spamming.

---

## Official Data Provenance

- **TATA IPL 2027 Auction Pool & Retentions**: Official BCCI/IPL 2027 Player Auction List (282 shortlisted players, released December 3, 2026) and official TATA IPL 2027 Player Retentions (`iplt20.com`).
- **TATA IPL 2026 Auction Pool & Retentions**: Official TATA IPL 2026 Player Auction List (369 shortlisted players) and official TATA IPL 2026 Player Retentions (`iplt20.com`).
- **Career IPL Statistics**: Derived from Cricsheet historical IPL match data (2008–2025). Any player without verified IPL appearances displays `N/A` rather than fabricated numbers.
