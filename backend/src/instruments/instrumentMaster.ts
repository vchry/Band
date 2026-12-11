import fs from 'node:fs';
import path from 'node:path';

const MASTER_URL = 'https://margincalculator.angelbroking.com/OpenAPI_File/files/OpenAPIScripMaster.json';
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export interface RawScrip {
  token: string;
  symbol: string;
  name: string;
  expiry: string;
  strike: string;
  lotsize: string;
  instrumenttype: string;
  exch_seg: string;
  tick_size: string;
}

export interface InstrumentItem {
  token: string;
  symbol: string;
  name: string;
  exchange: string;
  instrumenttype: string;
  expiry: string;
  strike: string;
  lotsize: string;
}

export interface TickerTarget {
  label: string;
  symbol: string;
  exchange: string;
  token: string;
}

function toItem(r: RawScrip): InstrumentItem {
  return {
    token: r.token,
    symbol: r.symbol,
    name: r.name,
    exchange: r.exch_seg,
    instrumenttype: r.instrumenttype,
    expiry: r.expiry,
    strike: r.strike,
    lotsize: r.lotsize,
  };
}

function parseExpiryMs(expiry: string): number {
  if (!expiry) return Number.MAX_SAFE_INTEGER;
  const ms = Date.parse(expiry);
  return Number.isNaN(ms) ? Number.MAX_SAFE_INTEGER : ms;
}

export class InstrumentMaster {
  private items: InstrumentItem[] = [];
  private loading: Promise<void> | null = null;
  private readonly filePath: string;

  constructor(dataDir = path.resolve(process.cwd(), 'data')) {
    this.filePath = path.join(dataDir, 'OpenAPIScripMaster.json');
  }

  async ensureLoaded(): Promise<void> {
    if (this.items.length > 0 && !this.isStale()) return;
    if (this.loading) return this.loading;
    this.loading = this.load().finally(() => {
      this.loading = null;
    });
    return this.loading;
  }

  private isStale(): boolean {
    try {
      const stat = fs.statSync(this.filePath);
      return Date.now() - stat.mtimeMs > ONE_DAY_MS;
    } catch {
      return true;
    }
  }

  private async load(): Promise<void> {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    let rawText: string | null = null;

    if (!this.isStale()) {
      rawText = fs.readFileSync(this.filePath, 'utf8');
    } else {
      try {
        const res = await fetch(MASTER_URL);
        if (!res.ok) throw new Error(`Master download HTTP ${res.status}`);
        rawText = await res.text();
        fs.writeFileSync(this.filePath, rawText, 'utf8');
      } catch (err) {
        if (fs.existsSync(this.filePath)) {
          rawText = fs.readFileSync(this.filePath, 'utf8');
        } else {
          throw err;
        }
      }
    }

    const parsed = JSON.parse(rawText) as RawScrip[];
    this.items = parsed.map(toItem);
  }

  search(query: string, limit = 25): InstrumentItem[] {
    const q = query.trim().toUpperCase();
    if (!q) {
      return this.items
        .filter((i) => i.instrumenttype === 'AMXIDX' || (i.exchange === 'NSE' && i.symbol.endsWith('-EQ')))
        .slice(0, limit);
    }

    const exact: InstrumentItem[] = [];
    const prefix: InstrumentItem[] = [];
    const contains: InstrumentItem[] = [];

    for (const item of this.items) {
      const sym = item.symbol.toUpperCase();
      const name = item.name.toUpperCase();
      if (sym === q || name === q) {
        exact.push(item);
      } else if (sym.startsWith(q) || name.startsWith(q)) {
        prefix.push(item);
      } else if (sym.includes(q) || name.includes(q)) {
        contains.push(item);
      }
      if (exact.length >= limit) break;
    }

    return [...exact, ...prefix, ...contains].slice(0, limit);
  }

  resolveTickerStrip(): TickerTarget[] {
    const now = Date.now() - ONE_DAY_MS;
    const findIndex = (exchange: string, symbols: string[], fallbackToken: string, label: string): TickerTarget => {
      const hit = this.items.find(
        (i) => i.exchange === exchange && symbols.some((s) => i.symbol.toUpperCase() === s.toUpperCase() || i.name.toUpperCase() === s.toUpperCase())
      );
      return {
        label,
        symbol: hit?.symbol ?? symbols[0],
        exchange,
        token: hit?.token ?? fallbackToken,
      };
    };

    const findNearestMcxFut = (name: string, label: string): TickerTarget | null => {
      const futs = this.items
        .filter((i) => i.exchange === 'MCX' && i.instrumenttype === 'FUTCOM' && i.name.toUpperCase() === name)
        .map((i) => ({ item: i, exp: parseExpiryMs(i.expiry) }))
        .filter((x) => x.exp >= now)
        .sort((a, b) => a.exp - b.exp);
      if (futs.length === 0) return null;
      return {
        label,
        symbol: futs[0].item.symbol,
        exchange: 'MCX',
        token: futs[0].item.token,
      };
    };

    const targets: TickerTarget[] = [
      findIndex('NSE', ['Nifty 50', 'NIFTY'], '99926000', 'NIFTY'),
      findIndex('BSE', ['SENSEX'], '99919000', 'SENSEX'),
    ];
    const crude = findNearestMcxFut('CRUDEOIL', 'CRUDEOIL');
    if (crude) targets.push(crude);
    const natgas = findNearestMcxFut('NATURALGAS', 'NATURALGAS');
    if (natgas) targets.push(natgas);
    targets.push(findIndex('NSE', ['Nifty Bank', 'BANKNIFTY'], '99926009', 'BANKNIFTY'));
    targets.push(findIndex('BSE', ['BANKEX'], '99919012', 'BANKEX'));
    return targets;
  }

  resolveNearestFuture(tokenOrSymbol: string): TickerTarget | null {
    const upper = tokenOrSymbol.trim().toUpperCase();
    const key =
      upper === '99926000' || upper === 'NIFTY 50' || upper === 'NIFTY'
        ? 'NIFTY'
        : upper === '99926009' || upper === 'NIFTY BANK' || upper === 'BANKNIFTY'
          ? 'BANKNIFTY'
          : null;
    if (!key) return null;

    const now = Date.now() - ONE_DAY_MS;
    const futs = this.items
      .filter((i) => i.exchange === 'NFO' && i.instrumenttype === 'FUTIDX' && i.name.toUpperCase() === key)
      .map((i) => ({ item: i, exp: parseExpiryMs(i.expiry) }))
      .filter((x) => x.exp >= now)
      .sort((a, b) => a.exp - b.exp);

    if (futs.length === 0) return null;
    return {
      label: `${key} FUT`,
      symbol: futs[0].item.symbol,
      exchange: 'NFO',
      token: futs[0].item.token,
    };
  }
}
