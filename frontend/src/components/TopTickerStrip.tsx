import { memo, useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import type { QuoteItem, SymbolSelection } from '../types';

const FALLBACK_LABELS = ['NIFTY', 'SENSEX', 'CRUDEOIL', 'NATURALGAS', 'BANKNIFTY', 'BANKEX'];

export const TopTickerStrip = memo(function TopTickerStrip({
  onSelect,
}: {
  onSelect: (sym: SymbolSelection) => void;
}) {
  const [quotes, setQuotes] = useState<QuoteItem[] | null>(null);
  const [flashMap, setFlashMap] = useState<Record<string, 'up' | 'down'>>({});
  const [stale, setStale] = useState(false);
  const prevLtpRef = useRef<Record<string, number | null>>({});
  const lastOkRef = useRef<number>(Date.now());
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    const load = () => {
      fetch('/api/quotes')
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { quotes?: QuoteItem[] } | null) => {
          if (!active || !data?.quotes?.length) return;
          lastOkRef.current = Date.now();
          setStale(false);

          const nextFlash: Record<string, 'up' | 'down'> = {};
          for (const q of data.quotes) {
            const prev = prevLtpRef.current[q.label];
            if (prev != null && q.ltp != null && q.ltp !== prev) {
              nextFlash[q.label] = q.ltp > prev ? 'up' : 'down';
            }
            prevLtpRef.current[q.label] = q.ltp;
          }

          if (rafRef.current) cancelAnimationFrame(rafRef.current);
          rafRef.current = requestAnimationFrame(() => {
            if (!active) return;
            setQuotes(data.quotes!);
            if (Object.keys(nextFlash).length > 0) {
              setFlashMap(nextFlash);
              setTimeout(() => active && setFlashMap({}), 650);
            }
          });
        })
        .catch(() => undefined);
    };

    load();
    const id = setInterval(load, 3000);
    const staleTimer = setInterval(() => {
      if (active) setStale(Date.now() - lastOkRef.current > 15_000);
    }, 3000);

    return () => {
      active = false;
      clearInterval(id);
      clearInterval(staleTimer);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return (
    <div className="h-[2.286rem] w-full bg-black border-b border-[#1e222d] flex items-center justify-between px-[0.75rem] text-[1rem] tabular-nums select-none shrink-0">
      <div className={`flex items-center gap-[1.25rem] overflow-x-auto ${stale ? 'opacity-55' : ''}`}>
        {quotes === null
          ? FALLBACK_LABELS.map((label) => (
              <div key={label} className="flex items-center gap-[0.5rem] whitespace-nowrap">
                <span className="text-[#787b86] font-medium">{label}</span>
                <span className="inline-block w-16 h-3.5 bg-[#1e222d] animate-shimmer" />
              </div>
            ))
          : quotes.map((q) => {
              const up = (q.change ?? 0) >= 0;
              const color = q.change == null ? 'text-[#787b86]' : up ? 'text-[#26a69a]' : 'text-[#ef5350]';
              const flashClass =
                flashMap[q.label] === 'up'
                  ? 'animate-flash-up'
                  : flashMap[q.label] === 'down'
                    ? 'animate-flash-down'
                    : '';
              return (
                <button
                  key={q.label}
                  type="button"
                  disabled={!q.token}
                  onClick={() => q.token && onSelect({ symbol: q.symbol, name: q.label, token: q.token, exchange: q.exchange })}
                  className={`flex items-center gap-[0.5rem] whitespace-nowrap hover:bg-[#131722] active:scale-[0.98] px-[0.4rem] py-[0.15rem] rounded-xs transition-colors disabled:opacity-60 cursor-pointer focus-visible:outline-1 focus-visible:outline-[#2962ff] ${flashClass}`}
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

      {stale && (
        <span
          title="Ticker quotes older than 15 seconds"
          className="flex items-center gap-1 text-[0.785rem] text-[#787b86] shrink-0 pl-2"
        >
          <Clock size={12} strokeWidth={1.5} />
          <span>Stale</span>
        </span>
      )}
    </div>
  );
});
