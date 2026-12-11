import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

export interface CandleRow {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export function openDb(dbPath = path.resolve(process.cwd(), 'data', 'band.db')): Database.Database {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS candles (
      token TEXT NOT NULL,
      exchange TEXT NOT NULL,
      interval TEXT NOT NULL,
      timestamp INTEGER NOT NULL,
      open REAL NOT NULL,
      high REAL NOT NULL,
      low REAL NOT NULL,
      close REAL NOT NULL,
      volume REAL NOT NULL,
      PRIMARY KEY (token, exchange, interval, timestamp)
    );
    CREATE TABLE IF NOT EXISTS drawings (
      key TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);
  migrateDrawingsToPerSymbol(db);
  return db;
}

function migrateDrawingsToPerSymbol(db: Database.Database): void {
  const legacyRows = db
    .prepare("SELECT key, data FROM drawings WHERE key LIKE '%:%:%'")
    .all() as Array<{ key: string; data: string }>;
  if (legacyRows.length === 0) return;

  const tx = db.transaction(() => {
    const bySymbol = new Map<string, Map<string, Record<string, unknown>>>();

    const loadExisting = (symbolKey: string) => {
      let map = bySymbol.get(symbolKey);
      if (map) return map;
      map = new Map();
      const existing = getDrawings(db, symbolKey) as Array<Record<string, unknown>>;
      for (const item of existing) {
        const id = typeof item.id === 'string' && item.id ? item.id : crypto.randomUUID();
        map.set(id, { ...item, id });
      }
      bySymbol.set(symbolKey, map);
      return map;
    };

    for (const row of legacyRows) {
      const parts = row.key.split(':');
      if (parts.length < 3) continue;
      const symbolKey = `${parts[0]}:${parts[1]}`;
      const tf = parts.slice(2).join(':');
      const map = loadExisting(symbolKey);
      try {
        const parsed = JSON.parse(row.data);
        if (Array.isArray(parsed)) {
          for (const raw of parsed) {
            if (!raw || typeof raw !== 'object') continue;
            const item = raw as Record<string, unknown>;
            const id = typeof item.id === 'string' && item.id ? item.id : crypto.randomUUID();
            if (!map.has(id)) {
              map.set(id, { ...item, id, createdOnTimeframe: item.createdOnTimeframe ?? tf });
            }
          }
        }
      } catch {
        // skip malformed legacy row
      }
    }

    for (const [symbolKey, map] of bySymbol.entries()) {
      saveDrawings(db, symbolKey, Array.from(map.values()));
    }
    db.prepare("DELETE FROM drawings WHERE key LIKE '%:%:%'").run();
  });
  tx();
}

export function getCachedCandles(
  db: Database.Database,
  token: string,
  exchange: string,
  interval: string,
  fromMs: number,
  toMs: number
): CandleRow[] {
  return db
    .prepare(
      `SELECT timestamp, open, high, low, close, volume
       FROM candles
       WHERE token = ? AND exchange = ? AND interval = ? AND timestamp >= ? AND timestamp <= ?
       ORDER BY timestamp ASC`
    )
    .all(token, exchange, interval, fromMs, toMs) as CandleRow[];
}

export function saveCandles(
  db: Database.Database,
  token: string,
  exchange: string,
  interval: string,
  rows: CandleRow[]
): void {
  if (rows.length === 0) return;
  const stmt = db.prepare(
    `INSERT OR REPLACE INTO candles (token, exchange, interval, timestamp, open, high, low, close, volume)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const tx = db.transaction((items: CandleRow[]) => {
    for (const c of items) {
      stmt.run(token, exchange, interval, c.timestamp, c.open, c.high, c.low, c.close, c.volume);
    }
  });
  tx(rows);
}

export function getDrawings(db: Database.Database, key: string): unknown[] {
  const row = db.prepare('SELECT data FROM drawings WHERE key = ?').get(key) as { data: string } | undefined;
  if (!row) return [];
  try {
    const parsed = JSON.parse(row.data);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveDrawings(db: Database.Database, key: string, data: unknown[]): void {
  db.prepare('INSERT OR REPLACE INTO drawings (key, data, updated_at) VALUES (?, ?, ?)').run(
    key,
    JSON.stringify(data),
    Date.now()
  );
}
