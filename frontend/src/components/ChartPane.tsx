import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useRef } from 'react';
import { init, dispose, type Chart, type KLineData, type OverlayCreate } from 'klinecharts';
import { registerCustomChartExtensions } from '../chart/customOverlays';
import { normalizeCandles } from '../chart/normalizeCandles';
import { TIMEFRAMES, type SymbolSelection, type TimeframeKey } from '../types';
import type { AxisMode, RangeKey } from './BottomBar';

export interface OhlcReadout {
  open: number;
  high: number;
  low: number;
  close: number;
  changePct: number;
  volume: number;
  vwap?: number;
  ema9?: number;
  ema26?: number;
}

export interface ChartMeta {
  marketOpen: boolean;
  hasVolume: boolean;
  volumeSource: string | null;
}

export interface ChartPaneHandle {
  armTool: (tool: string | null) => void;
  setLocked: (locked: boolean) => void;
  setHidden: (hidden: boolean) => void;
  removeAll: () => void;
  zoomIn: () => void;
  scrollToTimestamp: (ms: number) => void;
  setAxisMode: (mode: AxisMode) => void;
  autoFit: () => void;
  selectRange: (r: RangeKey) => void;
}

interface ChartPaneProps {
  symbol: SymbolSelection;
  timeframe: TimeframeKey;
  magnet: boolean;
  stayInMode: boolean;
  onToolChange: (tool: string | null) => void;
  onOhlcChange: (ohlc: OhlcReadout) => void;
  onMetaChange: (meta: ChartMeta) => void;
  onError: (msg: string | null) => void;
}

const RANGE_DAYS: Record<RangeKey, number> = {
  '5y': 1825,
  '1y': 365,
  '3m': 90,
  '1m': 30,
  '5d': 5,
  '1d': 1,
};

