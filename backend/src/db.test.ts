import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { openDb, getDrawings } from './db.js';

test('openDb migrates legacy per-timeframe drawings to per-symbol deduped by id', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'band-db-'));
  const dbPath = path.join(dir, 'test.db');

  // Seed legacy 3-part keys
  const raw = new Database(dbPath);
  raw.exec('CREATE TABLE drawings (key TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at INTEGER NOT NULL);');
  raw
    .prepare('INSERT INTO drawings (key, data, updated_at) VALUES (?, ?, ?)')
    .run('NSE:99926000:1h', JSON.stringify([{ id: 'd1', name: 'segment', points: [{ timestamp: 1000, value: 25000 }] }]), 1);
  raw
    .prepare('INSERT INTO drawings (key, data, updated_at) VALUES (?, ?, ?)')
    .run(
      'NSE:99926000:5m',
      JSON.stringify([
        { id: 'd1', name: 'segment', points: [{ timestamp: 1000, value: 25000 }] },
        { id: 'd2', name: 'rect', points: [{ timestamp: 2000, value: 25100 }] },
      ]),
      2
    );
  raw.close();

  const db = openDb(dbPath);
  const migrated = getDrawings(db, 'NSE:99926000') as Array<{ id: string; createdOnTimeframe?: string }>;
  assert.equal(migrated.length, 2);
  assert.equal(migrated[0].id, 'd1');
  assert.equal(migrated[0].createdOnTimeframe, '1h');
  assert.equal(migrated[1].id, 'd2');
  assert.equal(migrated[1].createdOnTimeframe, '5m');
  assert.equal(getDrawings(db, 'NSE:99926000:1h').length, 0);

  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
