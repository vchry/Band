import { memo, useEffect, useState } from 'react';
import {
  Briefcase,
  GitBranch,
  ClipboardList,
  List,
  Layers,
  Package,
  Wallet,
  X,
} from 'lucide-react';

const PANELS = [
  { id: 'Positions', icon: Briefcase },
  { id: 'Chain', icon: GitBranch },
  { id: 'Orders', icon: ClipboardList },
  { id: 'Watchlist', icon: List },
  { id: 'Depth', icon: Layers },
  { id: 'Holdings', icon: Package },
  { id: 'Balance', icon: Wallet },
] as const;

export const RightSidebar = memo(function RightSidebar() {
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActive(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);

  const activeMeta = PANELS.find((p) => p.id === active);
  const ActiveIcon = activeMeta?.icon;

  return (
    <div className="flex shrink-0">
      {active && (
        <div className="w-60 bg-[#131722] border-l border-[#1e222d] flex flex-col animate-slide-in">
          <div className="h-[2.6rem] px-3 border-b border-[#1e222d] flex items-center justify-between">
            <span className="text-[1rem] font-medium text-[#d1d4dc]">{active}</span>
            <button
              type="button"
              aria-label={`Close ${active}`}
              onClick={() => setActive(null)}
              className="text-[#787b86] hover:text-[#d1d4dc] cursor-pointer focus-visible:outline-1 focus-visible:outline-[#2962ff]"
            >
              <X size={16} strokeWidth={1.5} />
            </button>
          </div>
          <div className="flex-1 flex flex-col items-center justify-center gap-2 p-6 text-center text-[#787b86]">
            {ActiveIcon && <ActiveIcon size={24} strokeWidth={1.5} className="opacity-60" />}
            <span className="text-[0.9286rem] text-[#d1d4dc]">{active}</span>
            <span className="text-[0.857rem]">Coming soon</span>
          </div>
        </div>
      )}

      <aside className="w-[4rem] bg-[#131722] border-l border-[#1e222d] flex flex-col items-center py-[0.5rem] gap-[0.5rem] select-none">
        {PANELS.map((p) => {
          const Icon = p.icon;
          const isOpen = active === p.id;
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={isOpen}
              onClick={() => setActive(isOpen ? null : p.id)}
              className={`w-[3.5rem] py-[0.35rem] flex flex-col items-center gap-[0.2rem] rounded-xs transition-colors cursor-pointer active:scale-95 focus-visible:outline-1 focus-visible:outline-[#2962ff] ${
                isOpen ? 'bg-[#1e222d] text-[#d1d4dc]' : 'text-[#787b86] hover:text-[#d1d4dc]'
              }`}
            >
              <Icon size={22} strokeWidth={1.5} />
              <span className="text-[0.857rem] leading-tight">{p.id}</span>
            </button>
          );
        })}
      </aside>
    </div>
  );
});
