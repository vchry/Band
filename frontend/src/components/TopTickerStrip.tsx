import { useEffect, useState } from 'react';
import type { QuoteItem, SymbolSelection } from '../types';

const FALLBACK_TICKERS: QuoteItem[] = [
  { label: 'NIFTY', symbol: 'Nifty 50', exchange: 'NSE', token: '99926000', ltp: null, change: null, changePct: null },
  { label: 'SENSEX', symbol: 'SENSEX', exchange: 'BSE', token: '99919000', ltp: null, change: null, changePct: null },
  { label: 'CRUDEOIL', symbol: 'CRUDEOIL', exchange: 'MCX', token: '', ltp: null, change: null, changePct: null },
  { label: 'NATURALGAS', symbol: 'NATURALGAS', exchange: 'MCX', token: '', ltp: null, change: null, changePct: null },
  { label: 'BANKNIFTY', symbol: 'Nifty Bank', exchange: 'NSE', token: '99926009', ltp: null, change: null, changePct: null },
  { label: 'BANKEX', symbol: 'BANKEX', exchange: 'BSE', token: '99919012', ltp: null, change: null, changePct: null },
];

export function TopTickerStrip({ onSelect }: { onSelect: (sym: SymbolSelection) => void }) {
  const [quotes, setQuotes] = useState<QuoteItem[]>(FALLBACK_TICKERS);

  useEffect(() => {
    let active = true;
    const load = () => {
      fetch('/api/quotes')
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { quotes?: QuoteItem[] } | null) => {
          if (active && data?.quotes?.length) setQuotes(data.quotes);
        })
        .catch(() => undefined);
    };
    load();
    const id = setInterval(load, 3000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, []);

  return (
    <div className="h-[2.286rem] w-full bg-black border-b border-[#1e222d] flex items-center px-[0.75rem] gap-[1.25rem] overflow-x-auto text-[1rem] tabular-nums select-none shrink-0">
      {quotes.map((q) => {
        const up = (q.change ?? 0) >= 0;
        const color = q.change == null ? 'text-[#787b86]' : up ? 'text-[#26a69a]' : 'text-[#ef5350]';
        return (
          <button
            key={q.label}
            type="button"
            disabled={!q.token}
            onClick={() => q.token && onSelect({ symbol: q.symbol, name: q.label, token: q.token, exchange: q.exchange })}
            className="flex items-center gap-[0.5rem] whitespace-nowrap hover:bg-[#131722] px-[0.4rem] py-[0.15rem] rounded-xs transition-colors disabled:opacity-60 cursor-pointer"
          >
            <span className="text-[#d1d4dc] font-medium">{q.label}</span>
            <span className="text-[#e0e3eb] font-mono">
              {q.ltp != null ? q.ltp.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—'}
            </span>
            <span className={`font-mono ${color}`}>
              {q.change != null && q.changePct != null
                ? `${up ? '+' : ''}${q.change.toFixed(2)} (${up ? '+' : ''}${q.changePct.toFixed(2)}%)`
                : '—'}
            </span>
          </button>
        );
      })}
    </div>
  );
}
