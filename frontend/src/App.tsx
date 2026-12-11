import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Eye, EyeOff, Loader2, Pencil, Settings, SlidersHorizontal, X } from 'lucide-react';
import { TopTickerStrip } from './components/TopTickerStrip';
import { DrawingToolbar } from './components/DrawingToolbar';
import { BottomBar, type AxisMode, type RangeKey } from './components/BottomBar';
import { RightSidebar } from './components/RightSidebar';
import { SymbolSearch } from './components/SymbolSearch';
import { ToastStack, type ToastItem } from './components/Toast';
import { Tooltip } from './components/Tooltip';
import {
  ChartPane,
  type ChartMeta,
  type ChartPaneHandle,
  type IndicatorId,
  type IndicatorPrefs,
  type OhlcReadout,
} from './components/ChartPane';
import { TIMEFRAMES, type SymbolSelection, type TimeframeKey } from './types';

const DEFAULT_SYMBOL: SymbolSelection = {
  symbol: 'Nifty 50',
  name: 'NIFTY 50',
  token: '99926000',
  exchange: 'NSE',
};

const STORAGE_KEY = 'band:indicators:v1';

const DEFAULT_INDICATORS: IndicatorPrefs = {
  VOL: { enabled: true, visible: true, params: [] },
  VWAP: { enabled: true, visible: true, params: [] },
  EMA: { enabled: true, visible: true, params: [9, 26] },
  MA: { enabled: false, visible: true, params: [20] },
  BOLL: { enabled: false, visible: true, params: [20, 2] },
  RSI: { enabled: false, visible: true, params: [14] },
  MACD: { enabled: false, visible: true, params: [12, 26, 9] },
};

const INDICATOR_LIST: Array<{ id: IndicatorId; label: string }> = [
  { id: 'VOL', label: 'Volume' },
  { id: 'VWAP', label: 'VWAP' },
  { id: 'EMA', label: 'EMA 9/26' },
  { id: 'MA', label: 'SMA 20' },
  { id: 'BOLL', label: 'Bollinger Bands' },
  { id: 'RSI', label: 'RSI 14' },
  { id: 'MACD', label: 'MACD' },
];

function loadIndicatorPrefs(): IndicatorPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_INDICATORS;
    return { ...DEFAULT_INDICATORS, ...(JSON.parse(raw) as Partial<IndicatorPrefs>) };
  } catch {
    return DEFAULT_INDICATORS;
  }
}

