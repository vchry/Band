/// <reference types="vite/client" />
import type { KLineData } from 'klinecharts';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function isWithinMarketHoursIst(timestampMs: number, exchange = 'NSE', interval = 'ONE_HOUR'): boolean {
  const ist = new Date(timestampMs + IST_OFFSET_MS);
  const day = ist.getUTCDay();
  if (day === 0 || day === 6) return false;
  if (interval === 'ONE_DAY' || interval === '1D') return true;
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  if (exchange === 'MCX') return mins >= 9 * 60 && mins <= 23 * 60 + 30;
  return mins >= 9 * 60 + 15 && mins <= 15 * 60 + 30;
}

/**
 * Single normalization function for all candle arrays going to the chart
 * (initial load, lazy-load older, cache).
 */
export function normalizeCandles(rows: KLineData[], exchange = 'NSE', interval = 'ONE_HOUR'): KLineData[] {
  const now = Date.now();
  const byTs = new Map<number, KLineData>();
  for (const r of rows) {
    const ts = typeof r.timestamp === 'number' ? r.timestamp : Date.parse(String(r.timestamp));
    if (!Number.isFinite(ts) || ts > now) continue;
    if (!isWithinMarketHoursIst(ts, exchange, interval)) continue;
    byTs.set(ts, { ...r, timestamp: ts });
  }
  const sorted = Array.from(byTs.values()).sort((a, b) => a.timestamp - b.timestamp);

  if (import.meta.env.DEV) {
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].timestamp <= sorted[i - 1].timestamp) {
        console.error('normalizeCandles invariant failed: not strictly ascending', i, sorted[i - 1], sorted[i]);
        break;
      }
    }
  }
  return sorted;
}
