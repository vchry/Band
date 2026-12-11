export interface SymbolSelection {
  symbol: string;
  name: string;
  token: string;
  exchange: string;
}

export type TimeframeKey = '1m' | '5m' | '15m' | '1h' | '1D';

export const TIMEFRAMES: Record<
  TimeframeKey,
  { label: string; angelInterval: string; multiplier: number; timespan: 'minute' | 'hour' | 'day'; defaultDays: number }
> = {
  '1m': { label: '1m', angelInterval: 'ONE_MINUTE', multiplier: 1, timespan: 'minute', defaultDays: 5 },
  '5m': { label: '5m', angelInterval: 'FIVE_MINUTE', multiplier: 5, timespan: 'minute', defaultDays: 30 },
  '15m': { label: '15m', angelInterval: 'FIFTEEN_MINUTE', multiplier: 15, timespan: 'minute', defaultDays: 90 },
  '1h': { label: '1h', angelInterval: 'ONE_HOUR', multiplier: 1, timespan: 'hour', defaultDays: 250 },
  '1D': { label: '1D', angelInterval: 'ONE_DAY', multiplier: 1, timespan: 'day', defaultDays: 1825 },
};

export interface QuoteItem {
  label: string;
  symbol: string;
  exchange: string;
  token: string;
  ltp: number | null;
  change: number | null;
  changePct: number | null;
}
