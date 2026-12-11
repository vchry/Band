import { registerIndicator, registerOverlay } from 'klinecharts';

let registered = false;

export function registerCustomChartExtensions(): void {
  if (registered) return;
  registered = true;

  registerOverlay({
    name: 'rect',
    totalStep: 3,
    needDefaultPointFigure: true,
    needDefaultXAxisFigure: true,
    needDefaultYAxisFigure: true,
    createPointFigures: ({ coordinates }) => {
      if (coordinates.length < 2) return [];
      const [p1, p2] = coordinates;
      const x = Math.min(p1.x, p2.x);
      const y = Math.min(p1.y, p2.y);
      const width = Math.abs(p2.x - p1.x);
      const height = Math.abs(p2.y - p1.y);
      return [
        {
          type: 'rect',
          attrs: { x, y, width, height },
          styles: {
            style: 'stroke_fill',
            color: 'rgba(41, 98, 255, 0.12)',
            borderColor: '#2962ff',
            borderSize: 1,
          },
        },
      ];
    },
  });

  registerOverlay({
    name: 'brush',
    totalStep: 2,
    drawingMode: 'continuous',
    createPointFigures: ({ coordinates }) => {
      if (coordinates.length < 2) return [];
      return [
        {
          type: 'line',
          attrs: { coordinates },
          styles: { color: '#2962ff', size: 1.5 },
        },
      ];
    },
  });

  registerOverlay({
    name: 'measure',
    totalStep: 3,
    needDefaultPointFigure: true,
    createPointFigures: ({ coordinates, overlay }) => {
      if (coordinates.length < 2) return [];
      const [c1, c2] = coordinates;
      const [p1, p2] = overlay.points;
      const v1 = p1?.value ?? 0;
      const v2 = p2?.value ?? 0;
      const diff = v2 - v1;
      const pct = v1 ? (diff / v1) * 100 : 0;
      const bars = Math.abs((p2?.dataIndex ?? 0) - (p1?.dataIndex ?? 0));
      const up = diff >= 0;
      const x = Math.min(c1.x, c2.x);
      const y = Math.min(c1.y, c2.y);
      const width = Math.abs(c2.x - c1.x);
      const height = Math.abs(c2.y - c1.y);
      const color = up ? '#26a69a' : '#ef5350';
      return [
        {
          type: 'rect',
          attrs: { x, y, width, height },
          styles: {
            style: 'stroke_fill',
            color: up ? 'rgba(38, 166, 154, 0.14)' : 'rgba(239, 83, 80, 0.14)',
            borderColor: color,
            borderSize: 1,
          },
        },
        {
          type: 'text',
          attrs: {
            x: x + width / 2,
            y: up ? y - 6 : y + height + 14,
            text: `${diff >= 0 ? '+' : ''}${diff.toFixed(2)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%) · ${bars} bars`,
            align: 'center',
          },
          styles: { color: '#d1d4dc', backgroundColor: '#1e222d', paddingLeft: 6, paddingRight: 6, paddingTop: 2, paddingBottom: 2, borderRadius: 2 },
        },
      ];
    },
  });

  // Session VWAP resetting each IST trading day (UTC+5:30), breaking line between sessions
  registerIndicator({
    name: 'VWAP',
    shortName: 'VWAP',
    series: 'price',
    precision: 2,
    figures: [{ key: 'vwap', title: 'VWAP: ', type: 'line' }],
    styles: {
      lines: [{ color: '#a855f7', size: 1.5, style: 'solid', smooth: false, dashedValue: [2, 2] }],
    },
    calc: (dataList) => {
      const IST_MS = 5.5 * 60 * 60 * 1000;
      let prevDay = -1;
      let cumPV = 0;
      let cumVol = 0;
      return dataList.map((k) => {
        const day = Math.floor((k.timestamp + IST_MS) / 86_400_000);
        if (day !== prevDay) {
          prevDay = day;
          cumPV = 0;
          cumVol = 0;
        }
        const typical = (k.high + k.low + k.close) / 3;
        const vol = k.volume ?? 0;
        if (vol <= 0) return {};
        cumPV += typical * vol;
        cumVol += vol;
        return { vwap: cumPV / cumVol, day };
      });
    },
    draw: ({ ctx, chart, indicator, xAxis, yAxis }) => {
      const result = indicator.result as Array<{ vwap?: number; day?: number }>;
      const range = chart.getVisibleRange();
      const from = Math.max(0, range.from);
      const to = Math.min(result.length - 1, range.to);
      if (from > to) return true;

      ctx.save();
      ctx.strokeStyle = indicator.styles?.lines?.[0]?.color ?? '#a855f7';
      ctx.lineWidth = indicator.styles?.lines?.[0]?.size ?? 1.5;
      ctx.beginPath();
      let drawing = false;
      let prevDay: number | undefined;
      for (let i = from; i <= to; i++) {
        const pt = result[i];
        if (pt?.vwap == null) {
          drawing = false;
          prevDay = undefined;
          continue;
        }
        const x = xAxis.convertToPixel(i);
        const y = yAxis.convertToPixel(pt.vwap);
        if (!drawing || pt.day !== prevDay) {
          ctx.moveTo(x, y);
          drawing = true;
        } else {
          ctx.lineTo(x, y);
        }
        prevDay = pt.day;
      }
      ctx.stroke();
      ctx.restore();
      return true;
    },
  });
}
