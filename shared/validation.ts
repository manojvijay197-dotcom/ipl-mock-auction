import type {
  AuctionConfig,
  AuctionPlayerItem,
  FranchiseCode,
  RoomStatus,
  RoomTeamState,
} from './types';
import { getRequiredNextBidPaise, PAISE_PER_CRORE, PAISE_PER_LAKH } from './money';
import { DEFAULT_AUCTION_CONFIG, isValidFranchiseCode } from './constants';

export interface BidValidationResult {
  valid: boolean;
  reason?: string;
  acceptedAmountPaise?: number;
}

export interface BidValidationInput {
  roomStatus: RoomStatus;
  currentPlayer: AuctionPlayerItem | null;
  team: RoomTeamState | undefined;
  currentBidPaise: number | null;
  currentHighestFranchiseId: FranchiseCode | null;
  requestedAmountPaise?: number;
  config: AuctionConfig;
  countdownEndsAt: number | null;
  nowMs: number;
}

/**
 * Authoritative, pure backend validation for every paddle raise.
 * Never trusts client calculations — always validates financial & squad constraints server-side.
 */
export function validateBid(input: BidValidationInput): BidValidationResult {
  const {
    roomStatus,
    currentPlayer,
    team,
    currentBidPaise,
    currentHighestFranchiseId,
    requestedAmountPaise,
    config,
    countdownEndsAt,
    nowMs,
  } = input;

  if (roomStatus !== 'LIVE') {
    return {
      valid: false,
      reason: roomStatus === 'PAUSED' ? 'Auction is currently paused.' : 'Auction is not live.',
    };
  }

  if (!currentPlayer || currentPlayer.status !== 'ACTIVE') {
    return { valid: false, reason: 'No active player is currently on the auction block.' };
  }

  if (!team) {
    return { valid: false, reason: 'Franchise team record not found in this room.' };
  }

  if (team.isBiddingRestricted || config.restrictedFranchises.includes(team.franchiseId)) {
    return { valid: false, reason: `${team.franchiseId} is currently restricted from bidding.` };
  }

  if (countdownEndsAt !== null && nowMs > countdownEndsAt) {
    return { valid: false, reason: 'Countdown has expired. Awaiting AUCTIONEER decision.' };
  }

  if (currentHighestFranchiseId === team.franchiseId) {
    return { valid: false, reason: `${team.franchiseId} already holds the highest bid.` };
  }

  // Squad size check
  if (team.availableSlots <= 0 || team.totalSquadCount >= team.maxSquadSize) {
    return {
      valid: false,
      reason: `${team.franchiseId} has reached the maximum squad size (${team.maxSquadSize}).`,
    };
  }

  // Overseas slot check
  if (
    currentPlayer.player.overseasStatus === 1 &&
    (team.availableOverseasSlots <= 0 || team.totalOverseasCount >= team.maxOverseas)
  ) {
    return {
      valid: false,
      reason: `${team.franchiseId} has no remaining overseas slots (max ${team.maxOverseas}).`,
    };
  }

  const requiredBid = getRequiredNextBidPaise(
    currentBidPaise,
    currentPlayer.player.basePricePaise,
    config.incrementMode,
    config.minIncrementPaise
  );

  const finalBidAmount =
    requestedAmountPaise !== undefined && requestedAmountPaise !== null
      ? requestedAmountPaise
      : requiredBid;

  if (!Number.isSafeInteger(finalBidAmount) || finalBidAmount <= 0) {
    return { valid: false, reason: 'Bid amount must be a valid integer monetary value.' };
  }

  if (finalBidAmount < requiredBid) {
    return {
      valid: false,
      reason: `Bid does not meet minimum required increment.`,
    };
  }

  // Check exact purse sufficiency (no floating point!)
  if (finalBidAmount > team.remainingPursePaise) {
    return {
      valid: false,
      reason: `${team.franchiseId} has insufficient remaining purse for this bid.`,
    };
  }

  return { valid: true, acceptedAmountPaise: finalBidAmount };
}

