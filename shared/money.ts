/**
 * Exact integer monetary representation in PAISE.
 * 1 Rupee = 100 paise
 * 1 Lakh INR = 100,000 INR = 10,000,000 paise
 * 1 Crore INR = 10,000,000 INR = 1,000,000,000 paise
 *
 * JavaScript Number.MAX_SAFE_INTEGER is 9,007,199,254,740,991 (~₹90 Lakh Cr),
 * so integer paise arithmetic is 100% exact without floating-point drift.
 */

export const PAISE_PER_RUPEE = 100;
export const PAISE_PER_LAKH = 10_000_000;
export const PAISE_PER_CRORE = 1_000_000_000;

export function assertSafeIntegerPaise(value: number, label = 'amount'): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`Invalid monetary value for ${label}: must be a non-negative safe integer in paise`);
  }
  return value;
}

export function lakhToPaise(lakhs: number): number {
  return Math.round(lakhs * PAISE_PER_LAKH);
}

export function croreToPaise(crores: number): number {
  return Math.round(crores * PAISE_PER_CRORE);
}

/**
 * Format exact paise as authentic IPL currency string:
 * - >= ₹1 Cr -> "₹5.50 Cr" or "₹28.05 Cr"
 * - < ₹1 Cr -> "₹75 L" or "₹30 Lakh"
 * - 0 -> "₹0"
 */
export function formatINR(paise: number | null | undefined, compact = false): string {
  if (paise === null || paise === undefined || !Number.isFinite(paise)) return 'N/A';
  if (paise === 0) return '₹0';
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(paise));

  if (abs >= PAISE_PER_CRORE) {
    // Integer hundredths of a crore (i.e. lakhs!)
    const totalLakhs = Math.trunc(abs / PAISE_PER_LAKH);
    const croresWhole = Math.trunc(totalLakhs / 100);
    const lakhsRem = totalLakhs % 100;
    const dec = String(lakhsRem).padStart(2, '0');
    return `${sign}₹${croresWhole}.${dec} Cr`;
  }

  const lakhsWhole = Math.trunc(abs / PAISE_PER_LAKH);
  const remPaise = abs % PAISE_PER_LAKH;
  if (remPaise === 0) {
    return compact ? `${sign}₹${lakhsWhole}L` : `${sign}₹${lakhsWhole} Lakh`;
  }
  const tenths = Math.trunc((remPaise * 10) / PAISE_PER_LAKH);
  return compact ? `${sign}₹${lakhsWhole}.${tenths}L` : `${sign}₹${lakhsWhole}.${tenths} Lakh`;
}

/**
 * Official IPL tiered bid increment ladder (in exact integer paise):
 * - Below ₹1.00 Cr: +₹5 Lakh
 * - ₹1.00 Cr to < ₹2.00 Cr: +₹10 Lakh
 * - ₹2.00 Cr to < ₹5.00 Cr: +₹20 Lakh
 * - ₹5.00 Cr and above: +₹25 Lakh
 */
export function getTieredIncrementPaise(currentBidPaise: number): number {
  if (currentBidPaise < 1 * PAISE_PER_CRORE) {
    return 5 * PAISE_PER_LAKH;
  }
  if (currentBidPaise < 2 * PAISE_PER_CRORE) {
    return 10 * PAISE_PER_LAKH;
  }
  if (currentBidPaise < 5 * PAISE_PER_CRORE) {
    return 20 * PAISE_PER_LAKH;
  }
  return 25 * PAISE_PER_LAKH;
}

export function getRequiredNextBidPaise(
  currentBidPaise: number | null,
  basePricePaise: number,
  incrementMode: 'IPL_TIERED' | 'FIXED',
  minIncrementPaise: number
): number {
  if (currentBidPaise === null || currentBidPaise === 0) {
    return basePricePaise;
  }
  const step =
    incrementMode === 'FIXED'
      ? Math.max(minIncrementPaise, 5 * PAISE_PER_LAKH)
      : Math.max(getTieredIncrementPaise(currentBidPaise), minIncrementPaise);
  return currentBidPaise + step;
}
