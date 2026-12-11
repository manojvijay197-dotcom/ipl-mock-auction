import type {
  AuctionConfig,
  AuctionPlayerItem,
  AuctionStatsSummary,
  AuctionTransactionRecord,
  BidEntry,
  FranchiseCode,
  FranchiseInfo,
  PlayerRecord,
  RoomEventRecord,
  RoomStateSnapshot,
  RoomStatus,
  RoomTeamState,
  SeasonInfo,
  SquadMember,
} from '../shared/types';
import { FRANCHISE_CODES, FRANCHISE_MAP } from '../shared/constants';
import { getRequiredNextBidPaise } from '../shared/money';
import { generateId } from './auth';

export function mapPlayerRow(row: Record<string, unknown>): PlayerRecord {
  let sourceUrls: string[] = [];
  try {
    sourceUrls = JSON.parse(String(row.source_urls || '[]'));
  } catch {
    sourceUrls = [];
  }
  return {
    playerId: String(row.player_id),
    seasonId: String(row.season_id),
    auctionSequence: Number(row.auction_sequence),
    setNo: Number(row.set_no),
    officialAuctionSet: String(row.official_auction_set),
    fullName: String(row.full_name),
    country: String(row.country),
    nationality: String(row.nationality),
    countryFlag: String(row.country_flag),
    stateAssociation: row.state_association ? String(row.state_association) : null,
    dateOfBirth: row.date_of_birth ? String(row.date_of_birth) : null,
    age: row.age !== null && row.age !== undefined ? Number(row.age) : null,
    officialSpecialism: String(row.official_specialism),
    role: String(row.role),
    secondaryRole: row.secondary_role ? String(row.secondary_role) : null,
    battingHand: String(row.batting_hand),
    bowlingStyle: row.bowling_style ? String(row.bowling_style) : null,
    cappedStatus: String(row.capped_status),
    overseasStatus: Number(row.overseas_status) === 1 ? 1 : 0,
    basePricePaise: Number(row.base_price_paise),
    previousTeam: row.previous_team ? String(row.previous_team) : null,
    testCaps: row.test_caps !== null && row.test_caps !== undefined ? Number(row.test_caps) : null,
    odiCaps: row.odi_caps !== null && row.odi_caps !== undefined ? Number(row.odi_caps) : null,
    t20Caps: row.t20_caps !== null && row.t20_caps !== undefined ? Number(row.t20_caps) : null,
    iplMatches: row.ipl_matches !== null && row.ipl_matches !== undefined ? Number(row.ipl_matches) : null,
    prevSeasonIplMatches:
      row.prev_season_ipl_matches !== null && row.prev_season_ipl_matches !== undefined
        ? Number(row.prev_season_ipl_matches)
        : null,
    iplBattingInnings:
      row.ipl_batting_innings !== null && row.ipl_batting_innings !== undefined
        ? Number(row.ipl_batting_innings)
        : null,
    iplRuns: row.ipl_runs !== null && row.ipl_runs !== undefined ? Number(row.ipl_runs) : null,
    iplAverage: row.ipl_average !== null && row.ipl_average !== undefined ? Number(row.ipl_average) : null,
    iplStrikeRate:
      row.ipl_strike_rate !== null && row.ipl_strike_rate !== undefined ? Number(row.ipl_strike_rate) : null,
    iplHighestScore: row.ipl_highest_score ? String(row.ipl_highest_score) : null,
    iplFifties: row.ipl_fifties !== null && row.ipl_fifties !== undefined ? Number(row.ipl_fifties) : null,
    iplHundreds: row.ipl_hundreds !== null && row.ipl_hundreds !== undefined ? Number(row.ipl_hundreds) : null,
    iplFours: row.ipl_fours !== null && row.ipl_fours !== undefined ? Number(row.ipl_fours) : null,
    iplSixes: row.ipl_sixes !== null && row.ipl_sixes !== undefined ? Number(row.ipl_sixes) : null,
    iplBowlingInnings:
      row.ipl_bowling_innings !== null && row.ipl_bowling_innings !== undefined
        ? Number(row.ipl_bowling_innings)
        : null,
    iplWickets: row.ipl_wickets !== null && row.ipl_wickets !== undefined ? Number(row.ipl_wickets) : null,
    iplEconomy: row.ipl_economy !== null && row.ipl_economy !== undefined ? Number(row.ipl_economy) : null,
    iplBowlingAverage:
      row.ipl_bowling_average !== null && row.ipl_bowling_average !== undefined
        ? Number(row.ipl_bowling_average)
        : null,
    iplBowlingStrikeRate:
      row.ipl_bowling_strike_rate !== null && row.ipl_bowling_strike_rate !== undefined
        ? Number(row.ipl_bowling_strike_rate)
        : null,
    iplBestBowling: row.ipl_best_bowling ? String(row.ipl_best_bowling) : null,
    iplFourWickets:
      row.ipl_four_wickets !== null && row.ipl_four_wickets !== undefined ? Number(row.ipl_four_wickets) : null,
    iplFiveWickets:
      row.ipl_five_wickets !== null && row.ipl_five_wickets !== undefined ? Number(row.ipl_five_wickets) : null,
    statsFormat: row.stats_format ? String(row.stats_format) : null,
    imageUrl: row.image_url ? String(row.image_url) : null,
    imageSource: String(row.image_source || 'default_humanized_avatar'),
    sourceUrls,
    lastVerifiedAt: String(row.last_verified_at),
  };
}