export function validateSoldDecision(
  roomStatus: RoomStatus,
  currentPlayer: AuctionPlayerItem | null,
  currentBidPaise: number | null,
  winningTeam: RoomTeamState | undefined
): { valid: boolean; reason?: string } {
  if (roomStatus !== 'LIVE' && roomStatus !== 'PAUSED') {
    return { valid: false, reason: 'Auction must be live or paused to declare SOLD.' };
  }
  if (!currentPlayer || currentPlayer.status !== 'ACTIVE') {
    return { valid: false, reason: 'No active player to declare SOLD.' };
  }
  if (!winningTeam || currentBidPaise === null || currentBidPaise < currentPlayer.player.basePricePaise) {
    return { valid: false, reason: 'Cannot declare SOLD without a valid accepted bid.' };
  }
  if (currentBidPaise > winningTeam.remainingPursePaise) {
    return { valid: false, reason: `${winningTeam.franchiseId} has insufficient purse.` };
  }
  if (winningTeam.availableSlots <= 0) {
    return { valid: false, reason: `${winningTeam.franchiseId} has no remaining squad slots.` };
  }
  if (currentPlayer.player.overseasStatus === 1 && winningTeam.availableOverseasSlots <= 0) {
    return { valid: false, reason: `${winningTeam.franchiseId} has no remaining overseas slots.` };
  }
  return { valid: true };
}

export function sanitizeAuctionConfig(partial?: Partial<AuctionConfig>): AuctionConfig {
  const base = { ...DEFAULT_AUCTION_CONFIG };
  if (!partial) return base;

  const validFormats = ['STANDARD_SEQUENTIAL', 'SET_WISE', 'ADMIN_NOMINATION', 'TEAM_NOMINATION'];
  if (partial.format && validFormats.includes(partial.format)) {
    base.format = partial.format;
  }

  if (partial.incrementMode === 'IPL_TIERED' || partial.incrementMode === 'FIXED') {
    base.incrementMode = partial.incrementMode;
  }

  if (
    typeof partial.minIncrementPaise === 'number' &&
    Number.isSafeInteger(partial.minIncrementPaise) &&
    partial.minIncrementPaise >= 5 * PAISE_PER_LAKH &&
    partial.minIncrementPaise <= 2 * PAISE_PER_CRORE
  ) {
    base.minIncrementPaise = partial.minIncrementPaise;
  }

  if (typeof partial.countdownSeconds === 'number' && Number.isFinite(partial.countdownSeconds)) {
    base.countdownSeconds = Math.min(120, Math.max(5, Math.round(partial.countdownSeconds)));
  }

  if (
    typeof partial.timerExtensionSeconds === 'number' &&
    Number.isFinite(partial.timerExtensionSeconds)
  ) {
    base.timerExtensionSeconds = Math.min(60, Math.max(3, Math.round(partial.timerExtensionSeconds)));
  }

  if (typeof partial.maxSquadSize === 'number' && Number.isFinite(partial.maxSquadSize)) {
    base.maxSquadSize = Math.min(30, Math.max(18, Math.round(partial.maxSquadSize)));
  }

  if (typeof partial.minSquadSize === 'number' && Number.isFinite(partial.minSquadSize)) {
    base.minSquadSize = Math.min(base.maxSquadSize, Math.max(11, Math.round(partial.minSquadSize)));
  }

  if (typeof partial.maxOverseas === 'number' && Number.isFinite(partial.maxOverseas)) {
    base.maxOverseas = Math.min(12, Math.max(4, Math.round(partial.maxOverseas)));
  }

  if (typeof partial.allowSpectators === 'boolean') {
    base.allowSpectators = partial.allowSpectators;
  }

  if (typeof partial.minTeamsToStart === 'number' && Number.isFinite(partial.minTeamsToStart)) {
    base.minTeamsToStart = Math.min(10, Math.max(1, Math.round(partial.minTeamsToStart)));
  }

  if (Array.isArray(partial.restrictedFranchises)) {
    base.restrictedFranchises = partial.restrictedFranchises.filter(isValidFranchiseCode);
  }

  return base;
}
