import test from 'node:test';
import assert from 'node:assert/strict';
import { chunkRange, formatIstDateTime, isMarketOpen } from './candleService.js';
import { normalizeCandles } from './normalizeCandles.js';

test('normalizeCandles sorts, dedupes, drops future & off-hours', () => {
  const now = Date.UTC(2026, 0, 15, 10, 0); // 15:30 IST
  const t1 = Date.UTC(2026, 0, 15, 3, 45); // 09:15 IST
  const t2 = Date.UTC(2026, 0, 15, 4, 45); // 10:15 IST
  const offHours = Date.UTC(2026, 0, 15, 11, 0); // 16:30 IST
  const future = now + 60_000;
  const rows = [
    { timestamp: t2, open: 1, high: 2, low: 1, close: 1, volume: 0 },
    { timestamp: t1, open: 1, high: 2, low: 1, close: 1, volume: 0 },
    { timestamp: t2, open: 1, high: 2, low: 1, close: 9, volume: 0 },
    { timestamp: offHours, open: 1, high: 2, low: 1, close: 1, volume: 0 },
    { timestamp: future, open: 1, high: 2, low: 1, close: 1, volume: 0 },
  ];
  const out = normalizeCandles(rows, 'NSE', now);
  assert.equal(out.length, 2);
  assert.equal(out[0].timestamp, t1);
  assert.equal(out[1].timestamp, t2);
  assert.equal(out[1].close, 9);
});

test('formatIstDateTime formats UTC epoch as IST string', () => {
  // 2026-01-15T03:45:00Z == 2026-01-15 09:15 IST
  const ms = Date.UTC(2026, 0, 15, 3, 45, 0);
  assert.equal(formatIstDateTime(ms), '2026-01-15 09:15');
});

test('chunkRange splits spans larger than maxDays', () => {
  const day = 24 * 60 * 60 * 1000;
  const chunks = chunkRange(0, 65 * day, 30);
  assert.equal(chunks.length, 3);
  assert.equal(chunks[0].from, 0);
  assert.equal(chunks[0].to, 30 * day);
  assert.equal(chunks[2].to, 65 * day);
});

test('isMarketOpen checks NSE IST hours and weekends', () => {
  // Thursday 2026-01-15 10:00 IST == 04:30 UTC
  assert.equal(isMarketOpen('NSE', new Date(Date.UTC(2026, 0, 15, 4, 30))), true);
  // Thursday 2026-01-15 16:00 IST == 10:30 UTC
  assert.equal(isMarketOpen('NSE', new Date(Date.UTC(2026, 0, 15, 10, 30))), false);
  // Saturday 2026-01-17 10:00 IST
  assert.equal(isMarketOpen('NSE', new Date(Date.UTC(2026, 0, 17, 4, 30))), false);
});
