import 'dotenv/config';
import express from 'express';
import { AngelAuth } from './auth/angelAuth.js';
import { openDb, getDrawings, saveDrawings } from './db.js';
import { InstrumentMaster } from './instruments/instrumentMaster.js';
import { CandleService, isMarketOpen } from './candles/candleService.js';

const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT) || 3001;

export function createApp(auth: AngelAuth, instruments: InstrumentMaster, candles: CandleService, db: ReturnType<typeof openDb>) {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      auth: auth.getHealth(),
      ws: { connected: false, lastTickAt: null },
    });
  });

  app.get('/api/search', async (req, res) => {
    try {
      await instruments.ensureLoaded();
      const q = String(req.query.q ?? '');
      res.json({ items: instruments.search(q, 30) });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Search failed' });
    }
  });

  app.get('/api/candles', async (req, res) => {
    try {
      const token = String(req.query.token ?? '').trim();
      const exchange = String(req.query.exchange ?? 'NSE').trim().toUpperCase();
      const interval = String(req.query.interval ?? 'ONE_HOUR').trim().toUpperCase();
      const toMs = req.query.to ? Number(req.query.to) : Date.now();
      const fromMs = req.query.from ? Number(req.query.from) : toMs - 60 * 24 * 60 * 60 * 1000;
      const cacheOnly = req.query.cacheOnly === '1';

      if (!token) {
        res.status(400).json({ error: 'token is required' });
        return;
      }

      const rows = cacheOnly
        ? candles.getCachedOnly({ token, exchange, interval, fromMs, toMs })
        : await candles.getCandles({ token, exchange, interval, fromMs, toMs });
      const allZeroVol = rows.length > 0 && rows.every((r) => r.volume === 0);
      let finalRows = rows;
      let hasVolume = !allZeroVol;
      let volumeSource: string | null = null;

      if (allZeroVol) {
        await instruments.ensureLoaded();
        const fut = instruments.resolveNearestFuture(token);
        if (fut) {
          const futRows = cacheOnly
            ? candles.getCachedOnly({ token: fut.token, exchange: fut.exchange, interval, fromMs, toMs })
            : await candles.getCandles({ token: fut.token, exchange: fut.exchange, interval, fromMs, toMs });
          const volMap = new Map(futRows.map((r) => [r.timestamp, r.volume]));
          finalRows = rows.map((r) => ({ ...r, volume: volMap.get(r.timestamp) ?? 0 }));
          hasVolume = finalRows.some((r) => r.volume > 0);
          volumeSource = hasVolume ? fut.label : null;
        }
      }

      res.json({
        candles: finalRows,
        marketOpen: isMarketOpen(exchange),
        hasVolume,
        volumeSource,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load candles' });
    }
  });

  app.get('/api/quotes', async (_req, res) => {
    try {
      await instruments.ensureLoaded();
      const targets = instruments.resolveTickerStrip();

      if (!auth.getHealth().loggedIn) {
        res.json({
          quotes: targets.map((t) => ({ ...t, ltp: null, change: null, changePct: null })),
        });
        return;
      }

      const exchangeTokens: Record<string, string[]> = {};
      for (const t of targets) {
        exchangeTokens[t.exchange] ??= [];
        exchangeTokens[t.exchange].push(t.token);
      }

      const quoteRes = (await auth.withAuthRetry((api) =>
        api.marketData({ mode: 'FULL', exchangeTokens })
      )) as {
        status?: boolean;
        data?: {
          fetched?: Array<{
            exchange: string;
            symbolToken: string;
            ltp: number;
            netChange: number;
            percentChange: number;
          }>;
        };
      };

      const fetched = quoteRes?.data?.fetched ?? [];
      const byKey = new Map(fetched.map((q) => [`${q.exchange}:${q.symbolToken}`, q]));

      res.json({
        quotes: targets.map((t) => {
          const hit = byKey.get(`${t.exchange}:${t.token}`);
          return {
            ...t,
            ltp: hit?.ltp ?? null,
            change: hit?.netChange ?? null,
            changePct: hit?.percentChange ?? null,
          };
        }),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Quotes failed' });
    }
  });

  app.get('/api/drawings', (req, res) => {
    const key = String(req.query.key ?? '').trim();
    if (!key) {
      res.status(400).json({ error: 'key is required' });
      return;
    }
    res.json({ drawings: getDrawings(db, key) });
  });

  app.put('/api/drawings', (req, res) => {
    const { key, data } = req.body as { key?: string; data?: unknown[] };
    if (!key || !Array.isArray(data)) {
      res.status(400).json({ error: 'key and data[] are required' });
      return;
    }
    saveDrawings(db, key, data);
    res.json({ ok: true });
  });

  return app;
}

const isDirectRun = process.argv[1]?.endsWith('server.ts') || process.argv[1]?.endsWith('server.js');
if (isDirectRun) {
  const auth = new AngelAuth();
  const db = openDb();
  const instruments = new InstrumentMaster();
  const candles = new CandleService(db, auth);
  const app = createApp(auth, instruments, candles, db);

  app.listen(PORT, HOST, () => {
    console.log(`Band backend listening on http://${HOST}:${PORT}`);
    void auth.login().then((ok) => {
      console.log(ok ? 'Angel One login succeeded' : `Angel One login skipped/failed: ${auth.getHealth().error}`);
    });
    void instruments.ensureLoaded().catch((err) => {
      console.error('Instrument master preload failed:', err instanceof Error ? err.message : err);
    });
  });
}
