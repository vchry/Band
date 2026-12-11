import type { CandleRow } from '../db.js';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function isWithinMarketHoursIst(timestampMs: number, exchange = 'NSE', interval = 'ONE_HOUR'): boolean {
  const ist = new Date(timestampMs + IST_OFFSET_MS);
  const day = ist.getUTCDay();
  if (day === 0 || day === 6) return false;
  if (interval === 'ONE_DAY') return true;
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  if (exchange === 'MCX') return mins >= 9 * 60 && mins <= 23 * 60 + 30;
  return mins >= 9 * 60 + 15 && mins <= 15 * 60 + 30;
}

/**
 * Normalize candles: drop future timestamps (> now), drop outside market hours,
 * dedupe by timestamp (keep latest), and sort strictly ascending.
 */
export function normalizeCandles(rows: CandleRow[], exchange = 'NSE', nowMs = Date.now(), interval = 'ONE_HOUR'): CandleRow[] {
  const byTs = new Map<number, CandleRow>();
  for (const r of rows) {
    if (!Number.isFinite(r.timestamp) || r.timestamp > nowMs) continue;
    if (!isWithinMarketHoursIst(r.timestamp, exchange, interval)) continue;
    byTs.set(r.timestamp, r);
  }
  return Array.from(byTs.values()).sort((a, b) => a.timestamp - b.timestamp);
}
