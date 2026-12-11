import type Database from 'better-sqlite3';
import { AngelAuth } from '../auth/angelAuth.js';
import { CandleRow, getCachedCandles, saveCandles } from '../db.js';
import { normalizeCandles } from './normalizeCandles.js';

export const INTERVAL_MAX_DAYS: Record<string, number> = {
  ONE_MINUTE: 30,
  THREE_MINUTE: 60,
  FIVE_MINUTE: 100,
  TEN_MINUTE: 100,
  FIFTEEN_MINUTE: 200,
  THIRTY_MINUTE: 200,
  ONE_HOUR: 400,
  ONE_DAY: 2000,
};

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Format epoch ms as "YYYY-MM-DD HH:mm" in IST for Angel One getCandleData. */
export function formatIstDateTime(ms: number): string {
  const d = new Date(ms + IST_OFFSET_MS);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

export function chunkRange(fromMs: number, toMs: number, maxDays: number): Array<{ from: number; to: number }> {
  const cappedTo = Math.min(toMs, Date.now());
  const maxSpan = maxDays * ONE_DAY_MS;
  const chunks: Array<{ from: number; to: number }> = [];
  let cursor = fromMs;
  while (cursor <= cappedTo) {
    const end = Math.min(cursor + maxSpan, cappedTo);
    chunks.push({ from: cursor, to: end });
    if (end >= cappedTo) break;
    cursor = end + 60_000;
  }
  return chunks;
}

// ponytail: ignores NSE exchange holidays; upgrade by checking an NSE holiday list
export function isMarketOpen(exchange = 'NSE', now = new Date()): boolean {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const day = ist.getUTCDay();
  if (day === 0 || day === 6) return false;
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  if (exchange === 'MCX') return mins >= 9 * 60 && mins <= 23 * 60 + 30;
  return mins >= 9 * 60 + 15 && mins <= 15 * 60 + 30;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export class CandleService {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly db: Database.Database,
    private readonly auth: AngelAuth
  ) {}

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(fn, fn);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async fetchChunkWithRetry(
    token: string,
    exchange: string,
    interval: string,
    fromMs: number,
    toMs: number
  ): Promise<CandleRow[]> {
    let delay = 400;
    for (let attempt = 0; attempt < 4; attempt++) {
      const res = (await this.auth.withAuthRetry((api) =>
        api.getCandleData({
          exchange,
          symboltoken: token,
          interval,
          fromdate: formatIstDateTime(fromMs),
          todate: formatIstDateTime(toMs),
        })
      )) as { status?: boolean; message?: string; errorcode?: string; data?: Array<[string, number, number, number, number, number]> };

      if (res?.status && Array.isArray(res.data)) {
        return res.data.map(([ts, o, h, l, c, v]) => ({
          timestamp: Date.parse(ts),
          open: Number(o),
          high: Number(h),
          low: Number(l),
          close: Number(c),
          volume: Number(v ?? 0),
        }));
      }

      const msg = (res?.message || '').toLowerCase();
      if (res?.errorcode === 'AB1004' || msg.includes('rate') || msg.includes('exceeding')) {
        await sleep(delay);
        delay *= 2;
        continue;
      }
      if (res?.status && res.data == null) return [];
      throw new Error(res?.message || 'getCandleData failed');
    }
    throw new Error('Angel One candle rate limit exceeded');
  }

  getCachedOnly(params: {
    token: string;
    exchange: string;
    interval: string;
    fromMs: number;
    toMs: number;
  }): CandleRow[] {
    const cappedTo = Math.min(params.toMs, Date.now());
    return normalizeCandles(
      getCachedCandles(this.db, params.token, params.exchange, params.interval, params.fromMs, cappedTo),
      params.exchange,
      Date.now(),
      params.interval
    );
  }

  async getCandles(params: {
    token: string;
    exchange: string;
    interval: string;
    fromMs: number;
    toMs: number;
  }): Promise<CandleRow[]> {
    const { token, exchange, interval, fromMs, toMs } = params;
    const maxDays = INTERVAL_MAX_DAYS[interval];
    if (!maxDays) throw new Error(`Unsupported interval: ${interval}`);

    const cappedTo = Math.min(toMs, Date.now());
    const cached = normalizeCandles(getCachedCandles(this.db, token, exchange, interval, fromMs, cappedTo), exchange, Date.now(), interval);
    if (!this.auth.getHealth().loggedIn) {
      return cached;
    }

    // ponytail: skips API fetch if cache already spans near [fromMs, cappedTo] and cappedTo isn't live; upgrade with explicit gap tracking
    const isHistoricalOnly = Date.now() - cappedTo > ONE_DAY_MS;
    if (
      cached.length > 0 &&
      isHistoricalOnly &&
      cached[0].timestamp <= fromMs + 4 * ONE_DAY_MS &&
      cached[cached.length - 1].timestamp >= cappedTo - 4 * ONE_DAY_MS
    ) {
      return cached;
    }

    const chunks = chunkRange(fromMs, cappedTo, maxDays);
    const merged: CandleRow[] = [];
    for (const chunk of chunks) {
      const rows = await this.enqueue(() =>
        this.fetchChunkWithRetry(token, exchange, interval, chunk.from, chunk.to)
      );
      merged.push(...rows);
    }
    const normalized = normalizeCandles(merged, exchange, Date.now(), interval);
    saveCandles(this.db, token, exchange, interval, normalized);

    return normalizeCandles(getCachedCandles(this.db, token, exchange, interval, fromMs, cappedTo), exchange, Date.now(), interval);
  }
}
