import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { init, dispose, type Chart, type KLineData, type OverlayCreate } from 'klinecharts';
import { ZoomIn, ZoomOut, ChevronLeft, ChevronRight, RotateCcw, Loader2, AlertCircle } from 'lucide-react';
import { registerCustomChartExtensions } from '../chart/customOverlays';
import { normalizeCandles } from '../chart/normalizeCandles';
import { TIMEFRAMES, type SymbolSelection, type TimeframeKey } from '../types';
import type { AxisMode, RangeKey } from './BottomBar';

export type IndicatorId = 'VOL' | 'VWAP' | 'EMA' | 'MA' | 'BOLL' | 'RSI' | 'MACD';

export interface IndicatorPref {
  enabled: boolean;
  visible: boolean;
  params: number[];
}

export type IndicatorPrefs = Record<IndicatorId, IndicatorPref>;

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
  lastUpdatedAt: Date | null;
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
  retrySave: () => void;
}

interface ChartPaneProps {
  symbol: SymbolSelection;
  timeframe: TimeframeKey;
  magnet: boolean;
  stayInMode: boolean;
  indicators: IndicatorPrefs;
  bootStatus: string;
  onToolChange: (tool: string | null) => void;
  onOhlcChange: (ohlc: OhlcReadout) => void;
  onMetaChange: (meta: ChartMeta) => void;
  onSaveStatusChange: (status: 'idle' | 'saving' | 'saved' | 'error') => void;
  onToast: (msg: string, tone?: 'error' | 'info') => void;
}

const RANGE_DAYS: Record<RangeKey, number> = {
  '5y': 1825,
  '1y': 365,
  '3m': 90,
  '1m': 30,
  '5d': 5,
  '1d': 1,
};

const TF_INTERVAL_MS: Record<TimeframeKey, number> = {
  '1m': 60_000,
  '5m': 5 * 60_000,
  '15m': 15 * 60_000,
  '1h': 60 * 60_000,
  '1D': 24 * 60 * 60_000,
};

const SKELETON_BARS = [42, 58, 48, 66, 52, 74, 62, 70, 55, 64, 78, 60, 49, 68, 72, 58, 65, 80, 70, 75, 62, 69, 76, 84];

interface SavedDrawing {
  id: string;
  name: string;
  points: Array<{ timestamp: number; value: number }>;
  lock?: boolean;
  visible?: boolean;
  extendData?: unknown;
  styles?: unknown;
  createdOnTimeframe?: string;
}

function findNearestCandleIdx(candles: KLineData[], ts: number): number {
  let lo = 0;
  let hi = candles.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (candles[mid].timestamp < ts) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && Math.abs(candles[lo - 1].timestamp - ts) <= Math.abs(candles[lo].timestamp - ts)) {
    return lo - 1;
  }
  return lo;
}

function mapPointToChart(
  pt: { timestamp: number; value: number },
  candles: KLineData[],
  barMs: number
): { timestamp?: number; dataIndex?: number; value: number } {
  if (candles.length === 0) return { timestamp: pt.timestamp, value: pt.value };
  const firstTs = candles[0].timestamp;
  const lastTs = candles[candles.length - 1].timestamp;
  if (pt.timestamp < firstTs) return { dataIndex: -Math.round((firstTs - pt.timestamp) / barMs), value: pt.value };
  if (pt.timestamp > lastTs) return { dataIndex: candles.length - 1 + Math.round((pt.timestamp - lastTs) / barMs), value: pt.value };
  return { timestamp: candles[findNearestCandleIdx(candles, pt.timestamp)].timestamp, value: pt.value };
}

function mapPointToTimestamp(
  p: { timestamp?: number; dataIndex?: number; value?: number },
  candles: KLineData[],
  barMs: number
): { timestamp: number; value: number } | null {
  if (p.value == null) return null;
  if (p.dataIndex != null && candles.length > 0) {
    if (p.dataIndex >= 0 && p.dataIndex < candles.length) return { timestamp: candles[p.dataIndex].timestamp, value: p.value };
    if (p.dataIndex < 0) return { timestamp: candles[0].timestamp + p.dataIndex * barMs, value: p.value };
    return { timestamp: candles[candles.length - 1].timestamp + (p.dataIndex - (candles.length - 1)) * barMs, value: p.value };
  }
  if (p.timestamp != null) return { timestamp: p.timestamp, value: p.value };
  return null;
}

