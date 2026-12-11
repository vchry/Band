import {
  Crosshair,
  TrendingUp,
  Minus,
  GitCommitHorizontal,
  Columns2,
  Square,
  Pencil,
  Type,
  Bookmark,
  Ruler,
  ZoomIn,
  Magnet,
  Pin,
  Lock,
  EyeOff,
  Eye,
  Trash2,
} from 'lucide-react';

export interface DrawingToolbarProps {
  activeTool: string | null;
  onSelectTool: (tool: string | null) => void;
  magnet: boolean;
  onToggleMagnet: () => void;
  stayInMode: boolean;
  onToggleStayInMode: () => void;
  locked: boolean;
  onToggleLock: () => void;
  hidden: boolean;
  onToggleHide: () => void;
  onZoomIn: () => void;
  onRemoveAll: () => void;
}

const TOOLS: Array<{ id: string | null; label: string; icon: typeof Crosshair }> = [
  { id: null, label: 'Cursor / Crosshair (Esc)', icon: Crosshair },
  { id: 'segment', label: 'Trend Line', icon: TrendingUp },
  { id: 'horizontalStraightLine', label: 'Horizontal Line', icon: Minus },
  { id: 'fibonacciLine', label: 'Fib Retracement', icon: GitCommitHorizontal },
  { id: 'parallelStraightLine', label: 'Parallel Channel / Pattern', icon: Columns2 },
  { id: 'rect', label: 'Rectangle', icon: Square },
  { id: 'brush', label: 'Brush / Pencil', icon: Pencil },
  { id: 'simpleAnnotation', label: 'Text Annotation', icon: Type },
  { id: 'simpleTag', label: 'Price Marker', icon: Bookmark },
  { id: 'measure', label: 'Measure Ruler', icon: Ruler },
];

export function DrawingToolbar(props: DrawingToolbarProps) {
  return (
    <aside className="w-[3.2rem] bg-[#131722] border-r border-[#1e222d] flex flex-col items-center py-[0.35rem] gap-[0.2rem] select-none shrink-0 overflow-y-auto">
      {TOOLS.map((t) => {
        const Icon = t.icon;
        const active = props.activeTool === t.id;
        return (
          <button
            key={t.label}
            type="button"
            title={t.label}
            onClick={() => props.onSelectTool(t.id)}
            className={`w-[2.857rem] h-[2.857rem] flex items-center justify-center rounded-xs transition-colors cursor-pointer shrink-0 ${
              active
                ? 'bg-[#1e222d] text-[#d1d4dc]'
                : 'text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#1e222d]/60'
            }`}
          >
            <Icon size={22} strokeWidth={1.5} />
          </button>
        );
      })}

      <div className="w-[1.5rem] h-px bg-[#1e222d] my-[0.25rem]" />

      <button
        type="button"
        title="Zoom In"
        onClick={props.onZoomIn}
        className="w-[2.857rem] h-[2.857rem] flex items-center justify-center rounded-xs text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#1e222d]/60 transition-colors cursor-pointer shrink-0"
      >
        <ZoomIn size={22} strokeWidth={1.5} />
      </button>

      <button
        type="button"
        title="Magnet Mode"
        onClick={props.onToggleMagnet}
        className={`w-[2.857rem] h-[2.857rem] flex items-center justify-center rounded-xs transition-colors cursor-pointer shrink-0 ${
          props.magnet ? 'bg-[#1e222d] text-[#2962ff]' : 'text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#1e222d]/60'
        }`}
      >
        <Magnet size={22} strokeWidth={1.5} />
      </button>

      <button
        type="button"
        title="Stay in Drawing Mode"
        onClick={props.onToggleStayInMode}
        className={`w-[2.857rem] h-[2.857rem] flex items-center justify-center rounded-xs transition-colors cursor-pointer shrink-0 ${
          props.stayInMode ? 'bg-[#1e222d] text-[#2962ff]' : 'text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#1e222d]/60'
        }`}
      >
        <Pin size={22} strokeWidth={1.5} />
      </button>

      <button
        type="button"
        title={props.locked ? 'Unlock All Drawings' : 'Lock All Drawings'}
        onClick={props.onToggleLock}
        className={`w-[2.857rem] h-[2.857rem] flex items-center justify-center rounded-xs transition-colors cursor-pointer shrink-0 ${
          props.locked ? 'bg-[#1e222d] text-[#d1d4dc]' : 'text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#1e222d]/60'
        }`}
      >
        <Lock size={22} strokeWidth={1.5} />
      </button>

      <button
        type="button"
        title={props.hidden ? 'Show All Drawings' : 'Hide All Drawings'}
        onClick={props.onToggleHide}
        className={`w-[2.857rem] h-[2.857rem] flex items-center justify-center rounded-xs transition-colors cursor-pointer shrink-0 ${
          props.hidden ? 'bg-[#1e222d] text-[#d1d4dc]' : 'text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#1e222d]/60'
        }`}
      >
        {props.hidden ? <EyeOff size={22} strokeWidth={1.5} /> : <Eye size={22} strokeWidth={1.5} />}
      </button>

      <button
        type="button"
        title="Remove All Drawings"
        onClick={props.onRemoveAll}
        className="w-[2.857rem] h-[2.857rem] flex items-center justify-center rounded-xs text-[#787b86] hover:text-[#ef5350] hover:bg-[#1e222d]/60 transition-colors cursor-pointer shrink-0"
      >
        <Trash2 size={22} strokeWidth={1.5} />
      </button>
    </aside>
  );
}
