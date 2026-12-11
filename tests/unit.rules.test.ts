import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  croreToPaise,
  formatINR,
  getRequiredNextBidPaise,
  getTieredIncrementPaise,
  lakhToPaise,
  PAISE_PER_CRORE,
  PAISE_PER_LAKH,
} from '../shared/money';
import { validateBid } from '../shared/validation';
import { DEFAULT_AUCTION_CONFIG, FRANCHISE_MAP } from '../shared/constants';
import type { AuctionPlayerItem, RoomTeamState } from '../shared/types';

function makeTeam(overrides: Partial<RoomTeamState> = {}): RoomTeamState {
  return {
    franchiseId: 'CSK',
    franchise: FRANCHISE_MAP.CSK,
    initialPursePaise: croreToPaise(28.05),
    spentPaise: 0,
    remainingPursePaise: croreToPaise(28.05),
    retainedCount: 19,
    retainedOverseasCount: 6,
    purchasedCount: 0,
    purchasedOverseasCount: 0,
    totalSquadCount: 19,
    totalOverseasCount: 6,
    availableSlots: 6,
    availableOverseasSlots: 2,
    maxSquadSize: 25,
    maxOverseas: 8,
    isOccupied: true,
    isConnected: true,
    isBiddingRestricted: false,
    ...overrides,
  };
}

function makeActivePlayer(overseas: 0 | 1 = 1, baseLakh = 200): AuctionPlayerItem {
  return {
    auctionPlayerId: 'ap_1',
    playerId: 'ipl-2027-001',
    sequenceOrder: 1,
    status: 'ACTIVE',
    soldToFranchiseId: null,
    soldPricePaise: null,
    player: {
      playerId: 'ipl-2027-001',
      seasonId: 'ipl-2027',
      auctionSequence: 1,
      setNo: 1,
      officialAuctionSet: 'BA1',
      fullName: 'Daryl Mitchell',
      country: overseas === 1 ? 'New Zealand' : 'India',
      nationality: overseas === 1 ? 'New Zealander' : 'Indian',
      countryFlag: overseas === 1 ? '🇳🇿' : '🇮🇳',
      stateAssociation: null,
      dateOfBirth: '1991-05-20',
      age: 35,
      officialSpecialism: 'BATTER',
      role: 'Batter',
      secondaryRole: null,
      battingHand: 'Right-Handed',
      bowlingStyle: 'Right-Arm Medium-Fast',
      cappedStatus: 'Capped',
      overseasStatus: overseas,
      basePricePaise: lakhToPaise(baseLakh),
      previousTeam: null,
      testCaps: 41,
      odiCaps: 65,
      t20Caps: 109,
      iplMatches: 15,
      prevSeasonIplMatches: null,
      iplBattingInnings: 15,
      iplRuns: 351,
      iplAverage: 25.07,
      iplStrikeRate: 138.19,
      iplHighestScore: '52',
      iplFifties: 2,
      iplHundreds: 0,
      iplFours: 29,
      iplSixes: 12,
      iplBowlingInnings: 3,
      iplWickets: 1,
      iplEconomy: 12.12,
      iplBowlingAverage: 40,
      iplBowlingStrikeRate: 19.8,
      iplBestBowling: '1/18',
      iplFourWickets: 0,
      iplFiveWickets: 0,
      statsFormat: 'IPL Career (2008-2025, Cricsheet)',
      imageUrl: null,
      imageSource: 'default_humanized_avatar',
      sourceUrls: ['https://www.iplt20.com/auction/2027'],
      lastVerifiedAt: '2026-12-11T00:00:00Z',
    },
  };
}

describe('Exact Integer Money & Increment Engine', () => {
  it('uses exact integer paise with zero floating-point drift', () => {
    const purse = croreToPaise(28.05);
    const spend = croreToPaise(10.5);
    const remaining = purse - spend;
    expect(Number.isSafeInteger(remaining)).toBe(true);
    expect(remaining).toBe(croreToPaise(17.55));
    expect(formatINR(purse)).toBe('₹28.05 Cr');
    expect(formatINR(remaining)).toBe('₹17.55 Cr');
    expect(formatINR(lakhToPaise(75))).toBe('₹75 Lakh');
    expect(formatINR(lakhToPaise(30), true)).toBe('₹30L');
  });

  it('computes official IPL tiered increments accurately', () => {
    expect(getTieredIncrementPaise(lakhToPaise(30))).toBe(5 * PAISE_PER_LAKH);
    expect(getTieredIncrementPaise(1 * PAISE_PER_CRORE)).toBe(10 * PAISE_PER_LAKH);
    expect(getTieredIncrementPaise(2 * PAISE_PER_CRORE)).toBe(20 * PAISE_PER_LAKH);
    expect(getTieredIncrementPaise(5 * PAISE_PER_CRORE)).toBe(25 * PAISE_PER_LAKH);
    expect(
      getRequiredNextBidPaise(null, lakhToPaise(200), 'IPL_TIERED', 5 * PAISE_PER_LAKH)
    ).toBe(2 * PAISE_PER_CRORE);
    expect(
      getRequiredNextBidPaise(2 * PAISE_PER_CRORE, lakhToPaise(200), 'IPL_TIERED', 5 * PAISE_PER_LAKH)
    ).toBe(2 * PAISE_PER_CRORE + 20 * PAISE_PER_LAKH);
  });
});