const ChartPaneInner = forwardRef<ChartPaneHandle, ChartPaneProps>(function ChartPaneInner(props, ref) {
  const { symbol, timeframe, magnet, stayInMode, onToolChange, onOhlcChange, onMetaChange, onError } = props;
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<Chart | null>(null);
  const pendingOverlayIdRef = useRef<string | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rangeDaysRef = useRef<number | null>(null);
  const hasVolumeRef = useRef<boolean>(true);

  const magnetRef = useRef(magnet);
  magnetRef.current = magnet;
  const stayInModeRef = useRef(stayInMode);
  stayInModeRef.current = stayInMode;
  const symbolRef = useRef(symbol);
  symbolRef.current = symbol;
  const timeframeRef = useRef(timeframe);
  timeframeRef.current = timeframe;

  const drawingKey = () => `${symbolRef.current.exchange}:${symbolRef.current.token}:${timeframeRef.current}`;

  // Debounced 500ms save, triggered only on draw/move end or remove (never on mouse move)
  const scheduleSaveDrawings = useCallback(() => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    const key = drawingKey();
    saveTimerRef.current = setTimeout(() => {
      const chart = chartRef.current;
      if (!chart) return;
      const overlays = chart
        .getOverlays()
        .filter((o) => o.id !== pendingOverlayIdRef.current)
        .map((o) => ({
          name: o.name,
          points: o.points,
          lock: o.lock,
          visible: o.visible,
          extendData: o.extendData,
          styles: o.styles,
        }));
      void fetch('/api/drawings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, data: overlays }),
      }).catch(() => undefined);
    }, 500);
  }, []);

  const attachEvents = useCallback(
    (ov: OverlayCreate, toolName?: string): OverlayCreate => ({
      ...ov,
      onDrawEnd: (e) => {
        if (pendingOverlayIdRef.current === e.overlay.id) pendingOverlayIdRef.current = null;
        scheduleSaveDrawings();
        if (toolName && stayInModeRef.current) {
          setTimeout(() => armToolInternal(toolName), 0);
        } else {
          onToolChange(null);
        }
      },
      onPressedMoveEnd: () => scheduleSaveDrawings(),
      onRemoved: () => scheduleSaveDrawings(),
    }),
    [onToolChange, scheduleSaveDrawings]
  );

  const armToolInternal = useCallback(
    (tool: string | null) => {
      const chart = chartRef.current;
      if (chart && pendingOverlayIdRef.current) {
        chart.removeOverlay({ id: pendingOverlayIdRef.current });
        pendingOverlayIdRef.current = null;
      }
      onToolChange(tool);
      if (!chart || !tool) return;
      const id = chart.createOverlay(
        attachEvents(
          {
            name: tool,
            mode: magnetRef.current ? 'weak_magnet' : 'normal',
            extendData: tool === 'simpleAnnotation' ? 'Note' : tool === 'simpleTag' ? 'Tag' : undefined,
          },
          tool
        )
      );
      pendingOverlayIdRef.current = typeof id === 'string' ? id : null;
    },
    [attachEvents, onToolChange]
  );

  const syncVolumeIndicators = useCallback((hasVol: boolean) => {
    const chart = chartRef.current;
    if (!chart || hasVolumeRef.current === hasVol) return;
    hasVolumeRef.current = hasVol;
    if (hasVol) {
      chart.createIndicator({ name: 'VWAP', paneId: 'candle_pane' }, true);
      chart.createIndicator('VOL', false);
      const volPaneId = chart.getIndicators({ name: 'VOL' })[0]?.paneId;
      if (volPaneId) chart.setPaneOptions({ id: volPaneId, height: 76 });
    } else {
      chart.removeIndicator({ paneId: 'candle_pane', name: 'VWAP' });
      chart.removeIndicator({ name: 'VOL' });
    }
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      armTool: armToolInternal,
      setLocked: (l: boolean) => {
        chartRef.current?.overrideOverlay({ lock: l });
        scheduleSaveDrawings();
      },
      setHidden: (h: boolean) => {
        chartRef.current?.overrideOverlay({ visible: !h });
        scheduleSaveDrawings();
      },
      removeAll: () => {
        pendingOverlayIdRef.current = null;
        chartRef.current?.removeOverlay();
        scheduleSaveDrawings();
      },
      zoomIn: () => chartRef.current?.zoomAtCoordinate(0.2),
      scrollToTimestamp: (ms: number) => chartRef.current?.scrollToTimestamp(ms),
      setAxisMode: (mode: AxisMode) => chartRef.current?.overrideYAxis({ paneId: 'candle_pane', name: mode }),
      autoFit: () => chartRef.current?.scrollToRealTime(),
      selectRange: (r: RangeKey) => {
        rangeDaysRef.current = RANGE_DAYS[r];
        const tf = TIMEFRAMES[timeframeRef.current];
        chartRef.current?.setPeriod({ type: tf.timespan, span: tf.multiplier });
      },
    }),
    [armToolInternal, scheduleSaveDrawings]
  );

  // Create chart ONCE on mount
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    registerCustomChartExtensions();

    const chart = init(el, {
      timezone: 'Asia/Kolkata',
      styles: {
        grid: {
          show: true,
          horizontal: { color: '#1e222d', size: 1, style: 'solid' },
          vertical: { color: '#1e222d', size: 1, style: 'solid' },
        },
        candle: {
          bar: {
            upColor: '#26a69a',
            downColor: '#ef5350',
            noChangeColor: '#787b86',
            upBorderColor: '#26a69a',
            downBorderColor: '#ef5350',
            noChangeBorderColor: '#787b86',
            upWickColor: '#26a69a',
            downWickColor: '#ef5350',
            noChangeWickColor: '#787b86',
          },
          priceMark: {
            last: {
              show: true,
              upColor: '#26a69a',
              downColor: '#ef5350',
              noChangeColor: '#787b86',
              line: { show: true, style: 'dashed', dashedValue: [2, 2], size: 1 },
              text: { show: true, color: '#ffffff', size: 13 },
            },
          },
          tooltip: { showRule: 'none' },
        },
        indicator: {
          tooltip: { showRule: 'none' },
          lines: [
            { color: '#2962ff', size: 1, style: 'solid', smooth: false, dashedValue: [2, 2] },
            { color: '#f59e0b', size: 1, style: 'solid', smooth: false, dashedValue: [2, 2] },
          ],
        },
        xAxis: {
          axisLine: { color: '#1e222d' },
          tickLine: { color: '#1e222d' },
          tickText: { color: '#787b86', family: 'monospace', size: 13 },
        },
        yAxis: {
          axisLine: { color: '#1e222d' },
          tickLine: { color: '#1e222d' },
          tickText: { color: '#787b86', family: 'monospace', size: 13 },
        },
        separator: { color: '#1e222d', size: 1 },
        crosshair: {
          horizontal: { line: { color: '#787b86', style: 'dashed' }, text: { backgroundColor: '#1e222d', size: 13 } },
          vertical: { line: { color: '#787b86', style: 'dashed' }, text: { backgroundColor: '#1e222d', size: 13 } },
        },
      },
    });
    if (!chart) return;
    chartRef.current = chart;

    if (import.meta.env.DEV) {
      const toIst = (ms: number) => new Date(ms + 5.5 * 3600 * 1000).toISOString().replace('Z', '+05:30');
      (window as unknown as Record<string, unknown>).__bandDebug = () => {
        const list = chart.getDataList();
        let firstBreak = -1;
        let breakCount = 0;
        for (let i = 1; i < list.length; i++) {
          if (list[i].timestamp <= list[i - 1].timestamp) {
            if (firstBreak === -1) firstBreak = i;
            breakCount++;
          }
        }
        const info = {
          length: list.length,
          firstIst: list[0] ? toIst(list[0].timestamp) : null,
          lastIst: list.length ? toIst(list[list.length - 1].timestamp) : null,
          lastClose: list.length ? list[list.length - 1].close : null,
          firstBreak,
          breakCount,
        };
        console.log('[bandDebug]', info);
        return info;
      };
    }

    chart.createIndicator({ name: 'VWAP', paneId: 'candle_pane' }, true);
    chart.createIndicator({ name: 'EMA', calcParams: [9, 26], paneId: 'candle_pane' }, true);
    chart.createIndicator('VOL', false);
    const volPaneId = chart.getIndicators({ name: 'VOL' })[0]?.paneId;
    if (volPaneId) chart.setPaneOptions({ id: volPaneId, height: 76 });
    hasVolumeRef.current = true;

    chart.subscribeAction('onCrosshairChange', (data) => {
      const payload = data as { kLineData?: KLineData; dataIndex?: number };
      const k = payload?.kLineData;
      if (!k) return;
      const list = chart.getDataList();
      const idx = payload.dataIndex ?? list.length - 1;
      const prevClose = idx > 0 ? list[idx - 1].close : k.open;
      const changePct = prevClose ? ((k.close - prevClose) / prevClose) * 100 : 0;

      const vwapInd = chart.getIndicators({ paneId: 'candle_pane', name: 'VWAP' })[0] as
        | { result?: Array<{ vwap?: number }> }
        | undefined;
      const emaInd = chart.getIndicators({ paneId: 'candle_pane', name: 'EMA' })[0] as
        | { result?: Array<{ ema1?: number; ema2?: number }> }
        | undefined;

      onOhlcChange({
        open: k.open,
        high: k.high,
        low: k.low,
        close: k.close,
        changePct,
        volume: k.volume ?? 0,
        vwap: vwapInd?.result?.[idx]?.vwap,
        ema9: emaInd?.result?.[idx]?.ema1,
        ema26: emaInd?.result?.[idx]?.ema2,
      });
    });

    chart.setDataLoader({
      getBars: async ({ type, timestamp, callback }) => {
        try {
          onError(null);
          const sym = symbolRef.current;
          const tf = TIMEFRAMES[timeframeRef.current];
          const spanDays = rangeDaysRef.current ?? tf.defaultDays;
          if (type === 'init') rangeDaysRef.current = null;

          const toMs = type === 'backward' && timestamp ? timestamp - 60_000 : Date.now();
          const fromMs = toMs - spanDays * 86_400_000;
          const url = `/api/candles?token=${encodeURIComponent(sym.token)}&exchange=${encodeURIComponent(
            sym.exchange
          )}&interval=${tf.angelInterval}&from=${fromMs}&to=${toMs}`;

          const res = await fetch(url);
          const data = (await res.json()) as {
            candles?: KLineData[];
            marketOpen?: boolean;
            hasVolume?: boolean;
            volumeSource?: string | null;
            error?: string;
          };
          if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

          let bars = normalizeCandles(data.candles ?? [], sym.exchange);
          if (type === 'backward' && timestamp) {
            bars = bars.filter((b) => b.timestamp < timestamp);
          } else if (type === 'init' && bars.length > 1500) {
            bars = bars.slice(-1500);
          }

          if (type === 'init') {
            const hasVol = data.hasVolume ?? bars.some((b) => (b.volume ?? 0) > 0);
            syncVolumeIndicators(hasVol);
            onMetaChange({
              marketOpen: data.marketOpen ?? true,
              hasVolume: hasVol,
              volumeSource: data.volumeSource ?? null,
            });
          }

          callback(bars, { backward: bars.length > 0, forward: false });

          if (type === 'init' && bars.length > 0) {
            const last = bars[bars.length - 1];
            const prev = bars.length > 1 ? bars[bars.length - 2].close : last.open;
            onOhlcChange({
              open: last.open,
              high: last.high,
              low: last.low,
              close: last.close,
              changePct: prev ? ((last.close - prev) / prev) * 100 : 0,
              volume: last.volume ?? 0,
            });
          }

          if (type === 'init') {
            pendingOverlayIdRef.current = null;
            chart.removeOverlay();
            const drRes = await fetch(`/api/drawings?key=${encodeURIComponent(drawingKey())}`);
            if (drRes.ok) {
              const drData = (await drRes.json()) as { drawings?: OverlayCreate[] };
              for (const ov of drData.drawings ?? []) {
                chart.createOverlay(attachEvents(ov));
              }
            }
          }
        } catch (err) {
          onError(err instanceof Error ? err.message : 'Failed to load candles');
          callback([], { backward: false, forward: false });
        }
      },
    });

    const onResize = () => chart.resize();
    window.addEventListener('resize', onResize);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        armToolInternal(null);
      } else if (e.key === 'Delete') {
        chart.removeOverlay();
        scheduleSaveDrawings();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
      dispose(el);
      chartRef.current = null;
    };
  }, [armToolInternal, attachEvents, onError, onMetaChange, onOhlcChange, scheduleSaveDrawings, syncVolumeIndicators]);

  // Reload data ONLY when symbol or timeframe changes
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const tf = TIMEFRAMES[timeframe];
    chart.setSymbol({ ticker: symbol.name, pricePrecision: 2, volumePrecision: 0 });
    chart.setPeriod({ type: tf.timespan, span: tf.multiplier });
  }, [symbol.token, symbol.exchange, symbol.name, timeframe]);

  return <div ref={containerRef} className="w-full h-full" />;
});

export const ChartPane = memo(ChartPaneInner);
