import { useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import type { SymbolSelection } from '../types';

interface SearchItem {
  token: string;
  symbol: string;
  name: string;
  exchange: string;
  instrumenttype: string;
  expiry: string;
}

export function SymbolSearch({
  current,
  onSelect,
}: {
  current: SymbolSelection;
  onSelect: (sym: SymbolSelection) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<SearchItem[]>([]);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(query)}`)
        .then((r) => (r.ok ? r.json() : { items: [] }))
        .then((d: { items?: SearchItem[] }) => setItems(d.items ?? []))
        .catch(() => setItems([]));
    }, 150);
    return () => clearTimeout(t);
  }, [query, open]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 px-2 py-1 text-xs font-medium text-[#d1d4dc] hover:bg-[#1e222d] rounded-xs transition-colors cursor-pointer"
      >
        <Search size={14} strokeWidth={1.5} className="text-[#787b86]" />
        <span>{current.name}</span>
      </button>

      {open && (
        <div className="absolute left-0 top-8 z-40 w-80 bg-[#131722] border border-[#1e222d]">
          <div className="p-2 border-b border-[#1e222d]">
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search symbol (e.g. NIFTY, RELIANCE)"
              className="w-full bg-[#0b0e11] border border-[#1e222d] px-2 py-1 text-xs text-[#d1d4dc] outline-none focus:border-[#2962ff]"
            />
          </div>
          <div className="max-h-72 overflow-y-auto divide-y divide-[#1e222d]/60">
            {items.map((item) => (
              <button
                key={`${item.exchange}:${item.token}`}
                type="button"
                onClick={() => {
                  onSelect({
                    symbol: item.symbol,
                    name: item.name || item.symbol,
                    token: item.token,
                    exchange: item.exchange,
                  });
                  setOpen(false);
                }}
                className="w-full px-2.5 py-1.5 flex items-center justify-between text-left hover:bg-[#1e222d] transition-colors cursor-pointer"
              >
                <div>
                  <div className="text-xs text-[#d1d4dc]">{item.symbol}</div>
                  <div className="text-[10px] text-[#787b86]">{item.name}</div>
                </div>
                <span className="text-[10px] font-mono text-[#787b86]">{item.exchange}</span>
              </button>
            ))}
            {items.length === 0 && (
              <div className="px-3 py-4 text-xs text-[#787b86]">No matching instruments</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
