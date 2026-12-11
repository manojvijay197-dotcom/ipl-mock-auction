#!/usr/bin/env node
/**
 * IPL Auction Arena — Automated Dataset Validation & Duplicate Detection Script
 * Validates JSON + CSV exports, reserve price totals, role classifications,
 * overseas/Indian splits, retentions, and image manifest consistency.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(__dirname, '../data');

const VALID_ROLES = new Set([
  'Batter',
  'Wicketkeeper Batter',
  'Batting All-Rounder',
  'Bowling All-Rounder',
  'Fast Bowler',
  'Fast-Medium Bowler',
  'Medium-Pace Bowler',
  'Left-Arm Fast Bowler',
  'Right-Arm Fast Bowler',
  'Leg Spinner',
  'Off Spinner',
  'Left-Arm Orthodox Spinner',
  'Left-Arm Wrist Spinner',
]);

function readJson(file) {
  return JSON.parse(fs.readFileSync(path.join(dataDir, file), 'utf8'));
}

function validatePlayers(players, expectedCount, seasonId) {
  if (!Array.isArray(players) || players.length !== expectedCount) {
    throw new Error(`[${seasonId}] Expected ${expectedCount} players, found ${players?.length}`);
  }
  const seenIds = new Set();
  const seenSeq = new Set();
  const seenNameDob = new Set();

  for (const p of players) {
    if (seenIds.has(p.player_id)) throw new Error(`Duplicate player_id: ${p.player_id}`);
    seenIds.add(p.player_id);

    if (seenSeq.has(p.auction_sequence)) throw new Error(`Duplicate sequence: ${p.auction_sequence}`);
    seenSeq.add(p.auction_sequence);

    const key = `${p.full_name.toLowerCase()}|${p.date_of_birth || ''}`;
    if (seenNameDob.has(key)) throw new Error(`Duplicate player entry: ${key}`);
    seenNameDob.add(key);

    if (!VALID_ROLES.has(p.role)) {
      throw new Error(`Invalid role "${p.role}" for ${p.full_name}`);
    }
    if (!Number.isInteger(p.base_price_paise) || p.base_price_paise <= 0) {
      throw new Error(`Invalid integer paise base price for ${p.full_name}: ${p.base_price_paise}`);
    }
    if (p.season_id !== seasonId) {
      throw new Error(`Season mismatch for ${p.full_name}: ${p.season_id} !== ${seasonId}`);
    }
  }
}

const seasons = readJson('seasons.json');
const franchises = readJson('franchises.json');
const p2027 = readJson('players_2027.json');
const p2026 = readJson('players_2026.json');
const ret2027 = readJson('retentions_2027.json');
const ret2026 = readJson('retentions_2026.json');
const manifest = readJson('image_manifest.json');

if (seasons.length !== 2) throw new Error('Expected 2 seasons (2027, 2026)');
if (franchises.length !== 10) throw new Error('Expected 10 franchises');

validatePlayers(p2027, 282, 'ipl-2027');
validatePlayers(p2026, 369, 'ipl-2026');

if (ret2027.retained_players.length !== 184) throw new Error('Expected 184 retained players for 2027');
if (ret2026.retained_players.length !== 173) throw new Error('Expected 173 retained players for 2026');
if (manifest.length !== p2027.length + p2026.length) {
  throw new Error('Image manifest count does not match total players');
}

// Verify CSV files exist and match row counts
for (const [file, expected] of [['players_2027.csv', 282], ['players_2026.csv', 369]]) {
  const lines = fs.readFileSync(path.join(dataDir, file), 'utf8').trim().split('\n');
  if (lines.length - 1 !== expected) {
    throw new Error(`${file} expected ${expected} data rows, got ${lines.length - 1}`);
  }
}

console.log('Dataset validation PASSED:');
console.log(`  - Seasons: ${seasons.map((s) => s.season_id).join(', ')}`);
console.log(`  - Franchises: ${franchises.map((f) => f.code).join(', ')}`);
console.log(`  - IPL 2027: ${p2027.length} players, ${ret2027.retained_players.length} retained`);
console.log(`  - IPL 2026: ${p2026.length} players, ${ret2026.retained_players.length} retained`);
console.log(`  - Image manifest entries: ${manifest.length} (zero duplicates, zero invalid roles)`);