export function mapSeasonRow(row: Record<string, unknown>): SeasonInfo {
  return {
    seasonId: String(row.season_id),
    year: Number(row.year),
    name: String(row.name),
    isDefault: Number(row.is_default) === 1,
    salaryCapPaise: Number(row.salary_cap_paise),
    maxSquadSize: Number(row.max_squad_size),
    minSquadSize: Number(row.min_squad_size),
    maxOverseas: Number(row.max_overseas),
    auctionDate: String(row.auction_date),
    auctionVenue: String(row.auction_venue),
    sourceUrl: String(row.source_url),
    retentionSourceUrl: String(row.retention_source_url),
    playerListSourceUrl: String(row.player_list_source_url),
    lastVerifiedAt: String(row.last_verified_at),
    playerCount: row.player_count !== undefined ? Number(row.player_count) : undefined,
    retainedCount: row.retained_count !== undefined ? Number(row.retained_count) : undefined,
  };
}

export async function listSeasons(db: D1Database): Promise<SeasonInfo[]> {
  const { results } = await db
    .prepare(
      `SELECT s.*,
        (SELECT COUNT(*) FROM players p WHERE p.season_id = s.season_id) AS player_count,
        (SELECT COUNT(*) FROM retained_players rp WHERE rp.season_id = s.season_id) AS retained_count
       FROM seasons s
       ORDER BY s.year DESC`
    )
    .all<Record<string, unknown>>();
  return (results || []).map(mapSeasonRow);
}

export async function getSeasonById(db: D1Database, seasonId: string): Promise<SeasonInfo | null> {
  const row = await db
    .prepare(
      `SELECT s.*,
        (SELECT COUNT(*) FROM players p WHERE p.season_id = s.season_id) AS player_count,
        (SELECT COUNT(*) FROM retained_players rp WHERE rp.season_id = s.season_id) AS retained_count
       FROM seasons s
       WHERE s.season_id = ?`
    )
    .bind(seasonId)
    .first<Record<string, unknown>>();
  return row ? mapSeasonRow(row) : null;
}

export async function listFranchises(db: D1Database): Promise<FranchiseInfo[]> {
  const { results } = await db.prepare('SELECT * FROM franchises').all<Record<string, unknown>>();
  if (!results || results.length === 0) {
    return FRANCHISE_CODES.map((c) => FRANCHISE_MAP[c]);
  }
  const byCode = new Map<string, FranchiseInfo>();
  for (const r of results) {
    const code = String(r.code) as FranchiseCode;
    byCode.set(code, {
      franchiseId: code,
      code,
      name: String(r.name),
      shortName: String(r.short_name),
      primaryColor: String(r.primary_color),
      secondaryColor: String(r.secondary_color),
      accentColor: String(r.accent_color),
      homeVenue: String(r.home_venue),
      logoUrl: String(r.logo_url),
      titles: String(r.titles || ''),
    });
  }
  return FRANCHISE_CODES.map((c) => byCode.get(c) || FRANCHISE_MAP[c]);
}

