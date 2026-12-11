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
import { Tooltip } from './Tooltip';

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
  saveStatus?: 'idle' | 'saving' | 'saved' | 'error';
  onRetrySave?: () => void;
}

const TOOLS: Array<{ id: string | null; label: string; shortcut?: string; icon: typeof Crosshair }> = [
  { id: null, label: 'Cursor / Crosshair', shortcut: 'Esc', icon: Crosshair },
  { id: 'segment', label: 'Trend Line', shortcut: 'Alt+T', icon: TrendingUp },
  { id: 'horizontalStraightLine', label: 'Horizontal Line', shortcut: 'Alt+H', icon: Minus },
  { id: 'fibonacciLine', label: 'Fib Retracement', shortcut: 'Alt+F', icon: GitCommitHorizontal },
  { id: 'parallelStraightLine', label: 'Parallel Channel', icon: Columns2 },
  { id: 'rect', label: 'Rectangle', icon: Square },
  { id: 'brush', label: 'Brush / Pencil', icon: Pencil },
  { id: 'simpleAnnotation', label: 'Text Annotation', icon: Type },
  { id: 'simpleTag', label: 'Price Marker', icon: Bookmark },
  { id: 'measure', label: 'Measure Ruler', icon: Ruler },
];

const BTN_BASE =
  'w-[2.857rem] h-[2.857rem] flex items-center justify-center rounded-xs transition-colors cursor-pointer shrink-0 active:scale-95 focus-visible:outline-1 focus-visible:outline-[#2962ff]';

export function DrawingToolbar(props: DrawingToolbarProps) {
  return (
    <aside className="w-[3.2rem] bg-[#131722] border-r border-[#1e222d] flex flex-col items-center py-[0.35rem] gap-[0.2rem] select-none shrink-0">
      {TOOLS.map((t) => {
        const Icon = t.icon;
        const active = props.activeTool === t.id;
        return (
          <Tooltip key={t.label} label={t.label} shortcut={t.shortcut}>
            <button
              type="button"
              aria-label={t.label}
              aria-pressed={active}
              onClick={() => props.onSelectTool(t.id)}
              className={`${BTN_BASE} ${
                active
                  ? 'bg-[#2962ff]/20 text-[#2962ff] ring-1 ring-[#2962ff]/60'
                  : 'text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#1e222d]/60'
              }`}
            >
              <Icon size={22} strokeWidth={1.5} />
            </button>
          </Tooltip>
        );
      })}

      <div className="w-[1.5rem] h-px bg-[#1e222d] my-[0.25rem]" />

      <Tooltip label="Zoom In" shortcut="+">
        <button
          type="button"
          aria-label="Zoom In"
          onClick={props.onZoomIn}
          className={`${BTN_BASE} text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#1e222d]/60`}
        >
          <ZoomIn size={22} strokeWidth={1.5} />
        </button>
      </Tooltip>

      <Tooltip label="Magnet Mode">
        <button
          type="button"
          aria-label="Magnet Mode"
          aria-pressed={props.magnet}
          onClick={props.onToggleMagnet}
          className={`${BTN_BASE} ${
            props.magnet ? 'bg-[#1e222d] text-[#2962ff]' : 'text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#1e222d]/60'
          }`}
        >
          <Magnet size={22} strokeWidth={1.5} />
        </button>
      </Tooltip>

      <Tooltip label="Stay in Drawing Mode">
        <button
          type="button"
          aria-label="Stay in Drawing Mode"
          aria-pressed={props.stayInMode}
          onClick={props.onToggleStayInMode}
          className={`${BTN_BASE} ${
            props.stayInMode ? 'bg-[#1e222d] text-[#2962ff]' : 'text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#1e222d]/60'
          }`}
        >
          <Pin size={22} strokeWidth={1.5} />
        </button>
      </Tooltip>

      <Tooltip label={props.locked ? 'Unlock All Drawings' : 'Lock All Drawings'}>
        <button
          type="button"
          aria-label={props.locked ? 'Unlock All Drawings' : 'Lock All Drawings'}
          aria-pressed={props.locked}
          onClick={props.onToggleLock}
          className={`${BTN_BASE} ${
            props.locked ? 'bg-[#1e222d] text-[#d1d4dc]' : 'text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#1e222d]/60'
          }`}
        >
          <Lock size={22} strokeWidth={1.5} />
        </button>
      </Tooltip>

      <Tooltip label={props.hidden ? 'Show All Drawings' : 'Hide All Drawings'}>
        <button
          type="button"
          aria-label={props.hidden ? 'Show All Drawings' : 'Hide All Drawings'}
          aria-pressed={props.hidden}
          onClick={props.onToggleHide}
          className={`${BTN_BASE} ${
            props.hidden ? 'bg-[#1e222d] text-[#d1d4dc]' : 'text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#1e222d]/60'
          }`}
        >
          {props.hidden ? <EyeOff size={22} strokeWidth={1.5} /> : <Eye size={22} strokeWidth={1.5} />}
        </button>
      </Tooltip>

      <Tooltip label="Remove All Drawings" shortcut="Del">
        <button
          type="button"
          aria-label="Remove All Drawings"
          onClick={props.onRemoveAll}
          className={`${BTN_BASE} text-[#787b86] hover:text-[#ef5350] hover:bg-[#1e222d]/60`}
        >
          <Trash2 size={22} strokeWidth={1.5} />
        </button>
      </Tooltip>

      {props.saveStatus && props.saveStatus !== 'idle' && (
        <div className="mt-auto pb-1 text-[0.72rem] font-mono text-center">
          {props.saveStatus === 'saving' && <span className="text-[#787b86]">Saving</span>}
          {props.saveStatus === 'saved' && <span className="text-[#26a69a]">Saved</span>}
          {props.saveStatus === 'error' && (
            <button type="button" onClick={props.onRetrySave} className="text-[#ef5350] underline cursor-pointer">
              Retry
            </button>
          )}
        </div>
      )}
    </aside>
  );
}