async function fetchJsonWithRetry<T>(url: string, signal: AbortSignal, retries = 2, timeoutMs = 15_000): Promise<T> {
  let delay = 500;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const timeoutAc = new AbortController();
    const onAbort = () => timeoutAc.abort();
    signal.addEventListener('abort', onAbort, { once: true });
    const tid = setTimeout(() => timeoutAc.abort(), timeoutMs);

    try {
      const res = await fetch(url, { signal: timeoutAc.signal });
      const data = (await res.json()) as T & { error?: string };
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      return data;
    } catch (err) {
      if (signal.aborted) throw err;
      if (attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, delay));
      delay *= 2;
    } finally {
      clearTimeout(tid);
      signal.removeEventListener('abort', onAbort);
    }
  }
  throw new Error('Request failed');
}

const IST_MS = 5.5 * 3600 * 1000;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatChartDate(timestamp: number, type: string): string {
  const d = new Date(timestamp + IST_MS);
  const pad = (n: number) => String(n).padStart(2, '0');
  if (type === 'crosshair' || type === 'tooltip') {
    const dow = DAYS[d.getUTCDay()];
    const day = d.getUTCDate();
    const mon = MONTHS[d.getUTCMonth()];
    const yr = String(d.getUTCFullYear()).slice(-2);
    return `${dow} ${day} ${mon} '${yr} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  }
  const day = d.getUTCDate();
  if (day === 1) return MONTHS[d.getUTCMonth()];
  return String(day);
}

const ChartPaneInner = forwardRef<ChartPaneHandle, ChartPaneProps>(function ChartPaneInner(props, ref) {
  const {
    symbol,
    timeframe,
    magnet,
    stayInMode,
    indicators,
    bootStatus,
    onToolChange,
    onOhlcChange,
    onMetaChange,
    onSaveStatusChange,
    onToast,
  } = props;

  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<Chart | null>(null);
  const candlesRef = useRef<KLineData[]>([]);
  const pendingOverlayIdRef = useRef<string | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestIdRef = useRef(0);
  const activeAbortRef = useRef<AbortController | null>(null);
  const loadingOlderRef = useRef(false);
  const noMoreHistoryRef = useRef(false);
  const oldestQueriedFromRef = useRef<number>(Date.now());
  const savedDrawingsRef = useRef<SavedDrawing[]>([]);
  const createdOnTfMapRef = useRef<Map<string, string>>(new Map());
  const hasVolumeRef = useRef(true);
  const hasPaintedOnceRef = useRef(false);
  const rafCrosshairRef = useRef<number | null>(null);

  const [controlsVisible, setControlsVisible] = useState(false);
  const [panning, setPanning] = useState(false);
  const [initialSkeleton, setInitialSkeleton] = useState(true);
  const [showSpinner, setShowSpinner] = useState(false);
  const [loadingBar, setLoadingBar] = useState(false);
  const [updatingBg, setUpdatingBg] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [noMoreBanner, setNoMoreBanner] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [emptyState, setEmptyState] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const spinnerDelayRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const spinnerHideRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const spinnerShownAtRef = useRef<number>(0);

  const magnetRef = useRef(magnet);
  magnetRef.current = magnet;
  const stayInModeRef = useRef(stayInMode);
  stayInModeRef.current = stayInMode;
  const symbolRef = useRef(symbol);
  symbolRef.current = symbol;
  const timeframeRef = useRef(timeframe);
  timeframeRef.current = timeframe;

  const drawingKey = () => `${symbolRef.current.exchange}:${symbolRef.current.token}`;

  const beginSpinner = useCallback(() => {
    if (spinnerDelayRef.current) clearTimeout(spinnerDelayRef.current);
    if (spinnerHideRef.current) {
      clearTimeout(spinnerHideRef.current);
      spinnerHideRef.current = null;
    }
    spinnerDelayRef.current = setTimeout(() => {
      spinnerShownAtRef.current = Date.now();
      setShowSpinner(true);
    }, 150);
  }, []);

  const endSpinner = useCallback(() => {
    if (spinnerDelayRef.current) {
      clearTimeout(spinnerDelayRef.current);
      spinnerDelayRef.current = null;
    }
    const elapsed = Date.now() - spinnerShownAtRef.current;
    if (spinnerShownAtRef.current > 0 && elapsed < 250) {
      if (spinnerHideRef.current) clearTimeout(spinnerHideRef.current);
      spinnerHideRef.current = setTimeout(() => {
        spinnerShownAtRef.current = 0;
        setShowSpinner(false);
      }, 250 - elapsed);
    } else {
      spinnerShownAtRef.current = 0;
      setShowSpinner(false);
    }
  }, []);

  const showControlsTemporarily = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => setControlsVisible(false), 2000);
  }, []);

  const persistDrawingsNow = useCallback(async () => {
    const chart = chartRef.current;
    if (!chart) return;
    const key = drawingKey();
    const barMs = TF_INTERVAL_MS[timeframeRef.current];
    const candles = candlesRef.current;
    const overlays: SavedDrawing[] = chart
      .getOverlays()
      .filter((o) => o.id !== pendingOverlayIdRef.current)
      .map((o) => ({
        id: o.id,
        name: o.name,
        points: o.points
          .map((p) => mapPointToTimestamp(p, candles, barMs))
          .filter((p): p is { timestamp: number; value: number } => p !== null),
        lock: o.lock,
        visible: o.visible,
        extendData: o.extendData,
        styles: o.styles,
        createdOnTimeframe: createdOnTfMapRef.current.get(o.id) ?? timeframeRef.current,
      }));
    savedDrawingsRef.current = overlays;
    onSaveStatusChange('saving');
    try {
      const res = await fetch('/api/drawings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, data: overlays }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      onSaveStatusChange('saved');
      if (savedClearTimerRef.current) clearTimeout(savedClearTimerRef.current);
      savedClearTimerRef.current = setTimeout(() => onSaveStatusChange('idle'), 1500);
    } catch {
      onSaveStatusChange('error');
      onToast('Failed to save drawings', 'error');
    }
  }, [onSaveStatusChange, onToast]);

  const scheduleSaveDrawings = useCallback(() => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => void persistDrawingsNow(), 500);
  }, [persistDrawingsNow]);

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

  const syncIndicators = useCallback((prefs: IndicatorPrefs, hasVol: boolean, tf: TimeframeKey) => {
    const chart = chartRef.current;
    if (!chart) return;
    const isIntraday = tf !== '1D';

    const ensure = (name: IndicatorId, mainPane: boolean, show: boolean, params: number[], height?: number) => {
      const existing = chart.getIndicators({ name })[0];
      if (!show) {
        if (existing) chart.removeIndicator({ name });
        return;
      }
      if (!existing) {
        const id = chart.createIndicator(
          mainPane ? { name, calcParams: params, paneId: 'candle_pane' } : { name, calcParams: params },
          mainPane
        );
        if (!mainPane && height) {
          const paneId = chart.getIndicators({ id: id ?? undefined })[0]?.paneId ?? chart.getIndicators({ name })[0]?.paneId;
          if (paneId) chart.setPaneOptions({ id: paneId, height });
        }
      } else {
        chart.overrideIndicator({ name, calcParams: params });
      }
    };

    ensure('VWAP', true, prefs.VWAP.enabled && prefs.VWAP.visible && hasVol && isIntraday, prefs.VWAP.params);
    ensure('EMA', true, prefs.EMA.enabled && prefs.EMA.visible, prefs.EMA.params);
    ensure('MA', true, prefs.MA.enabled && prefs.MA.visible, prefs.MA.params);
    ensure('BOLL', true, prefs.BOLL.enabled && prefs.BOLL.visible, prefs.BOLL.params);
    ensure('VOL', false, prefs.VOL.enabled && prefs.VOL.visible && hasVol, prefs.VOL.params, 76);
    ensure('RSI', false, prefs.RSI.enabled && prefs.RSI.visible, prefs.RSI.params, 84);
    ensure('MACD', false, prefs.MACD.enabled && prefs.MACD.visible, prefs.MACD.params, 84);
  }, []);

  const recreateSavedOverlays = useCallback(
    (drawings: SavedDrawing[]) => {
      const chart = chartRef.current;
      if (!chart) return;
      pendingOverlayIdRef.current = null;
      chart.removeOverlay();
      const barMs = TF_INTERVAL_MS[timeframeRef.current];
      const candles = candlesRef.current;
      for (const d of drawings) {
        if (!d.points || d.points.length === 0) continue;
        if (d.createdOnTimeframe) createdOnTfMapRef.current.set(d.id, d.createdOnTimeframe);
        chart.createOverlay(
          attachEvents({
            id: d.id,
            name: d.name,
            points: d.points.map((pt) => mapPointToChart(pt, candles, barMs)),
            lock: d.lock,
            visible: d.visible,
            extendData: d.extendData,
            styles: d.styles as OverlayCreate['styles'],
          })
        );
      }
    },
    [attachEvents]
  );

  const loadOlderChunk = useCallback(async () => {
    const chart = chartRef.current;
    if (!chart || loadingOlderRef.current || noMoreHistoryRef.current || candlesRef.current.length === 0) return;

    loadingOlderRef.current = true;
    setLoadingOlder(true);
    setLoadingBar(true);
    const reqId = requestIdRef.current;
    const ac = activeAbortRef.current;
    const sym = symbolRef.current;
    const tfKey = timeframeRef.current;
    const tf = TIMEFRAMES[tfKey];

    try {
      const toMs = oldestQueriedFromRef.current - 60_000;
      const fromMs = toMs - tf.defaultDays * 86_400_000;
      oldestQueriedFromRef.current = fromMs;

      const url = `/api/candles?token=${encodeURIComponent(sym.token)}&exchange=${encodeURIComponent(
        sym.exchange
      )}&interval=${tf.angelInterval}&from=${fromMs}&to=${toMs}`;
      const data = await fetchJsonWithRetry<{ candles?: KLineData[] }>(url, ac?.signal ?? new AbortController().signal, 1, 15_000);
      if (ac?.signal.aborted || reqId !== requestIdRef.current) return;

      const older = normalizeCandles(data.candles ?? [], sym.exchange, tf.angelInterval);
      if (older.length === 0) {
        noMoreHistoryRef.current = true;
        setNoMoreBanner(true);
        setTimeout(() => setNoMoreBanner(false), 2500);
        return;
      }

      const prevRange = chart.getVisibleRange();
      const centerIdx = Math.min(candlesRef.current.length - 1, Math.max(0, Math.floor((prevRange.from + prevRange.to) / 2)));
      const centerTs = candlesRef.current[centerIdx]?.timestamp;

      const merged = normalizeCandles([...older, ...candlesRef.current], sym.exchange, tf.angelInterval);
      if (merged.length <= candlesRef.current.length) {
        noMoreHistoryRef.current = true;
        setNoMoreBanner(true);
        setTimeout(() => setNoMoreBanner(false), 2500);
        return;
      }

      candlesRef.current = merged;
      chart.resetData();
      if (centerTs != null) chart.scrollToTimestamp(centerTs, 0);
      recreateSavedOverlays(savedDrawingsRef.current);
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        noMoreHistoryRef.current = true;
        setNoMoreBanner(true);
        setTimeout(() => setNoMoreBanner(false), 2500);
      }
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
      setLoadingBar(false);
    }
  }, [recreateSavedOverlays]);

  const resetView = useCallback(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.setBarSpace(8);
    chart.scrollToRealTime();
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
      autoFit: resetView,
      selectRange: (r: RangeKey) => {
        const chart = chartRef.current;
        if (!chart || candlesRef.current.length === 0) return;
        const targetFrom = Date.now() - RANGE_DAYS[r] * 86_400_000;
        const idx = candlesRef.current.findIndex((c) => c.timestamp >= targetFrom);
        const visibleBars = Math.max(15, candlesRef.current.length - (idx >= 0 ? idx : 0));
        const width = containerRef.current?.clientWidth ?? 1000;
        chart.setBarSpace(Math.max(2, Math.min(30, (width - 80) / visibleBars)));
        chart.scrollToRealTime();
      },
      retrySave: () => void persistDrawingsNow(),
    }),
    [armToolInternal, persistDrawingsNow, resetView, scheduleSaveDrawings]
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
            { color: '#2962ff', size: 1.5, style: 'solid', smooth: false, dashedValue: [2, 2] },
            { color: '#f59e0b', size: 1.5, style: 'solid', smooth: false, dashedValue: [2, 2] },
            { color: '#a855f7', size: 1.5, style: 'solid', smooth: false, dashedValue: [2, 2] },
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

    chart.setFormatter({ formatDate: ({ timestamp, type }) => formatChartDate(timestamp, type) });
    const initTf = TIMEFRAMES[timeframeRef.current];
    chart.setSymbol({ ticker: symbolRef.current.name, pricePrecision: 2, volumePrecision: 0 });
    chart.setPeriod({ type: initTf.timespan, span: initTf.multiplier });

    if (import.meta.env.DEV) {
      const toIst = (ms: number) => new Date(ms + IST_MS).toISOString().replace('Z', '+05:30');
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
        return {
          length: list.length,
          firstIst: list[0] ? toIst(list[0].timestamp) : null,
          lastIst: list.length ? toIst(list[list.length - 1].timestamp) : null,
          lastClose: list.length ? list[list.length - 1].close : null,
          firstBreak,
          breakCount,
        };
      };
    }

    chart.subscribeAction('onCrosshairChange', (data) => {
      const payload = data as { kLineData?: KLineData; dataIndex?: number };
      const k = payload?.kLineData;
      if (!k) return;
      if (rafCrosshairRef.current) cancelAnimationFrame(rafCrosshairRef.current);
      rafCrosshairRef.current = requestAnimationFrame(() => {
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
    });

    const checkLeftEdge = () => {
      const vr = chart.getVisibleRange();
      if (vr.from <= 15) void loadOlderChunk();
    };
    chart.subscribeAction('onVisibleRangeChange', checkLeftEdge);
    chart.subscribeAction('onScroll', checkLeftEdge);

    const onResize = () => chart.resize();
    window.addEventListener('resize', onResize);

    const onKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT') return;
      if (e.key === 'Escape') armToolInternal(null);
      else if (e.key === 'Delete') {
        chart.removeOverlay();
        scheduleSaveDrawings();
      } else if (e.key === '+' || e.key === '=') chart.zoomAtCoordinate(0.2);
      else if (e.key === '-') chart.zoomAtCoordinate(-0.2);
      else if (e.key === 'ArrowLeft') chart.scrollByDistance(120, 0);
      else if (e.key === 'ArrowRight') chart.scrollByDistance(-120, 0);
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      if (savedClearTimerRef.current) clearTimeout(savedClearTimerRef.current);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      if (spinnerDelayRef.current) clearTimeout(spinnerDelayRef.current);
      if (spinnerHideRef.current) clearTimeout(spinnerHideRef.current);
      if (rafCrosshairRef.current) cancelAnimationFrame(rafCrosshairRef.current);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
      dispose(el);
      chartRef.current = null;
    };
  }, [armToolInternal, loadOlderChunk, onOhlcChange, scheduleSaveDrawings]);

  useEffect(() => {
    syncIndicators(indicators, hasVolumeRef.current, timeframe);
  }, [indicators, timeframe, syncIndicators]);

  // Cache-first load + background fresh fetch + prefetch neighbouring timeframes
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    const reqId = ++requestIdRef.current;
    const ac = new AbortController();
    activeAbortRef.current = ac;
    loadingOlderRef.current = false;
    noMoreHistoryRef.current = false;

    const tf = TIMEFRAMES[timeframe];
    const toMs = Date.now();
    const fromMs = toMs - tf.defaultDays * 86_400_000;
    oldestQueriedFromRef.current = fromMs;

    setLoadError(null);
    setEmptyState(false);
    setNoMoreBanner(false);
    setLoadingBar(true);

    const applyPayload = (data: { candles?: KLineData[]; marketOpen?: boolean; hasVolume?: boolean; volumeSource?: string | null }) => {
      const merged = normalizeCandles(data.candles ?? [], symbol.exchange, tf.angelInterval);
      candlesRef.current = merged;

      const hasVol = data.hasVolume ?? merged.some((b) => (b.volume ?? 0) > 0);
      hasVolumeRef.current = hasVol;
      syncIndicators(indicators, hasVol, timeframe);
      onMetaChange({
        marketOpen: data.marketOpen ?? true,
        hasVolume: hasVol,
        volumeSource: data.volumeSource ?? null,
        lastUpdatedAt: new Date(),
      });

      chart.setDataLoader({
        getBars: ({ type, callback }) => {
          callback(type === 'init' ? candlesRef.current : [], { backward: false, forward: false });
        },
      });
      chart.setSymbol({ ticker: symbol.name, pricePrecision: 2, volumePrecision: 0 });
      chart.setPeriod({ type: tf.timespan, span: tf.multiplier });
      chart.resetData();

      if (merged.length > 0) {
        hasPaintedOnceRef.current = true;
        setInitialSkeleton(false);
        setEmptyState(false);
        const last = merged[merged.length - 1];
        const prev = merged.length > 1 ? merged[merged.length - 2].close : last.open;
        onOhlcChange({
          open: last.open,
          high: last.high,
          low: last.low,
          close: last.close,
          changePct: prev ? ((last.close - prev) / prev) * 100 : 0,
          volume: last.volume ?? 0,
        });
      }
      return merged.length;
    };

    void (async () => {
      let usedCache = false;
      try {
        const baseUrl = `/api/candles?token=${encodeURIComponent(symbol.token)}&exchange=${encodeURIComponent(
          symbol.exchange
        )}&interval=${tf.angelInterval}&from=${fromMs}&to=${toMs}`;

        // 1. Cache-first fast paint
        try {
          const cachedRes = await fetch(`${baseUrl}&cacheOnly=1`, { signal: ac.signal });
          if (cachedRes.ok && !ac.signal.aborted && reqId === requestIdRef.current) {
            const cachedData = (await cachedRes.json()) as {
              candles?: KLineData[];
              marketOpen?: boolean;
              hasVolume?: boolean;
              volumeSource?: string | null;
            };
            if ((cachedData.candles?.length ?? 0) > 0) {
              applyPayload(cachedData);
              usedCache = true;
              setUpdatingBg(true);
            }
          }
        } catch {
          // ignore cache-only miss
        }

        if (!usedCache && hasPaintedOnceRef.current) beginSpinner();

        // 2. Fresh fetch with 15s timeout & 2 retries
        const freshData = await fetchJsonWithRetry<{
          candles?: KLineData[];
          marketOpen?: boolean;
          hasVolume?: boolean;
          volumeSource?: string | null;
        }>(baseUrl, ac.signal, 2, 15_000);

        if (ac.signal.aborted || reqId !== requestIdRef.current) return;

        const count = applyPayload(freshData);
        setInitialSkeleton(false);
        if (count === 0) setEmptyState(true);

        const drRes = await fetch(`/api/drawings?key=${encodeURIComponent(drawingKey())}`, { signal: ac.signal });
        if (drRes.ok && !ac.signal.aborted && reqId === requestIdRef.current) {
          const drData = (await drRes.json()) as { drawings?: SavedDrawing[] };
          savedDrawingsRef.current = drData.drawings ?? [];
          recreateSavedOverlays(savedDrawingsRef.current);
        }

        // 3. Prefetch neighbouring timeframes in background after first paint
        setTimeout(() => {
          if (ac.signal.aborted || reqId !== requestIdRef.current) return;
          const neighbours: TimeframeKey[] = timeframe === '1h' ? ['15m', '1D'] : timeframe === '5m' ? ['1m', '15m'] : ['1h'];
          for (const nTf of neighbours) {
            const nMeta = TIMEFRAMES[nTf];
            const nFrom = Date.now() - nMeta.defaultDays * 86_400_000;
            void fetch(
              `/api/candles?token=${encodeURIComponent(symbol.token)}&exchange=${encodeURIComponent(
                symbol.exchange
              )}&interval=${nMeta.angelInterval}&from=${nFrom}&to=${Date.now()}`,
              { signal: ac.signal }
            ).catch(() => undefined);
          }
        }, 1200);
      } catch (err) {
        if ((err as Error).name === 'AbortError' || reqId !== requestIdRef.current) return;
        setInitialSkeleton(false);
        if (!usedCache) {
          setLoadError(err instanceof Error ? err.message : 'Request failed');
        } else {
          onToast('Using cached candles (refresh failed)', 'error');
        }
      } finally {
        if (reqId === requestIdRef.current) {
          setLoadingBar(false);
          setUpdatingBg(false);
          endSpinner();
        }
      }
    })();

    return () => ac.abort();
  }, [symbol.token, symbol.exchange, symbol.name, timeframe, retryTick, beginSpinner, endSpinner, onMetaChange, onOhlcChange, onToast, recreateSavedOverlays, syncIndicators]);

  const cursorClass = loadingBar ? 'cursor-progress' : panning ? 'cursor-grabbing' : 'cursor-crosshair';

  return (
    <div
      aria-busy={loadingBar}
      className={`relative w-full h-full ${cursorClass}`}
      onMouseMove={showControlsTemporarily}
      onMouseEnter={showControlsTemporarily}
      onMouseLeave={() => {
        setControlsVisible(false);
        setPanning(false);
      }}
      onMouseDown={(e) => {
        if (e.button === 0) setPanning(true);
      }}
      onMouseUp={() => setPanning(false)}
    >
      {/* Top 2px indeterminate progress bar */}
      {loadingBar && (
        <div className="absolute top-0 left-0 right-0 h-[2px] z-30 overflow-hidden bg-[#1e222d]">
          <div className="h-full w-1/3 bg-[#2962ff] animate-progress-bar" />
        </div>
      )}

      <div
        ref={containerRef}
        className={`w-full h-full transition-opacity duration-150 ${
          showSpinner || loadError ? 'opacity-40' : 'opacity-100'
        }`}
      />

      {/* Initial full-pane candle skeleton */}
      {initialSkeleton && (
        <div className="absolute inset-0 z-20 bg-[#131722] flex flex-col items-center justify-center gap-4 px-8">
          <div className="flex items-end gap-2 h-36">
            {SKELETON_BARS.map((h, i) => (
              <div
                key={i}
                style={{ height: `${h}%` }}
                className="w-2.5 bg-[#1e222d] animate-shimmer"
              />
            ))}
          </div>
          <div aria-live="polite" className="text-[0.9286rem] font-mono text-[#787b86]">
            {bootStatus}
          </div>
        </div>
      )}

      {/* Centered spinner on symbol/timeframe switch (150ms delay, 250ms min display) */}
      {!initialSkeleton && showSpinner && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <div className="flex items-center gap-2 bg-[#131722]/90 border border-[#1e222d] px-3 py-1.5 text-[0.9286rem] text-[#d1d4dc]">
            <Loader2 size={16} className="animate-spin text-[#2962ff]" />
            <span>Loading {symbol.name} {timeframe}…</span>
          </div>
        </div>
      )}

      {/* Background cache-first updating pill */}
      {updatingBg && !showSpinner && (
        <div className="pointer-events-none absolute top-3 right-24 z-20 flex items-center gap-1.5 bg-[#131722]/90 border border-[#1e222d] px-2 py-0.5 text-[0.785rem] text-[#787b86]">
          <Loader2 size={12} className="animate-spin text-[#2962ff]" />
          <span>Updating…</span>
        </div>
      )}

      {/* Left-edge lazy-load history pill */}
      {loadingOlder && (
        <div className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 z-20 flex items-center gap-1.5 bg-[#131722]/95 border border-[#1e222d] px-2.5 py-1 text-[0.857rem] text-[#d1d4dc]">
          <Loader2 size={14} className="animate-spin text-[#2962ff]" />
          <span>Loading history…</span>
        </div>
      )}

      {noMoreBanner && !loadingOlder && (
        <div className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 z-20 bg-[#131722]/95 border border-[#1e222d] px-2.5 py-1 text-[0.857rem] text-[#787b86]">
          No more history
        </div>
      )}

      {/* Failed load error state */}
      {loadError && !initialSkeleton && (
        <div className="absolute inset-0 z-20 flex items-center justify-center">
          <div className="bg-[#131722] border border-[#1e222d] p-4 max-w-sm text-center space-y-2">
            <div className="flex items-center justify-center gap-1.5 text-[#ef5350] text-[1rem] font-medium">
              <AlertCircle size={18} strokeWidth={1.5} />
              <span>Couldn&apos;t load {symbol.name} {timeframe} candles</span>
            </div>
            <div className="text-[0.857rem] text-[#787b86]">{loadError}</div>
            <button
              type="button"
              onClick={() => setRetryTick((t) => t + 1)}
              className="px-3 py-1 bg-[#1e222d] hover:bg-[#2a2e39] text-[#d1d4dc] text-[0.9286rem] rounded-xs cursor-pointer focus-visible:outline-1 focus-visible:outline-[#2962ff]"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {/* Empty data state */}
      {emptyState && !loadError && !initialSkeleton && !loadingBar && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <div className="bg-[#131722] border border-[#1e222d] px-4 py-2.5 text-[0.9286rem] text-[#787b86]">
            No candles available for {symbol.name} ({timeframe})
          </div>
        </div>
      )}

      {/* Floating bottom chart controls (Groww-style) */}
      <div
        className={`absolute bottom-[2.6rem] left-1/2 -translate-x-1/2 z-20 flex items-center gap-[0.25rem] bg-[#1e222d]/85 border border-[#2a2e39] px-[0.35rem] py-[0.25rem] rounded-sm transition-opacity duration-150 ${
          controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <button
          type="button"
          title="Zoom out (-)"
          onClick={() => chartRef.current?.zoomAtCoordinate(-0.2)}
          className="w-[2.286rem] h-[2.286rem] flex items-center justify-center text-[#d1d4dc] hover:bg-[#2a2e39] active:scale-95 rounded-xs cursor-pointer"
        >
          <ZoomOut size={18} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          title="Zoom in (+)"
          onClick={() => chartRef.current?.zoomAtCoordinate(0.2)}
          className="w-[2.286rem] h-[2.286rem] flex items-center justify-center text-[#d1d4dc] hover:bg-[#2a2e39] active:scale-95 rounded-xs cursor-pointer"
        >
          <ZoomIn size={18} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          title="Scroll left (←)"
          onClick={() => chartRef.current?.scrollByDistance(120, 0)}
          className="w-[2.286rem] h-[2.286rem] flex items-center justify-center text-[#d1d4dc] hover:bg-[#2a2e39] active:scale-95 rounded-xs cursor-pointer"
        >
          <ChevronLeft size={18} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          title="Scroll right (→)"
          onClick={() => chartRef.current?.scrollByDistance(-120, 0)}
          className="w-[2.286rem] h-[2.286rem] flex items-center justify-center text-[#d1d4dc] hover:bg-[#2a2e39] active:scale-95 rounded-xs cursor-pointer"
        >
          <ChevronRight size={18} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          title="Reset view"
          onClick={resetView}
          className="w-[2.286rem] h-[2.286rem] flex items-center justify-center text-[#d1d4dc] hover:bg-[#2a2e39] active:scale-95 rounded-xs cursor-pointer"
        >
          <RotateCcw size={18} strokeWidth={1.5} />
        </button>
      </div>
    </div>
  );
});

export const ChartPane = memo(ChartPaneInner);