function formatTimeIst(d: Date): string {
  const ist = new Date(d.getTime() + 5.5 * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(ist.getUTCHours())}:${pad(ist.getUTCMinutes())}:${pad(ist.getUTCSeconds())}`;
}

export default function App() {
  const chartPaneRef = useRef<ChartPaneHandle>(null);

  const [symbol, setSymbol] = useState<SymbolSelection>(DEFAULT_SYMBOL);
  const [timeframe, setTimeframe] = useState<TimeframeKey>('1h');
  const [meta, setMeta] = useState<ChartMeta>({ marketOpen: true, hasVolume: true, volumeSource: null, lastUpdatedAt: null });
  const [ohlc, setOhlc] = useState<OhlcReadout | null>(null);
  const [legendOpen, setLegendOpen] = useState(true);
  const [indicatorsOpen, setIndicatorsOpen] = useState(false);
  const [indicators, setIndicators] = useState<IndicatorPrefs>(loadIndicatorPrefs);
  const [indBusy, setIndBusy] = useState(false);
  const [editingInd, setEditingInd] = useState<IndicatorId | null>(null);
  const [paramDraft, setParamDraft] = useState('');

  const [healthState, setHealthState] = useState<'connecting' | 'auth_wait' | 'ok' | 'down'>('connecting');
  const [bootStatus, setBootStatus] = useState('Connecting to server');
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [magnet, setMagnet] = useState(false);
  const [stayInMode, setStayInMode] = useState(false);
  const [locked, setLocked] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [activeRange, setActiveRange] = useState<RangeKey | null>(null);
  const [axisMode, setAxisMode] = useState<AxisMode>('normal');

  const addToast = useCallback((message: string, tone: 'error' | 'info' = 'info') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, message, tone }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4000);
  }, []);

  // Poll /api/health every 5s for backend & Angel One session status
  useEffect(() => {
    let active = true;
    const check = () => {
      fetch('/api/health')
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { auth?: { loggedIn?: boolean; status?: string } } | null) => {
          if (!active) return;
          if (!d) {
            setHealthState('down');
            setBootStatus('Connecting to server');
          } else if (!d.auth?.loggedIn) {
            setHealthState('auth_wait');
            setBootStatus('Logging in to Angel One');
          } else {
            setHealthState('ok');
            setBootStatus('Loading candles');
          }
        })
        .catch(() => {
          if (!active) return;
          setHealthState('down');
          setBootStatus('Connecting to server');
        });
    };
    check();
    const id = setInterval(check, 5000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(indicators));
    } catch {
      // ignore storage quota errors
    }
  }, [indicators]);

  const handleSelectSymbol = useCallback((s: SymbolSelection) => setSymbol(s), []);
  const handleOhlcChange = useCallback((v: OhlcReadout) => setOhlc(v), []);
  const handleMetaChange = useCallback((m: ChartMeta) => setMeta(m), []);

  const withIndicatorSpinner = (fn: () => void) => {
    const t = setTimeout(() => setIndBusy(true), 200);
    fn();
    requestAnimationFrame(() => {
      clearTimeout(t);
      setIndBusy(false);
    });
  };

  const toggleEnabled = (id: IndicatorId) =>
    withIndicatorSpinner(() =>
      setIndicators((prev) => ({ ...prev, [id]: { ...prev[id], enabled: !prev[id].enabled } }))
    );

  const toggleVisible = (id: IndicatorId) =>
    withIndicatorSpinner(() =>
      setIndicators((prev) => ({ ...prev, [id]: { ...prev[id], visible: !prev[id].visible } }))
    );

  const openSettings = (id: IndicatorId) => {
    setEditingInd(id);
    setParamDraft(indicators[id].params.join(', '));
  };

  const saveSettings = (id: IndicatorId) => {
    const nums = paramDraft
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (nums.length > 0) {
      withIndicatorSpinner(() =>
        setIndicators((prev) => ({ ...prev, [id]: { ...prev[id], params: nums } }))
      );
    }
    setEditingInd(null);
  };

  const up = (ohlc?.changePct ?? 0) >= 0;
  const ohlcColor = up ? 'text-[#26a69a]' : 'text-[#ef5350]';

  const dotColor =
    healthState === 'down'
      ? 'bg-[#ef5350]'
      : healthState === 'auth_wait' || healthState === 'connecting'
        ? 'bg-[#f59e0b]'
        : !meta.marketOpen
          ? 'bg-[#787b86]'
          : 'bg-[#26a69a]';

  const dotLabel =
    healthState === 'down'
      ? 'Disconnected from backend'
      : healthState === 'auth_wait'
        ? 'Reconnecting to Angel One'
        : !meta.marketOpen
          ? 'Market closed'
          : 'Live';

  const visibleLegendIds = INDICATOR_LIST.filter(({ id }) => {
    if (!indicators[id].enabled) return false;
    if ((id === 'VOL' || id === 'VWAP') && !meta.hasVolume) return false;
    if (id === 'VWAP' && timeframe === '1D') return false;
    return true;
  });

  return (
    <div className="h-screen w-screen bg-[#0b0e11] text-[#d1d4dc] flex flex-col overflow-hidden">
      <TopTickerStrip onSelect={handleSelectSymbol} />

      {(healthState === 'down' || healthState === 'auth_wait') && (
        <div
          role="status"
          aria-live="polite"
          className="h-6 bg-[#1e222d] border-b border-[#2a2e39] px-3 flex items-center gap-2 text-[0.857rem] text-[#f59e0b] shrink-0"
        >
          <Loader2 size={12} className="animate-spin" />
          <span>
            {healthState === 'down'
              ? 'Backend unreachable — reconnecting…'
              : 'Reconnecting to Angel One…'}
          </span>
        </div>
      )}

      <div className="flex-1 flex min-h-0">
        <DrawingToolbar
          activeTool={activeTool}
          onSelectTool={(t) => chartPaneRef.current?.armTool(t)}
          magnet={magnet}
          onToggleMagnet={() => setMagnet((v) => !v)}
          stayInMode={stayInMode}
          onToggleStayInMode={() => setStayInMode((v) => !v)}
          locked={locked}
          onToggleLock={() => {
            const next = !locked;
            setLocked(next);
            chartPaneRef.current?.setLocked(next);
          }}
          hidden={hidden}
          onToggleHide={() => {
            const next = !hidden;
            setHidden(next);
            chartPaneRef.current?.setHidden(next);
          }}
          onZoomIn={() => chartPaneRef.current?.zoomIn()}
          onRemoveAll={() => chartPaneRef.current?.removeAll()}
          saveStatus={saveStatus}
          onRetrySave={() => chartPaneRef.current?.retrySave()}
        />

        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          {/* Chart Header (fixed height 2.6rem, 15px text) */}
          <header className="h-[2.6rem] bg-[#131722] border-b border-[#1e222d] px-[0.75rem] flex items-center justify-between gap-[0.75rem] text-[1.0714rem] shrink-0">
            <div className="flex items-center gap-[0.5rem] min-w-0">
              <Tooltip
                side="bottom"
                label={`${dotLabel}${meta.lastUpdatedAt ? ` · Last updated ${formatTimeIst(meta.lastUpdatedAt)}` : ''}`}
              >
                <span className={`inline-block w-2 h-2 rounded-full shrink-0 ${dotColor}`} />
              </Tooltip>

              <SymbolSearch current={symbol} onSelect={handleSelectSymbol} />
              <span className="text-[#787b86]">·</span>
              <span className="text-[#787b86]">{timeframe}</span>
              <span className="text-[#787b86]">·</span>
              <span className="text-[#787b86]">{symbol.exchange}</span>

              <div className="w-px h-[1rem] bg-[#1e222d] mx-[0.25rem]" />

              <div className="flex items-center gap-[0.15rem]">
                {(Object.keys(TIMEFRAMES) as TimeframeKey[]).map((tf) => (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => setTimeframe(tf)}
                    className={`px-[0.5rem] py-[0.15rem] text-[0.9286rem] rounded-xs transition-colors cursor-pointer active:scale-95 focus-visible:outline-1 focus-visible:outline-[#2962ff] ${
                      timeframe === tf ? 'bg-[#1e222d] text-[#d1d4dc]' : 'text-[#787b86] hover:text-[#d1d4dc]'
                    }`}
                  >
                    {tf}
                  </button>
                ))}
              </div>

              <div className="w-px h-[1rem] bg-[#1e222d] mx-[0.25rem]" />

              {/* Indicators Popover Button */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setIndicatorsOpen((v) => !v)}
                  className="flex items-center gap-[0.35rem] px-[0.5rem] py-[0.15rem] text-[0.9286rem] text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#1e222d] active:scale-95 rounded-xs transition-colors cursor-pointer focus-visible:outline-1 focus-visible:outline-[#2962ff]"
                >
                  {indBusy ? (
                    <Loader2 size={14} className="animate-spin text-[#2962ff]" />
                  ) : (
                    <SlidersHorizontal size={14} strokeWidth={1.5} />
                  )}
                  <span>Indicators</span>
                </button>
                {indicatorsOpen && (
                  <div className="absolute left-0 top-[2rem] z-40 w-[13rem] bg-[#131722] border border-[#1e222d] p-[0.4rem] text-[0.9286rem]">
                    {INDICATOR_LIST.map(({ id, label }) => (
                      <label
                        key={id}
                        className="flex items-center gap-[0.5rem] px-[0.4rem] py-[0.3rem] hover:bg-[#1e222d] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={indicators[id].enabled}
                          onChange={() => toggleEnabled(id)}
                          className="accent-[#2962ff]"
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              {!meta.marketOpen && (
                <span className="ml-[0.35rem] px-[0.45rem] py-[0.1rem] text-[0.857rem] border border-[#1e222d] text-[#787b86] whitespace-nowrap">
                  Market closed
                </span>
              )}

              {meta.lastUpdatedAt && (
                <span className="hidden xl:inline text-[0.785rem] font-mono text-[#787b86] whitespace-nowrap">
                  Last updated {formatTimeIst(meta.lastUpdatedAt)}
                </span>
              )}

              {ohlc && (
                <div className="hidden lg:flex items-center gap-[0.7rem] ml-[0.5rem] text-[0.9286rem] font-mono tabular-nums">
                  <span className="text-[#787b86]">
                    O <span className={ohlcColor}>{ohlc.open.toFixed(2)}</span>
                  </span>
                  <span className="text-[#787b86]">
                    H <span className={ohlcColor}>{ohlc.high.toFixed(2)}</span>
                  </span>
                  <span className="text-[#787b86]">
                    L <span className={ohlcColor}>{ohlc.low.toFixed(2)}</span>
                  </span>
                  <span className="text-[#787b86]">
                    C <span className={ohlcColor}>{ohlc.close.toFixed(2)}</span>
                  </span>
                  <span className={ohlcColor}>
                    {up ? '+' : ''}
                    {ohlc.changePct.toFixed(2)}%
                  </span>
                </div>
              )}
            </div>

            <Tooltip label="Edit layout" side="bottom">
              <button
                type="button"
                aria-label="Edit layout"
                className="w-[2rem] h-[2rem] flex items-center justify-center text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#1e222d] active:scale-95 rounded-xs transition-colors cursor-pointer focus-visible:outline-1 focus-visible:outline-[#2962ff]"
              >
                <Pencil size={18} strokeWidth={1.5} />
              </button>
            </Tooltip>
          </header>

          {/* Chart Canvas + Indicator Legend */}
          <div className="relative flex-1 min-h-0 bg-[#131722]">
            <ChartPane
              ref={chartPaneRef}
              symbol={symbol}
              timeframe={timeframe}
              magnet={magnet}
              stayInMode={stayInMode}
              indicators={indicators}
              bootStatus={bootStatus}
              onToolChange={setActiveTool}
              onOhlcChange={handleOhlcChange}
              onMetaChange={handleMetaChange}
              onSaveStatusChange={setSaveStatus}
              onToast={addToast}
            />

            <div className="absolute top-[0.5rem] left-[0.75rem] z-10 pointer-events-auto text-[0.857rem] font-mono tabular-nums select-none">
              <button
                type="button"
                onClick={() => setLegendOpen((v) => !v)}
                className="flex items-center gap-[0.25rem] text-[#787b86] hover:text-[#d1d4dc] cursor-pointer"
              >
                {legendOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <span>Indicators</span>
              </button>
              {legendOpen && (
                <div className="mt-[0.2rem] space-y-[0.15rem] text-[#787b86]">
                  {visibleLegendIds.map(({ id, label }) => {
                    const pref = indicators[id];
                    const dimmed = !pref.visible ? 'opacity-45' : '';
                    return (
                      <div key={id} className={`group flex items-center gap-[0.5rem] ${dimmed}`}>
                        <span className="flex items-center gap-[0.35rem]">
                          {id === 'VWAP' && (
                            <>
                              <span className="inline-block w-2 h-2 bg-[#a855f7]" />
                              <span>{meta.volumeSource ? `VWAP (${meta.volumeSource})` : 'VWAP (session)'}</span>
                              <span className="text-[#a855f7]">{ohlc?.vwap != null ? ohlc.vwap.toFixed(2) : '—'}</span>
                            </>
                          )}
                          {id === 'EMA' && (
                            <>
                              <span className="inline-block w-2 h-2 bg-[#2962ff]" />
                              <span>EMA {pref.params.join('/')}</span>
                              <span className="text-[#2962ff]">{ohlc?.ema9 != null ? ohlc.ema9.toFixed(2) : '—'}</span>
                              <span className="text-[#f59e0b]">{ohlc?.ema26 != null ? ohlc.ema26.toFixed(2) : '—'}</span>
                            </>
                          )}
                          {id === 'VOL' && (
                            <>
                              <span>{meta.volumeSource ? `Vol/VWAP from ${meta.volumeSource}` : 'Volume'}</span>
                              <span className="text-[#d1d4dc]">
                                {ohlc?.volume != null ? ohlc.volume.toLocaleString('en-IN') : '—'}
                              </span>
                            </>
                          )}
                          {id !== 'VWAP' && id !== 'EMA' && id !== 'VOL' && (
                            <span>
                              {label} {pref.params.length > 0 ? `(${pref.params.join(', ')})` : ''}
                            </span>
                          )}
                        </span>

                        <span className="hidden group-hover:inline-flex items-center gap-[0.25rem]">
                          <button
                            type="button"
                            title={pref.visible ? 'Hide' : 'Show'}
                            onClick={() => toggleVisible(id)}
                            className="hover:text-[#d1d4dc] cursor-pointer"
                          >
                            {pref.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                          </button>
                          {pref.params.length > 0 && (
                            <button
                              type="button"
                              title="Settings"
                              onClick={() => openSettings(id)}
                              className="hover:text-[#d1d4dc] cursor-pointer"
                            >
                              <Settings size={12} />
                            </button>
                          )}
                          <button
                            type="button"
                            title="Remove"
                            onClick={() => toggleEnabled(id)}
                            className="hover:text-[#ef5350] cursor-pointer"
                          >
                            <X size={12} />
                          </button>
                        </span>

                        {editingInd === id && (
                          <span className="inline-flex items-center gap-1 ml-1">
                            <input
                              value={paramDraft}
                              onChange={(e) => setParamDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveSettings(id);
                                if (e.key === 'Escape') setEditingInd(null);
                              }}
                              className="w-20 bg-[#0b0e11] border border-[#1e222d] px-1 text-[#d1d4dc]"
                            />
                            <button
                              type="button"
                              onClick={() => saveSettings(id)}
                              className="px-1 bg-[#1e222d] text-[#d1d4dc] cursor-pointer"
                            >
                              OK
                            </button>
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <BottomBar
            activeRange={activeRange}
            onSelectRange={(r) => {
              setActiveRange(r);
              chartPaneRef.current?.selectRange(r);
            }}
            onGoToDate={(dateStr) => {
              const ms = Date.parse(dateStr);
              if (!Number.isNaN(ms)) chartPaneRef.current?.scrollToTimestamp(ms);
            }}
            axisMode={axisMode}
            onSetAxisMode={(mode) => {
              setAxisMode(mode);
              chartPaneRef.current?.setAxisMode(mode);
            }}
            onAutoFit={() => chartPaneRef.current?.autoFit()}
          />
        </div>

        <RightSidebar />
      </div>

      <ToastStack items={toasts} onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />
    </div>
  );
}
