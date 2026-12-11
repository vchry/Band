import { useEffect, useState } from 'react';
import { Calendar } from 'lucide-react';

export type RangeKey = '5y' | '1y' | '3m' | '1m' | '5d' | '1d';
export type AxisMode = 'normal' | 'percentage' | 'log';

const RANGES: RangeKey[] = ['5y', '1y', '3m', '1m', '5d', '1d'];

function formatIstClock(date: Date): string {
  const ist = new Date(date.getTime() + 5.5 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(ist.getUTCHours())}:${pad(ist.getUTCMinutes())}:${pad(ist.getUTCSeconds())} UTC+5:30`;
}

export interface BottomBarProps {
  activeRange: RangeKey | null;
  onSelectRange: (r: RangeKey) => void;
  onGoToDate: (dateStr: string) => void;
  axisMode: AxisMode;
  onSetAxisMode: (mode: AxisMode) => void;
  onAutoFit: () => void;
}

export function BottomBar(props: BottomBarProps) {
  const [clock, setClock] = useState(() => formatIstClock(new Date()));
  const [showDate, setShowDate] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setClock(formatIstClock(new Date())), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="h-[2.286rem] bg-[#131722] border-t border-[#1e222d] px-[0.5rem] flex items-center justify-between text-[0.9286rem] text-[#787b86] select-none shrink-0">
      <div className="flex items-center gap-1 relative">
        {RANGES.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => props.onSelectRange(r)}
            className={`px-2 py-0.5 rounded-xs transition-colors cursor-pointer ${
              props.activeRange === r ? 'bg-[#1e222d] text-[#d1d4dc]' : 'hover:text-[#d1d4dc]'
            }`}
          >
            {r}
          </button>
        ))}

        <div className="w-px h-3.5 bg-[#1e222d] mx-1" />

        <button
          type="button"
          title="Go to date"
          onClick={() => setShowDate((v) => !v)}
          className="p-1 rounded-xs hover:text-[#d1d4dc] hover:bg-[#1e222d]/60 transition-colors cursor-pointer"
        >
          <Calendar size={14} strokeWidth={1.5} />
        </button>

        {showDate && (
          <div className="absolute bottom-7 left-32 z-30 bg-[#131722] border border-[#1e222d] p-2">
            <input
              type="date"
              onChange={(e) => {
                if (e.target.value) {
                  props.onGoToDate(e.target.value);
                  setShowDate(false);
                }
              }}
              className="bg-[#0b0e11] border border-[#1e222d] text-[#d1d4dc] text-xs px-1.5 py-1"
            />
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 font-mono tabular-nums">
        <span className="text-[#787b86]">{clock}</span>
        <div className="w-px h-3.5 bg-[#1e222d]" />
        <button
          type="button"
          onClick={() => props.onSetAxisMode(props.axisMode === 'percentage' ? 'normal' : 'percentage')}
          className={`px-1.5 py-0.5 rounded-xs transition-colors cursor-pointer ${
            props.axisMode === 'percentage' ? 'bg-[#1e222d] text-[#d1d4dc]' : 'hover:text-[#d1d4dc]'
          }`}
        >
          %
        </button>
        <button
          type="button"
          onClick={() => props.onSetAxisMode(props.axisMode === 'log' ? 'normal' : 'log')}
          className={`px-1.5 py-0.5 rounded-xs transition-colors cursor-pointer ${
            props.axisMode === 'log' ? 'bg-[#1e222d] text-[#d1d4dc]' : 'hover:text-[#d1d4dc]'
          }`}
        >
          log
        </button>
        <button
          type="button"
          onClick={props.onAutoFit}
          className="px-1.5 py-0.5 rounded-xs hover:text-[#d1d4dc] transition-colors cursor-pointer"
        >
          auto
        </button>
      </div>
    </div>
  );
}
