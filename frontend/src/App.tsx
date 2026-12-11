import { useCallback, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Pencil } from 'lucide-react';
import { TopTickerStrip } from './components/TopTickerStrip';
import { DrawingToolbar } from './components/DrawingToolbar';
import { BottomBar, type AxisMode, type RangeKey } from './components/BottomBar';
import { RightSidebar } from './components/RightSidebar';
import { SymbolSearch } from './components/SymbolSearch';
import { ChartPane, type ChartMeta, type ChartPaneHandle, type OhlcReadout } from './components/ChartPane';
import { TIMEFRAMES, type SymbolSelection, type TimeframeKey } from './types';

const DEFAULT_SYMBOL: SymbolSelection = {
  symbol: 'Nifty 50',
  name: 'NIFTY 50',
  token: '99926000',
  exchange: 'NSE',
};

export default function App() {
  const chartPaneRef = useRef<ChartPaneHandle>(null);

  const [symbol, setSymbol] = useState<SymbolSelection>(DEFAULT_SYMBOL);
  const [timeframe, setTimeframe] = useState<TimeframeKey>('1h');
  const [meta, setMeta] = useState<ChartMeta>({ marketOpen: true, hasVolume: true, volumeSource: null });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [ohlc, setOhlc] = useState<OhlcReadout | null>(null);
  const [legendOpen, setLegendOpen] = useState(true);

  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [magnet, setMagnet] = useState(false);
  const [stayInMode, setStayInMode] = useState(false);
  const [locked, setLocked] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [activeRange, setActiveRange] = useState<RangeKey | null>(null);
  const [axisMode, setAxisMode] = useState<AxisMode>('normal');

  const handleSelectSymbol = useCallback((s: SymbolSelection) => setSymbol(s), []);
  const handleOhlcChange = useCallback((v: OhlcReadout) => setOhlc(v), []);
  const handleMetaChange = useCallback((m: ChartMeta) => setMeta(m), []);
  const handleError = useCallback((msg: string | null) => setErrorMsg(msg), []);

  const up = (ohlc?.changePct ?? 0) >= 0;
  const ohlcColor = up ? 'text-[#26a69a]' : 'text-[#ef5350]';

  return (
    <div className="h-screen w-screen bg-[#0b0e11] text-[#d1d4dc] flex flex-col overflow-hidden">
      <TopTickerStrip onSelect={handleSelectSymbol} />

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
        />

        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          {/* Chart Header (15px / 1.0714rem) */}
          <header className="h-[2.6rem] bg-[#131722] border-b border-[#1e222d] px-[0.75rem] flex items-center justify-between gap-[0.75rem] text-[1.0714rem] shrink-0">
            <div className="flex items-center gap-[0.5rem] min-w-0">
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
                    className={`px-[0.5rem] py-[0.15rem] text-[0.9286rem] rounded-xs transition-colors cursor-pointer ${
                      timeframe === tf ? 'bg-[#1e222d] text-[#d1d4dc]' : 'text-[#787b86] hover:text-[#d1d4dc]'
                    }`}
                  >
                    {tf}
                  </button>
                ))}
              </div>

              {!meta.marketOpen && (
                <span className="ml-[0.5rem] px-[0.45rem] py-[0.1rem] text-[0.857rem] border border-[#1e222d] text-[#787b86]">
                  Market closed
                </span>
              )}

              {ohlc && (
                <div className="hidden lg:flex items-center gap-[0.7rem] ml-[0.75rem] text-[0.9286rem] font-mono tabular-nums">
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

            <button
              type="button"
              title="Edit layout"
              className="w-[2rem] h-[2rem] flex items-center justify-center text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#1e222d] rounded-xs transition-colors cursor-pointer"
            >
              <Pencil size={18} strokeWidth={1.5} />
            </button>
          </header>

          {/* Chart Canvas + Indicator Legend */}
          <div className="relative flex-1 min-h-0 bg-[#131722]">
            <ChartPane
              ref={chartPaneRef}
              symbol={symbol}
              timeframe={timeframe}
              magnet={magnet}
              stayInMode={stayInMode}
              onToolChange={setActiveTool}
              onOhlcChange={handleOhlcChange}
              onMetaChange={handleMetaChange}
              onError={handleError}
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
                  {meta.hasVolume && (
                    <div>
                      {meta.volumeSource ? `VWAP (${meta.volumeSource})` : 'VWAP (session)'}{' '}
                      <span className="text-[#f59e0b]">{ohlc?.vwap != null ? ohlc.vwap.toFixed(2) : '—'}</span>
                    </div>
                  )}
                  <div>
                    EMA Cross 9/26{' '}
                    <span className="text-[#2962ff]">{ohlc?.ema9 != null ? ohlc.ema9.toFixed(2) : '—'}</span>{' '}
                    <span className="text-[#f59e0b]">{ohlc?.ema26 != null ? ohlc.ema26.toFixed(2) : '—'}</span>
                  </div>
                  {meta.hasVolume && (
                    <div>
                      {meta.volumeSource ? `Vol/VWAP from ${meta.volumeSource}` : 'Volume'}{' '}
                      <span className="text-[#d1d4dc]">
                        {ohlc?.volume != null ? ohlc.volume.toLocaleString('en-IN') : '—'}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {errorMsg && (
              <div className="absolute top-[0.5rem] right-[5rem] z-20 bg-[#131722] border border-[#ef5350] px-[0.75rem] py-[0.3rem] text-[0.9286rem] text-[#ef5350]">
                {errorMsg}
              </div>
            )}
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
    </div>
  );
}
