import { useState } from 'react';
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

export function RightSidebar() {
  const [active, setActive] = useState<string | null>(null);

  return (
    <div className="flex shrink-0">
      {active && (
        <div className="w-60 bg-[#131722] border-l border-[#1e222d] flex flex-col">
          <div className="h-9 px-3 border-b border-[#1e222d] flex items-center justify-between">
            <span className="text-xs font-medium text-[#d1d4dc]">{active}</span>
            <button
              type="button"
              onClick={() => setActive(null)}
              className="text-[#787b86] hover:text-[#d1d4dc] cursor-pointer"
            >
              <X size={14} strokeWidth={1.5} />
            </button>
          </div>
          <div className="p-4 text-xs text-[#787b86]">Coming soon</div>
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
              onClick={() => setActive(isOpen ? null : p.id)}
              className={`w-[3.5rem] py-[0.35rem] flex flex-col items-center gap-[0.2rem] rounded-xs transition-colors cursor-pointer ${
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
}
