export type FranchiseCode =
  | 'CSK'
  | 'MI'
  | 'RCB'
  | 'KKR'
  | 'SRH'
  | 'DC'
  | 'RR'
  | 'PBKS'
  | 'GT'
  | 'LSG';

export type ParticipantRole = 'ADMIN' | 'TEAM_REP' | 'SPECTATOR';

export type RoomStatus = 'LOBBY' | 'LIVE' | 'PAUSED' | 'COMPLETED' | 'CLOSED';

export type AuctionPlayerStatus = 'PENDING' | 'ACTIVE' | 'SOLD' | 'UNSOLD' | 'SKIPPED';

export type AuctionFormat = 'STANDARD_SEQUENTIAL' | 'SET_WISE' | 'ADMIN_NOMINATION' | 'TEAM_NOMINATION';

export type IncrementMode = 'IPL_TIERED' | 'FIXED';

export interface AuctionConfig {
  format: AuctionFormat;
  incrementMode: IncrementMode;
  minIncrementPaise: number;
  countdownSeconds: number;
  timerExtensionSeconds: number;
  maxSquadSize: number;
  minSquadSize: number;
  maxOverseas: number;
  allowSpectators: boolean;
  minTeamsToStart: number;
  restrictedFranchises: FranchiseCode[];
}

export interface SeasonInfo {
  seasonId: string;
  year: number;
  name: string;
  isDefault: boolean;
  salaryCapPaise: number;
  maxSquadSize: number;
  minSquadSize: number;
  maxOverseas: number;
  auctionDate: string;
  auctionVenue: string;
  sourceUrl: string;
  retentionSourceUrl: string;
  playerListSourceUrl: string;
  lastVerifiedAt: string;
  playerCount?: number;
  retainedCount?: number;
}

export interface FranchiseInfo {
  franchiseId: FranchiseCode;
  code: FranchiseCode;
  name: string;
  shortName: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  homeVenue: string;
  logoUrl: string;
  titles: string;
}

export interface PlayerRecord {
  playerId: string;
  seasonId: string;
  auctionSequence: number;
  setNo: number;
  officialAuctionSet: string;
  fullName: string;
  country: string;
  nationality: string;
  countryFlag: string;
  stateAssociation: string | null;
  dateOfBirth: string | null;
  age: number | null;
  officialSpecialism: string;
  role: string;
  secondaryRole: string | null;
  battingHand: string;
  bowlingStyle: string | null;
  cappedStatus: string;
  overseasStatus: 0 | 1;
  basePricePaise: number;
  previousTeam: string | null;
  testCaps: number | null;
  odiCaps: number | null;
  t20Caps: number | null;
  iplMatches: number | null;
  prevSeasonIplMatches: number | null;
  iplBattingInnings: number | null;
  iplRuns: number | null;
  iplAverage: number | null;
  iplStrikeRate: number | null;
  iplHighestScore: string | null;
  iplFifties: number | null;
  iplHundreds: number | null;
  iplFours: number | null;
  iplSixes: number | null;
  iplBowlingInnings: number | null;
  iplWickets: number | null;
  iplEconomy: number | null;
  iplBowlingAverage: number | null;
  iplBowlingStrikeRate: number | null;
  iplBestBowling: string | null;
  iplFourWickets: number | null;
  iplFiveWickets: number | null;
  statsFormat: string | null;
  imageUrl: string | null;
  imageSource: string;
  sourceUrls: string[];
  lastVerifiedAt: string;
}

export interface AuctionPlayerItem {
  auctionPlayerId: string;
  playerId: string;
  sequenceOrder: number;
  status: AuctionPlayerStatus;
  soldToFranchiseId: FranchiseCode | null;
  soldPricePaise: number | null;
  player: PlayerRecord;
}

export interface SquadMember {
  squadEntryId: string;
  franchiseId: FranchiseCode;
  playerId: string | null;
  retainedId: string | null;
  playerName: string;
  role: string;
  country: string;
  overseasStatus: 0 | 1;
  acquisitionType: 'RETAINED' | 'AUCTION';
  isTraded: boolean;
  purchasePricePaise: number | null;
  acquiredAt: string;
  player?: PlayerRecord | null;
}

export interface RoomTeamState {
  franchiseId: FranchiseCode;
  franchise: FranchiseInfo;
  initialPursePaise: number;
  spentPaise: number;
  remainingPursePaise: number;
  retainedCount: number;
  retainedOverseasCount: number;
  purchasedCount: number;
  purchasedOverseasCount: number;
  totalSquadCount: number;
  totalOverseasCount: number;
  availableSlots: number;
  availableOverseasSlots: number;
  maxSquadSize: number;
  maxOverseas: number;
  isOccupied: boolean;
  isConnected: boolean;
  isBiddingRestricted: boolean;
}

export interface BidEntry {
  bidId: string;
  auctionPlayerId: string;
  playerId: string;
  franchiseId: FranchiseCode;
  amountPaise: number;
  bidSeq: number;
  createdAt: string;
}

