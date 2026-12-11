-- IPL Auction Arena — Normalized Relational Database Schema (Cloudflare D1 / SQLite)
-- All financial amounts are stored in exact INTEGER PAISE (1 Lakh INR = 10,000,000 paise, 1 Crore INR = 1,000,000,000 paise).
-- Never use floating-point columns for monetary calculations.

PRAGMA foreign_keys = ON;

-- 1. Seasons
CREATE TABLE IF NOT EXISTS seasons (
  season_id TEXT PRIMARY KEY,
  year INTEGER NOT NULL UNIQUE,
  name TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0,
  salary_cap_paise INTEGER NOT NULL,
  max_squad_size INTEGER NOT NULL DEFAULT 25,
  min_squad_size INTEGER NOT NULL DEFAULT 18,
  max_overseas INTEGER NOT NULL DEFAULT 8,
  auction_date TEXT NOT NULL,
  auction_venue TEXT NOT NULL,
  source_url TEXT NOT NULL,
  retention_source_url TEXT NOT NULL,
  player_list_source_url TEXT NOT NULL,
  last_verified_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2. Franchises
CREATE TABLE IF NOT EXISTS franchises (
  franchise_id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  short_name TEXT NOT NULL,
  primary_color TEXT NOT NULL,
  secondary_color TEXT NOT NULL,
  accent_color TEXT NOT NULL,
  home_venue TEXT NOT NULL,
  logo_url TEXT NOT NULL,
  titles TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Official season-specific starting purses & slot baselines per franchise
CREATE TABLE IF NOT EXISTS season_franchise_caps (
  season_id TEXT NOT NULL REFERENCES seasons(season_id) ON DELETE CASCADE,
  franchise_id TEXT NOT NULL REFERENCES franchises(franchise_id) ON DELETE CASCADE,
  retained_count INTEGER NOT NULL,
  retained_overseas_count INTEGER NOT NULL,
  spent_paise INTEGER NOT NULL,
  remaining_purse_paise INTEGER NOT NULL,
  available_slots INTEGER NOT NULL,
  available_overseas_slots INTEGER NOT NULL,
  source_url TEXT NOT NULL,
  last_verified_at TEXT NOT NULL,
  PRIMARY KEY (season_id, franchise_id)
);

-- 3. Players (Season-isolated official shortlisted auction pools)
CREATE TABLE IF NOT EXISTS players (
  player_id TEXT PRIMARY KEY,
  season_id TEXT NOT NULL REFERENCES seasons(season_id) ON DELETE CASCADE,
  auction_sequence INTEGER NOT NULL,
  set_no INTEGER NOT NULL,
  official_auction_set TEXT NOT NULL,
  full_name TEXT NOT NULL,
  country TEXT NOT NULL,
  nationality TEXT NOT NULL,
  country_flag TEXT NOT NULL,
  state_association TEXT,
  date_of_birth TEXT,
  age INTEGER,
  official_specialism TEXT NOT NULL,
  role TEXT NOT NULL,
  secondary_role TEXT,
  batting_hand TEXT NOT NULL,
  bowling_style TEXT,
  capped_status TEXT NOT NULL,
  overseas_status INTEGER NOT NULL CHECK (overseas_status IN (0, 1)),
  base_price_paise INTEGER NOT NULL CHECK (base_price_paise > 0),
  previous_team TEXT,
  test_caps INTEGER,
  odi_caps INTEGER,
  t20_caps INTEGER,
  ipl_matches INTEGER,
  prev_season_ipl_matches INTEGER,
  ipl_batting_innings INTEGER,
  ipl_runs INTEGER,
  ipl_average REAL,
  ipl_strike_rate REAL,
  ipl_highest_score TEXT,
  ipl_fifties INTEGER,
  ipl_hundreds INTEGER,
  ipl_fours INTEGER,
  ipl_sixes INTEGER,
  ipl_bowling_innings INTEGER,
  ipl_wickets INTEGER,
  ipl_economy REAL,
  ipl_bowling_average REAL,
  ipl_bowling_strike_rate REAL,
  ipl_best_bowling TEXT,
  ipl_four_wickets INTEGER,
  ipl_five_wickets INTEGER,
  stats_format TEXT,
  image_url TEXT,
  image_source TEXT NOT NULL DEFAULT 'default_humanized_avatar',
  source_urls TEXT NOT NULL DEFAULT '[]',
  last_verified_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (season_id, auction_sequence)
);

CREATE INDEX IF NOT EXISTS idx_players_season_seq ON players(season_id, auction_sequence);
CREATE INDEX IF NOT EXISTS idx_players_season_set ON players(season_id, official_auction_set);
CREATE INDEX IF NOT EXISTS idx_players_season_role ON players(season_id, role);
CREATE INDEX IF NOT EXISTS idx_players_season_name ON players(season_id, full_name);

-- 4. Retained Players (Official pre-auction franchise retentions per season)
CREATE TABLE IF NOT EXISTS retained_players (
  retained_id TEXT PRIMARY KEY,
  season_id TEXT NOT NULL REFERENCES seasons(season_id) ON DELETE CASCADE,
  franchise_id TEXT NOT NULL REFERENCES franchises(franchise_id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL,
  overseas_status INTEGER NOT NULL CHECK (overseas_status IN (0, 1)),
  is_traded INTEGER NOT NULL DEFAULT 0 CHECK (is_traded IN (0, 1)),
  retention_order INTEGER NOT NULL,
  source_url TEXT NOT NULL,
  last_verified_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_retained_season_franchise ON retained_players(season_id, franchise_id);

-- 5. Auction Rooms
CREATE TABLE IF NOT EXISTS auction_rooms (
  room_id TEXT PRIMARY KEY,
  room_code TEXT NOT NULL UNIQUE,
  season_id TEXT NOT NULL REFERENCES seasons(season_id),
  status TEXT NOT NULL DEFAULT 'LOBBY' CHECK (status IN ('LOBBY', 'LIVE', 'PAUSED', 'COMPLETED', 'CLOSED')),
  config_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  started_at TEXT,
  completed_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_rooms_code ON auction_rooms(room_code);
CREATE INDEX IF NOT EXISTS idx_rooms_status ON auction_rooms(status);

-- 6. Room Participants (Strictly anonymous role/franchise sessions — NO personal names, emails, or phones)
CREATE TABLE IF NOT EXISTS room_participants (
  participant_id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES auction_rooms(room_id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('ADMIN', 'TEAM_REP', 'SPECTATOR')),
  franchise_id TEXT REFERENCES franchises(franchise_id),
  session_token_hash TEXT NOT NULL UNIQUE,
  csrf_token TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'REMOVED', 'LEFT')),
  is_connected INTEGER NOT NULL DEFAULT 0,
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (
    (role = 'TEAM_REP' AND franchise_id IS NOT NULL) OR
    (role IN ('ADMIN', 'SPECTATOR') AND franchise_id IS NULL)
  )
);

-- Enforce at most ONE active representative per franchise per room
CREATE UNIQUE INDEX IF NOT EXISTS idx_room_unique_active_franchise
  ON room_participants(room_id, franchise_id)
  WHERE role = 'TEAM_REP' AND status = 'ACTIVE';

CREATE INDEX IF NOT EXISTS idx_participants_room ON room_participants(room_id, status);
CREATE INDEX IF NOT EXISTS idx_participants_token ON room_participants(session_token_hash);

-- 7. Room Teams (Room-isolated financial & squad state per franchise)
CREATE TABLE IF NOT EXISTS room_teams (
  room_id TEXT NOT NULL REFERENCES auction_rooms(room_id) ON DELETE CASCADE,
  franchise_id TEXT NOT NULL REFERENCES franchises(franchise_id),
  initial_purse_paise INTEGER NOT NULL CHECK (initial_purse_paise >= 0),
  spent_paise INTEGER NOT NULL DEFAULT 0 CHECK (spent_paise >= 0),
  remaining_purse_paise INTEGER NOT NULL CHECK (remaining_purse_paise >= 0),
  retained_count INTEGER NOT NULL DEFAULT 0,
  retained_overseas_count INTEGER NOT NULL DEFAULT 0,
  purchased_count INTEGER NOT NULL DEFAULT 0,
  purchased_overseas_count INTEGER NOT NULL DEFAULT 0,
  max_squad_size INTEGER NOT NULL DEFAULT 25,
  max_overseas INTEGER NOT NULL DEFAULT 8,
  is_bidding_restricted INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (room_id, franchise_id),
  CHECK (initial_purse_paise = spent_paise + remaining_purse_paise)
);

-- 8. Auctions (Live auction coordination metadata per room)
CREATE TABLE IF NOT EXISTS auctions (
  auction_id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL UNIQUE REFERENCES auction_rooms(room_id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'LOBBY' CHECK (status IN ('LOBBY', 'LIVE', 'PAUSED', 'COMPLETED', 'CLOSED')),
  current_auction_player_id TEXT,
  current_bid_paise INTEGER,
  current_highest_franchise_id TEXT REFERENCES franchises(franchise_id),
  countdown_ends_at INTEGER,
  paused_remaining_ms INTEGER,
  state_version INTEGER NOT NULL DEFAULT 1,
  last_event_seq INTEGER NOT NULL DEFAULT 0,
  started_at TEXT,
  ended_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 9. Auction Players (Room-specific status of every player in the pool)
CREATE TABLE IF NOT EXISTS auction_players (
  auction_player_id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES auction_rooms(room_id) ON DELETE CASCADE,
  player_id TEXT NOT NULL REFERENCES players(player_id),
  sequence_order INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACTIVE', 'SOLD', 'UNSOLD', 'SKIPPED')),
  sold_to_franchise_id TEXT REFERENCES franchises(franchise_id),
  sold_price_paise INTEGER,
  nominated_at TEXT,
  resolved_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (room_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_auction_players_room_seq ON auction_players(room_id, sequence_order);
CREATE INDEX IF NOT EXISTS idx_auction_players_room_status ON auction_players(room_id, status);

-- 10. Bids (Immutable serialized bid ledger with idempotency key)
CREATE TABLE IF NOT EXISTS bids (
  bid_id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES auction_rooms(room_id) ON DELETE CASCADE,
  auction_player_id TEXT NOT NULL REFERENCES auction_players(auction_player_id) ON DELETE CASCADE,
  player_id TEXT NOT NULL REFERENCES players(player_id),
  franchise_id TEXT NOT NULL REFERENCES franchises(franchise_id),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  idempotency_key TEXT NOT NULL,
  bid_seq INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACCEPTED' CHECK (status IN ('ACCEPTED', 'REVERTED')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (room_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_bids_room_player ON bids(room_id, auction_player_id, bid_seq);

-- 11. Team Squads (Room-isolated final & live squad entries: retained + auction purchases)
CREATE TABLE IF NOT EXISTS team_squads (
  squad_entry_id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES auction_rooms(room_id) ON DELETE CASCADE,
  franchise_id TEXT NOT NULL REFERENCES franchises(franchise_id),
  player_id TEXT REFERENCES players(player_id),
  retained_id TEXT REFERENCES retained_players(retained_id),
  player_name TEXT NOT NULL,
  role TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'India',
  overseas_status INTEGER NOT NULL CHECK (overseas_status IN (0, 1)),
  acquisition_type TEXT NOT NULL CHECK (acquisition_type IN ('RETAINED', 'AUCTION')),
  is_traded INTEGER NOT NULL DEFAULT 0,
  purchase_price_paise INTEGER,
  acquired_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (room_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_team_squads_room_franchise ON team_squads(room_id, franchise_id);

-- 12. Auction Transactions (Audit-grade SOLD, UNSOLD, SKIP, REOPEN, CORRECTION records)
CREATE TABLE IF NOT EXISTS auction_transactions (
  transaction_id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES auction_rooms(room_id) ON DELETE CASCADE,
  auction_player_id TEXT NOT NULL REFERENCES auction_players(auction_player_id) ON DELETE CASCADE,
  player_id TEXT NOT NULL REFERENCES players(player_id),
  transaction_type TEXT NOT NULL CHECK (transaction_type IN ('SOLD', 'UNSOLD', 'SKIPPED', 'REOPENED', 'CORRECTION_UNDO')),
  franchise_id TEXT REFERENCES franchises(franchise_id),
  amount_paise INTEGER,
  actor_role TEXT NOT NULL CHECK (actor_role IN ('ADMIN', 'SYSTEM')),
  reason TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_transactions_room ON auction_transactions(room_id, created_at);

-- 13. Room Events (Ordered audit & realtime recovery stream per room)
CREATE TABLE IF NOT EXISTS room_events (
  event_id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES auction_rooms(room_id) ON DELETE CASCADE,
  event_seq INTEGER NOT NULL,
  event_type TEXT NOT NULL,
  actor_label TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (room_id, event_seq)
);

CREATE INDEX IF NOT EXISTS idx_room_events_room_seq ON room_events(room_id, event_seq);