export async function recordRoomEvent(
  db: D1Database,
  roomId: string,
  eventSeq: number,
  eventType: RoomEventRecord['eventType'],
  actorLabel: string,
  message: string,
  payload: Record<string, unknown> = {}
): Promise<RoomEventRecord> {
  const eventId = generateId('evt');
  const createdAt = new Date().toISOString();
  const payloadWithMessage = { ...payload, message };

  await db
    .prepare(
      `INSERT INTO room_events (event_id, room_id, event_seq, event_type, actor_label, payload_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(eventId, roomId, eventSeq, eventType, actorLabel, JSON.stringify(payloadWithMessage), createdAt)
    .run();

  return {
    eventId,
    eventSeq,
    eventType,
    actorLabel,
    message,
    payload,
    createdAt,
  };
}

export async function nextRoomEventSeq(db: D1Database, roomId: string): Promise<number> {
  const row = await db
    .prepare('SELECT COALESCE(MAX(event_seq), 0) AS max_seq FROM room_events WHERE room_id = ?')
    .bind(roomId)
    .first<{ max_seq: number }>();
  return Number(row?.max_seq || 0) + 1;
}

export async function getRoomByCode(db: D1Database, roomCode: string) {
  return db
    .prepare('SELECT * FROM auction_rooms WHERE room_code = ?')
    .bind(roomCode.toUpperCase())
    .first<{
      room_id: string;
      room_code: string;
      season_id: string;
      status: RoomStatus;
      config_json: string;
      created_at: string;
      started_at: string | null;
      completed_at: string | null;
      updated_at: string;
    }>();
}

export async function buildRoomSnapshotFromDb(
  db: D1Database,
  roomCode: string,
  livePresence?: {
    adminConnected: boolean;
    connectedFranchises: Set<FranchiseCode>;
    spectatorCount: number;
  }
): Promise<RoomStateSnapshot | null> {
  const room = await getRoomByCode(db, roomCode);
  if (!room) return null;

  const season = await getSeasonById(db, room.season_id);
  if (!season) return null;

  const config = JSON.parse(room.config_json) as AuctionConfig;

  const auction = await db
    .prepare('SELECT * FROM auctions WHERE room_id = ?')
    .bind(room.room_id)
    .first<{
      auction_id: string;
      status: RoomStatus;
      current_auction_player_id: string | null;
      current_bid_paise: number | null;
      current_highest_franchise_id: FranchiseCode | null;
      countdown_ends_at: number | null;
      paused_remaining_ms: number | null;
      state_version: number;
      last_event_seq: number;
    }>();

  const franchises = await listFranchises(db);
  const franchiseByCode = new Map(franchises.map((f) => [f.code, f]));

  const [teamsRes, participantsRes, poolStatsRes, eventsRes, txRes] = await Promise.all([
    db
      .prepare('SELECT * FROM room_teams WHERE room_id = ?')
      .bind(room.room_id)
      .all<Record<string, unknown>>(),
    db
      .prepare("SELECT role, franchise_id, is_connected FROM room_participants WHERE room_id = ? AND status = 'ACTIVE'")
      .bind(room.room_id)
      .all<{ role: string; franchise_id: FranchiseCode | null; is_connected: number }>(),
    db
      .prepare('SELECT status, COUNT(*) AS cnt FROM auction_players WHERE room_id = ? GROUP BY status')
      .bind(room.room_id)
      .all<{ status: string; cnt: number }>(),
    db
      .prepare(
        `SELECT * FROM room_events WHERE room_id = ? ORDER BY event_seq DESC LIMIT 40`
      )
      .bind(room.room_id)
      .all<Record<string, unknown>>(),
    db
      .prepare(
        `SELECT t.transaction_id, t.auction_player_id, t.player_id, t.transaction_type,
                t.franchise_id, t.amount_paise, t.actor_role, t.reason, t.created_at,
                p.full_name, p.role, p.country, p.overseas_status, p.official_auction_set, p.base_price_paise
         FROM auction_transactions t
         JOIN players p ON p.player_id = t.player_id
         WHERE t.room_id = ?
         ORDER BY t.created_at DESC
         LIMIT 50`
      )
      .bind(room.room_id)
      .all<Record<string, unknown>>(),
  ]);

  const occupiedFranchises = new Set<FranchiseCode>();
  const dbConnectedFranchises = new Set<FranchiseCode>();
  let dbAdminConnected = false;
  let dbSpectators = 0;

  for (const p of participantsRes.results || []) {
    if (p.role === 'TEAM_REP' && p.franchise_id) {
      occupiedFranchises.add(p.franchise_id);
      if (p.is_connected === 1) dbConnectedFranchises.add(p.franchise_id);
    } else if (p.role === 'ADMIN' && p.is_connected === 1) {
      dbAdminConnected = true;
    } else if (p.role === 'SPECTATOR' && p.is_connected === 1) {
      dbSpectators += 1;
    }
  }

  const connectedFranchises = livePresence ? livePresence.connectedFranchises : dbConnectedFranchises;
  const adminConnected = livePresence ? livePresence.adminConnected : dbAdminConnected;
  const spectatorCount = livePresence ? livePresence.spectatorCount : dbSpectators;

  const teamRowsByCode = new Map<FranchiseCode, Record<string, unknown>>();
  for (const row of teamsRes.results || []) {
    teamRowsByCode.set(String(row.franchise_id) as FranchiseCode, row);
  }

  const teams: RoomTeamState[] = FRANCHISE_CODES.map((code) => {
    const r = teamRowsByCode.get(code);
    const retainedCount = Number(r?.retained_count || 0);
    const retainedOverseasCount = Number(r?.retained_overseas_count || 0);
    const purchasedCount = Number(r?.purchased_count || 0);
    const purchasedOverseasCount = Number(r?.purchased_overseas_count || 0);
    const maxSquadSize = Number(r?.max_squad_size || config.maxSquadSize);
    const maxOverseas = Number(r?.max_overseas || config.maxOverseas);
    const totalSquadCount = retainedCount + purchasedCount;
    const totalOverseasCount = retainedOverseasCount + purchasedOverseasCount;

    return {
      franchiseId: code,
      franchise: franchiseByCode.get(code) || FRANCHISE_MAP[code],
      initialPursePaise: Number(r?.initial_purse_paise || 0),
      spentPaise: Number(r?.spent_paise || 0),
      remainingPursePaise: Number(r?.remaining_purse_paise || 0),
      retainedCount,
      retainedOverseasCount,
      purchasedCount,
      purchasedOverseasCount,
      totalSquadCount,
      totalOverseasCount,
      availableSlots: Math.max(0, maxSquadSize - totalSquadCount),
      availableOverseasSlots: Math.max(0, maxOverseas - totalOverseasCount),
      maxSquadSize,
      maxOverseas,
      isOccupied: occupiedFranchises.has(code),
      isConnected: connectedFranchises.has(code),
      isBiddingRestricted: Number(r?.is_bidding_restricted || 0) === 1,
    };
  });

  // Current active player & bids
  let currentPlayer: AuctionPlayerItem | null = null;
  let currentPlayerBids: BidEntry[] = [];
  if (auction?.current_auction_player_id) {
    const apRow = await db
      .prepare(
        `SELECT ap.auction_player_id, ap.player_id, ap.sequence_order, ap.status AS ap_status,
                ap.sold_to_franchise_id, ap.sold_price_paise, p.*
         FROM auction_players ap
         JOIN players p ON p.player_id = ap.player_id
         WHERE ap.auction_player_id = ? AND ap.room_id = ?`
      )
      .bind(auction.current_auction_player_id, room.room_id)
      .first<Record<string, unknown>>();

    if (apRow) {
      currentPlayer = {
        auctionPlayerId: String(apRow.auction_player_id),
        playerId: String(apRow.player_id),
        sequenceOrder: Number(apRow.sequence_order),
        status: String(apRow.ap_status) as AuctionPlayerItem['status'],
        soldToFranchiseId: apRow.sold_to_franchise_id
          ? (String(apRow.sold_to_franchise_id) as FranchiseCode)
          : null,
        soldPricePaise:
          apRow.sold_price_paise !== null && apRow.sold_price_paise !== undefined
            ? Number(apRow.sold_price_paise)
            : null,
        player: mapPlayerRow(apRow),
      };

      const bidsRes = await db
        .prepare(
          `SELECT bid_id, auction_player_id, player_id, franchise_id, amount_paise, bid_seq, created_at
           FROM bids
           WHERE room_id = ? AND auction_player_id = ? AND status = 'ACCEPTED'
           ORDER BY bid_seq DESC
           LIMIT 30`
        )
        .bind(room.room_id, auction.current_auction_player_id)
        .all<Record<string, unknown>>();

      currentPlayerBids = (bidsRes.results || []).map((b) => ({
        bidId: String(b.bid_id),
        auctionPlayerId: String(b.auction_player_id),
        playerId: String(b.player_id),
        franchiseId: String(b.franchise_id) as FranchiseCode,
        amountPaise: Number(b.amount_paise),
        bidSeq: Number(b.bid_seq),
        createdAt: String(b.created_at),
      }));
    }
  }

  // Stats aggregation
  const counts: Record<string, number> = { PENDING: 0, ACTIVE: 0, SOLD: 0, UNSOLD: 0, SKIPPED: 0 };
  for (const row of poolStatsRes.results || []) {
    counts[row.status] = Number(row.cnt);
  }
  const totalPool = counts.PENDING + counts.ACTIVE + counts.SOLD + counts.UNSOLD + counts.SKIPPED;

  const salesSummary = await db
    .prepare(
      `SELECT COUNT(*) AS sold_cnt,
              COALESCE(SUM(sold_price_paise), 0) AS total_spent
       FROM auction_players
       WHERE room_id = ? AND status = 'SOLD'`
    )
    .bind(room.room_id)
    .first<{ sold_cnt: number; total_spent: number }>();

  const [highestRow, lowestRow] = await Promise.all([
    db
      .prepare(
        `SELECT p.full_name, ap.sold_to_franchise_id, ap.sold_price_paise
         FROM auction_players ap JOIN players p ON p.player_id = ap.player_id
         WHERE ap.room_id = ? AND ap.status = 'SOLD'
         ORDER BY ap.sold_price_paise DESC, ap.resolved_at ASC LIMIT 1`
      )
      .bind(room.room_id)
      .first<{ full_name: string; sold_to_franchise_id: FranchiseCode; sold_price_paise: number }>(),
    db
      .prepare(
        `SELECT p.full_name, ap.sold_to_franchise_id, ap.sold_price_paise
         FROM auction_players ap JOIN players p ON p.player_id = ap.player_id
         WHERE ap.room_id = ? AND ap.status = 'SOLD'
         ORDER BY ap.sold_price_paise ASC, ap.resolved_at ASC LIMIT 1`
      )
      .bind(room.room_id)
      .first<{ full_name: string; sold_to_franchise_id: FranchiseCode; sold_price_paise: number }>(),
  ]);

  const soldCount = Number(salesSummary?.sold_cnt || 0);
  const totalSpentPaise = Number(salesSummary?.total_spent || 0);

  const stats: AuctionStatsSummary = {
    totalPool,
    pendingCount: counts.PENDING,
    soldCount,
    unsoldCount: counts.UNSOLD,
    skippedCount: counts.SKIPPED,
    totalSpentPaise,
    averageSoldPricePaise: soldCount > 0 ? Math.trunc(totalSpentPaise / soldCount) : null,
    highestSale: highestRow
      ? {
          playerName: highestRow.full_name,
          franchiseId: highestRow.sold_to_franchise_id,
          amountPaise: Number(highestRow.sold_price_paise),
        }
      : null,
    lowestSale: lowestRow
      ? {
          playerName: lowestRow.full_name,
          franchiseId: lowestRow.sold_to_franchise_id,
          amountPaise: Number(lowestRow.sold_price_paise),
        }
      : null,
  };

  const recentEvents: RoomEventRecord[] = (eventsRes.results || []).map((e) => {
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(String(e.payload_json || '{}'));
    } catch {
      parsed = {};
    }
    const msg = typeof parsed.message === 'string' ? parsed.message : String(e.event_type);
    return {
      eventId: String(e.event_id),
      eventSeq: Number(e.event_seq),
      eventType: String(e.event_type) as RoomEventRecord['eventType'],
      actorLabel: String(e.actor_label),
      message: msg,
      payload: parsed,
      createdAt: String(e.created_at),
    };
  });

  const recentTransactions: AuctionTransactionRecord[] = (txRes.results || []).map((t) => ({
    transactionId: String(t.transaction_id),
    auctionPlayerId: String(t.auction_player_id),
    playerId: String(t.player_id),
    playerName: String(t.full_name),
    role: String(t.role),
    country: String(t.country),
    overseasStatus: Number(t.overseas_status) === 1 ? 1 : 0,
    officialAuctionSet: String(t.official_auction_set),
    basePricePaise: Number(t.base_price_paise),
    transactionType: String(t.transaction_type) as AuctionTransactionRecord['transactionType'],
    franchiseId: t.franchise_id ? (String(t.franchise_id) as FranchiseCode) : null,
    amountPaise: t.amount_paise !== null && t.amount_paise !== undefined ? Number(t.amount_paise) : null,
    actorRole: String(t.actor_role) as 'ADMIN' | 'SYSTEM',
    reason: t.reason ? String(t.reason) : null,
    createdAt: String(t.created_at),
  }));

  const currentBidPaise =
    auction?.current_bid_paise !== null && auction?.current_bid_paise !== undefined
      ? Number(auction.current_bid_paise)
      : null;

  const nextRequiredBidPaise = currentPlayer
    ? getRequiredNextBidPaise(
        currentBidPaise,
        currentPlayer.player.basePricePaise,
        config.incrementMode,
        config.minIncrementPaise
      )
    : null;

  const auctionedCount = counts.SOLD + counts.UNSOLD + counts.SKIPPED;

  return {
    roomId: room.room_id,
    roomCode: room.room_code,
    season,
    status: room.status,
    config,
    stateVersion: Number(auction?.state_version || 1),
    lastEventSeq: Number(auction?.last_event_seq || 0),
    serverTimeMs: Date.now(),
    adminConnected,
    spectatorCount,
    teams,
    currentPlayer,
    currentBidPaise,
    currentHighestFranchiseId: auction?.current_highest_franchise_id || null,
    nextRequiredBidPaise,
    countdownEndsAt: auction?.countdown_ends_at ? Number(auction.countdown_ends_at) : null,
    pausedRemainingMs: auction?.paused_remaining_ms ? Number(auction.paused_remaining_ms) : null,
    currentPlayerBids,
    recentEvents,
    recentTransactions,
    stats,
    poolProgress: {
      currentSet: currentPlayer?.player.officialAuctionSet || null,
      auctionedCount,
      remainingCount: counts.PENDING + counts.ACTIVE,
      totalCount: totalPool,
    },
  };
}

export async function getRoomSquads(
  db: D1Database,
  roomId: string,
  franchiseId?: FranchiseCode
): Promise<SquadMember[]> {
  const query = franchiseId
    ? `SELECT ts.*, p.player_id AS p_player_id, p.season_id, p.auction_sequence, p.set_no, p.official_auction_set,
              p.full_name AS p_full_name, p.country AS p_country, p.nationality, p.country_flag, p.state_association,
              p.date_of_birth, p.age, p.official_specialism, p.role AS p_role, p.secondary_role, p.batting_hand,
              p.bowling_style, p.capped_status, p.overseas_status AS p_overseas_status, p.base_price_paise,
              p.previous_team, p.test_caps, p.odi_caps, p.t20_caps, p.ipl_matches, p.prev_season_ipl_matches,
              p.ipl_batting_innings, p.ipl_runs, p.ipl_average, p.ipl_strike_rate, p.ipl_highest_score,
              p.ipl_fifties, p.ipl_hundreds, p.ipl_fours, p.ipl_sixes, p.ipl_bowling_innings, p.ipl_wickets,
              p.ipl_economy, p.ipl_bowling_average, p.ipl_bowling_strike_rate, p.ipl_best_bowling,
              p.ipl_four_wickets, p.ipl_five_wickets, p.stats_format, p.image_url, p.image_source,
              p.source_urls, p.last_verified_at
       FROM team_squads ts
       LEFT JOIN players p ON p.player_id = ts.player_id
       WHERE ts.room_id = ? AND ts.franchise_id = ?
       ORDER BY ts.acquisition_type DESC, ts.purchase_price_paise DESC, ts.player_name ASC`
    : `SELECT ts.*, p.player_id AS p_player_id, p.season_id, p.auction_sequence, p.set_no, p.official_auction_set,
              p.full_name AS p_full_name, p.country AS p_country, p.nationality, p.country_flag, p.state_association,
              p.date_of_birth, p.age, p.official_specialism, p.role AS p_role, p.secondary_role, p.batting_hand,
              p.bowling_style, p.capped_status, p.overseas_status AS p_overseas_status, p.base_price_paise,
              p.previous_team, p.test_caps, p.odi_caps, p.t20_caps, p.ipl_matches, p.prev_season_ipl_matches,
              p.ipl_batting_innings, p.ipl_runs, p.ipl_average, p.ipl_strike_rate, p.ipl_highest_score,
              p.ipl_fifties, p.ipl_hundreds, p.ipl_fours, p.ipl_sixes, p.ipl_bowling_innings, p.ipl_wickets,
              p.ipl_economy, p.ipl_bowling_average, p.ipl_bowling_strike_rate, p.ipl_best_bowling,
              p.ipl_four_wickets, p.ipl_five_wickets, p.stats_format, p.image_url, p.image_source,
              p.source_urls, p.last_verified_at
       FROM team_squads ts
       LEFT JOIN players p ON p.player_id = ts.player_id
       WHERE ts.room_id = ?
       ORDER BY ts.franchise_id ASC, ts.acquisition_type DESC, ts.purchase_price_paise DESC, ts.player_name ASC`;

  const stmt = franchiseId ? db.prepare(query).bind(roomId, franchiseId) : db.prepare(query).bind(roomId);
  const { results } = await stmt.all<Record<string, unknown>>();

  return (results || []).map((r) => {
    let player: PlayerRecord | null = null;
    if (r.p_player_id) {
      player = mapPlayerRow({
        ...r,
        player_id: r.p_player_id,
        full_name: r.p_full_name,
        country: r.p_country,
        role: r.p_role,
        overseas_status: r.p_overseas_status,
      });
    }
    return {
      squadEntryId: String(r.squad_entry_id),
      franchiseId: String(r.franchise_id) as FranchiseCode,
      playerId: r.player_id ? String(r.player_id) : null,
      retainedId: r.retained_id ? String(r.retained_id) : null,
      playerName: String(r.player_name),
      role: String(r.role),
      country: String(r.country),
      overseasStatus: Number(r.overseas_status) === 1 ? 1 : 0,
      acquisitionType: String(r.acquisition_type) as 'RETAINED' | 'AUCTION',
      isTraded: Number(r.is_traded) === 1,
      purchasePricePaise:
        r.purchase_price_paise !== null && r.purchase_price_paise !== undefined
          ? Number(r.purchase_price_paise)
          : null,
      acquiredAt: String(r.acquired_at),
      player,
    };
  });
}