export interface RoomEventRecord {
  eventId: string;
  eventSeq: number;
  eventType:
    | 'ROOM_CREATED'
    | 'TEAM_JOINED'
    | 'TEAM_REMOVED'
    | 'TEAM_REASSIGNED'
    | 'TEAM_CONNECTED'
    | 'TEAM_DISCONNECTED'
    | 'CONFIG_UPDATED'
    | 'AUCTION_STARTED'
    | 'AUCTION_PAUSED'
    | 'AUCTION_RESUMED'
    | 'PLAYER_NOMINATED'
    | 'BID_ACCEPTED'
    | 'PLAYER_SOLD'
    | 'PLAYER_UNSOLD'
    | 'PLAYER_SKIPPED'
    | 'PLAYER_REOPENED'
    | 'RESULT_CORRECTED'
    | 'TIMER_EXPIRED'
    | 'AUCTION_COMPLETED'
    | 'ROOM_CLOSED';
  actorLabel: string; // Strictly "AUCTIONEER", "SYSTEM", or franchise code like "CSK" — NEVER personal name
  message: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface AuctionTransactionRecord {
  transactionId: string;
  auctionPlayerId: string;
  playerId: string;
  playerName: string;
  role: string;
  country: string;
  overseasStatus: 0 | 1;
  officialAuctionSet: string;
  basePricePaise: number;
  transactionType: 'SOLD' | 'UNSOLD' | 'SKIPPED' | 'REOPENED' | 'CORRECTION_UNDO';
  franchiseId: FranchiseCode | null;
  amountPaise: number | null;
  actorRole: 'ADMIN' | 'SYSTEM';
  reason: string | null;
  createdAt: string;
}

export interface SessionIdentity {
  participantId: string;
  roomId: string;
  roomCode: string;
  role: ParticipantRole;
  franchiseId: FranchiseCode | null;
  displayLabel: string; // "AUCTIONEER", "CSK", "SPECTATOR" — never personal name
  csrfToken: string;
}

export interface AuctionStatsSummary {
  totalPool: number;
  pendingCount: number;
  soldCount: number;
  unsoldCount: number;
  skippedCount: number;
  totalSpentPaise: number;
  averageSoldPricePaise: number | null;
  highestSale: {
    playerName: string;
    franchiseId: FranchiseCode;
    amountPaise: number;
  } | null;
  lowestSale: {
    playerName: string;
    franchiseId: FranchiseCode;
    amountPaise: number;
  } | null;
}

export interface RoomStateSnapshot {
  roomId: string;
  roomCode: string;
  season: SeasonInfo;
  status: RoomStatus;
  config: AuctionConfig;
  stateVersion: number;
  lastEventSeq: number;
  serverTimeMs: number;
  adminConnected: boolean;
  spectatorCount: number;
  teams: RoomTeamState[];
  currentPlayer: AuctionPlayerItem | null;
  currentBidPaise: number | null;
  currentHighestFranchiseId: FranchiseCode | null;
  nextRequiredBidPaise: number | null;
  countdownEndsAt: number | null;
  pausedRemainingMs: number | null;
  currentPlayerBids: BidEntry[];
  recentEvents: RoomEventRecord[];
  recentTransactions: AuctionTransactionRecord[];
  stats: AuctionStatsSummary;
  poolProgress: {
    currentSet: string | null;
    auctionedCount: number;
    remainingCount: number;
    totalCount: number;
  };
}

// WebSocket Message Protocol
export type WsClientMessage =
  | { type: 'PING'; clientTimeMs: number }
  | { type: 'SYNC_REQUEST'; lastEventSeq?: number }
  | { type: 'PLACE_BID'; amountPaise?: number; idempotencyKey: string }
  | {
      type: 'ADMIN_ACTION';
      action:
        | 'START_AUCTION'
        | 'PAUSE_AUCTION'
        | 'RESUME_AUCTION'
        | 'NOMINATE_NEXT'
        | 'NOMINATE_PLAYER'
        | 'DECLARE_SOLD'
        | 'DECLARE_UNSOLD'
        | 'SKIP_PLAYER'
        | 'REOPEN_PLAYER'
        | 'CORRECT_RESULT'
        | 'END_AUCTION'
        | 'CLOSE_ROOM'
        | 'TOGGLE_TEAM_RESTRICTION';
      playerId?: string;
      franchiseId?: FranchiseCode;
      reason?: string;
    };

export type WsServerMessage =
  | { type: 'PONG'; serverTimeMs: number; clientTimeMs: number }
  | { type: 'STATE_SNAPSHOT'; snapshot: RoomStateSnapshot }
  | { type: 'EVENTS_CATCHUP'; events: RoomEventRecord[]; snapshot: RoomStateSnapshot }
  | { type: 'BID_RESULT'; accepted: boolean; message: string; franchiseId?: FranchiseCode; amountPaise?: number; idempotencyKey?: string }
  | { type: 'ACTION_RESULT'; ok: boolean; action: string; message: string }
  | { type: 'ERROR'; code: string; message: string };
