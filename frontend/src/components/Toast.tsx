import { X } from 'lucide-react';

export interface ToastItem {
  id: string;
  message: string;
  tone?: 'error' | 'info';
}

export function ToastStack({ items, onDismiss }: { items: ToastItem[]; onDismiss: (id: string) => void }) {
  if (items.length === 0) return null;
  return (
    <div className="fixed bottom-10 right-16 z-50 flex flex-col gap-2 max-w-sm">
      {items.map((t) => (
        <div
          key={t.id}
          role="status"
          className={`flex items-center justify-between gap-3 px-3 py-2 bg-[#131722] border text-[0.9286rem] ${
            t.tone === 'error' ? 'border-[#ef5350] text-[#ef5350]' : 'border-[#2a2e39] text-[#d1d4dc]'
          }`}
        >
          <span>{t.message}</span>
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            className="text-[#787b86] hover:text-[#d1d4dc] cursor-pointer"
          >
            <X size={14} strokeWidth={1.5} />
          </button>
        </div>
      ))}
    </div>
  );
}