describe('Authoritative Bid Validation Rules', () => {
  it('rejects insufficient purse, invalid increments, overseas cap, squad cap, and expired timer', () => {
    const player = makeActivePlayer(1, 200);
    const now = Date.now();

    // Insufficient purse
    const poorTeam = makeTeam({ remainingPursePaise: croreToPaise(1.5) });
    expect(
      validateBid({
        roomStatus: 'LIVE',
        currentPlayer: player,
        team: poorTeam,
        currentBidPaise: null,
        currentHighestFranchiseId: null,
        config: DEFAULT_AUCTION_CONFIG,
        countdownEndsAt: now + 15_000,
        nowMs: now,
      }).valid
    ).toBe(false);

    // Invalid increment (below tiered step)
    const richTeam = makeTeam();
    expect(
      validateBid({
        roomStatus: 'LIVE',
        currentPlayer: player,
        team: richTeam,
        currentBidPaise: croreToPaise(2.0),
        currentHighestFranchiseId: 'MI',
        requestedAmountPaise: croreToPaise(2.05), // requires +20L = 2.20 Cr
        config: DEFAULT_AUCTION_CONFIG,
        countdownEndsAt: now + 15_000,
        nowMs: now,
      }).valid
    ).toBe(false);

    // Overseas cap reached
    const fullOvsTeam = makeTeam({ totalOverseasCount: 8, availableOverseasSlots: 0 });
    expect(
      validateBid({
        roomStatus: 'LIVE',
        currentPlayer: player,
        team: fullOvsTeam,
        currentBidPaise: null,
        currentHighestFranchiseId: null,
        config: DEFAULT_AUCTION_CONFIG,
        countdownEndsAt: now + 15_000,
        nowMs: now,
      }).valid
    ).toBe(false);

    // Squad size cap reached
    const fullSquadTeam = makeTeam({ totalSquadCount: 25, availableSlots: 0 });
    expect(
      validateBid({
        roomStatus: 'LIVE',
        currentPlayer: makeActivePlayer(0, 30),
        team: fullSquadTeam,
        currentBidPaise: null,
        currentHighestFranchiseId: null,
        config: DEFAULT_AUCTION_CONFIG,
        countdownEndsAt: now + 15_000,
        nowMs: now,
      }).valid
    ).toBe(false);

    // Expired countdown
    expect(
      validateBid({
        roomStatus: 'LIVE',
        currentPlayer: player,
        team: richTeam,
        currentBidPaise: null,
        currentHighestFranchiseId: null,
        config: DEFAULT_AUCTION_CONFIG,
        countdownEndsAt: now - 500,
        nowMs: now,
      }).valid
    ).toBe(false);
  });
});

describe('Official Dataset & Image Fallback Manifest Integrity', () => {
  it('verifies IPL 2027 282-player pool and image fallback manifest', () => {
    const dataDir = path.resolve(__dirname, '../data');
    const p2027 = JSON.parse(fs.readFileSync(path.join(dataDir, 'players_2027.json'), 'utf8'));
    const p2026 = JSON.parse(fs.readFileSync(path.join(dataDir, 'players_2026.json'), 'utf8'));
    const manifest = JSON.parse(fs.readFileSync(path.join(dataDir, 'image_manifest.json'), 'utf8'));

    expect(p2027).toHaveLength(282);
    expect(p2026).toHaveLength(369);
    expect(manifest).toHaveLength(282 + 369);
    for (const entry of manifest) {
      expect(entry.player_id).toBeTruthy();
      expect(['humanized_cricket_avatar', 'primary_image']).toContain(entry.fallback_status);
    }
  });
});
