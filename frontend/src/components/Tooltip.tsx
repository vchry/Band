import { useRef, useState, type ReactNode } from 'react';

export function Tooltip({
  label,
  shortcut,
  side = 'right',
  children,
}: {
  label: string;
  shortcut?: string;
  side?: 'right' | 'top' | 'bottom';
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setOpen(true), 400);
  };

  const hide = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setOpen(false);
  };

  const posClass =
    side === 'right'
      ? 'left-full top-1/2 -translate-y-1/2 ml-2'
      : side === 'top'
        ? 'bottom-full left-1/2 -translate-x-1/2 mb-1.5'
        : 'top-full left-1/2 -translate-x-1/2 mt-1.5';

  return (
    <div className="relative inline-flex" onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}>
      {children}
      {open && (
        <div
          role="tooltip"
          className={`pointer-events-none absolute z-50 ${posClass} whitespace-nowrap bg-[#1e222d] border border-[#2a2e39] px-2 py-1 text-[0.857rem] text-[#d1d4dc] flex items-center gap-1.5`}
        >
          <span>{label}</span>
          {shortcut && (
            <kbd className="px-1 py-0.2 bg-[#0b0e11] border border-[#2a2e39] text-[0.75rem] font-mono text-[#787b86]">
              {shortcut}
            </kbd>
          )}
        </div>
      )}
    </div>
  );
}
