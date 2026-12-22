import { useEffect, useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { Download } from 'lucide-react';
import { SITE_CONFIG } from '../config/site';
import type { OcrBenchmarkData, OcrModel, ThemeMode } from '../types/eval';
import { exportElementAsPng } from '../utils/exportImage';

interface OcrParetoChartProps {
  data: OcrBenchmarkData;
  theme: ThemeMode;
}

type YScoreKey = 'overall_score' | 'regular_score' | 'herb_dosage_accuracy';

const DOT_PALETTE = [
  '#a62c22',
  '#3e6b58',
  '#9c7d2c',
  '#3e5c7c',
  '#7c4d69',
  '#72543d',
  '#3d6e55',
  '#5d7552',
  '#8c4a2e',
  '#645b7d',
  '#2f6c78',
  '#6c584c',
];

export function OcrParetoChart({ data, theme }: OcrParetoChartProps) {
  const [yKey, setYKey] = useState<YScoreKey>('overall_score');
  const [exporting, setExporting] = useState(false);
  const chartRef = useRef<HTMLDivElement>(null);
  const exportRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<echarts.ECharts | null>(null);

  // Identify Pareto-optimal models (faster + higher score) so we draw iconic dashed projection drop-lines like Image 2
  const paretoIds = useMemo(() => {
    const sorted = [...data.models].sort((a, b) => a.latency_sec_per_page - b.latency_sec_per_page);
    const ids = new Set<string>();
    let bestScore = -Infinity;
    for (const m of sorted) {
      const score = m[yKey];
      if (score > bestScore) {
        bestScore = score;
        ids.add(m.id);
      }
    }
    return ids;
  }, [data.models, yKey]);

  useEffect(() => {
    if (!chartRef.current) return;
    if (!instanceRef.current) {
      instanceRef.current = echarts.init(chartRef.current);
    }
    const chart = instanceRef.current;

    const isXuan = theme === 'xuan';
    const textColor = isXuan ? '#221c15' : '#111827';
    const mutedColor = isXuan ? '#6d5e4c' : '#6b7280';
    const axisBorder = isXuan ? '#d8c7a7' : '#e2e6ec';
    const plotBg = isXuan ? '#fdfaf3' : '#fafafa';

    const yLabelMap: Record<YScoreKey, string> = {
      overall_score: '质量得分（各类版面 100-CER，越高越好）',
      regular_score: '常规古籍版面得分（100-CER，越高越好）',
      herb_dosage_accuracy: '药名/炮制/剂量实体准确率（%，越高越好）',
    };

    const yMin = yKey === 'regular_score' ? 82 : 68;

    // Build dashed projection markLines for Pareto models (exact homage to reference Image 2!)
    const projectionLines: { coord: [number, number] }[][] = [];
    for (const m of data.models) {
      if (paretoIds.has(m.id)) {
        const x = m.latency_sec_per_page;
        const y = m[yKey];
        // Vertical drop line to x-axis
        projectionLines.push([
          { coord: [x, yMin] },
          { coord: [x, y] },
        ]);
        // Horizontal line to right border
        projectionLines.push([
          { coord: [x, y] },
          { coord: [120, y] },
        ]);
      }
    }

    const option: echarts.EChartsOption = {
      animationDuration: 550,
      backgroundColor: 'transparent',
      grid: {
        left: 64,
        right: 28,
        top: 26,
        bottom: 58,
        show: true,
        backgroundColor: plotBg,
        borderColor: axisBorder,
      },
      tooltip: {
        trigger: 'item',
        backgroundColor: isXuan ? '#fffdf8' : '#ffffff',
        borderColor: axisBorder,
        textStyle: { color: textColor, fontSize: 12 },
        formatter: (params: unknown) => {
          const p = params as { data?: { raw?: OcrModel } };
          const m = p.data?.raw;
          if (!m) return '';
          return `
            <div style="min-width:190px;line-height:1.65">
              <div style="font-weight:700;font-size:13px;margin-bottom:3px">${m.name}</div>
              <div>各类版面综合：<b>${m.overall_score.toFixed(1)} 分</b></div>
              <div>常规古籍版面：<b>${m.regular_score.toFixed(1)} 分</b></div>
              <div>药名/剂量准确：<b>${m.herb_dosage_accuracy.toFixed(1)}%</b></div>
              <hr style="margin:5px 0;border:none;border-top:1px solid ${axisBorder}"/>
              <div>单页耗时：<b>${m.latency_sec_per_page.toFixed(1)} 秒</b> ｜ 显存：<b>${m.min_vram_gb} GB</b></div>
              <div>坐标粒度：<b>${m.coord_granularity}</b> ｜ API：<b>${m.api_available ? '支持' : '本地独占'}</b></div>
            </div>
          `;
        },
      },
      xAxis: {
        type: 'log',
        logBase: 10,
        min: 0.4,
        max: 120,
        name: '单页耗时（秒，对数轴，越小越好）',
        nameLocation: 'middle',
        nameGap: 36,
        nameTextStyle: {
          color: textColor,
          fontSize: 12,
          fontWeight: 600,
          fontFamily: isXuan ? '"Noto Serif SC", serif' : '"Noto Sans SC", sans-serif',
        },
        axisLabel: {
          color: mutedColor,
          fontSize: 11,
          formatter: (val: number) => {
            if ([0.5, 1, 5, 10, 20, 50, 100].includes(val)) return String(val);
            return '';
          },
        },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLine: { lineStyle: { color: axisBorder } },
      },
      yAxis: {
        type: 'value',
        min: yMin,
        max: 100,
        interval: yKey === 'regular_score' ? 2 : 4,
        name: yLabelMap[yKey],
        nameLocation: 'middle',
        nameGap: 44,
        nameTextStyle: {
          color: textColor,
          fontSize: 12,
          fontWeight: 600,
          fontFamily: isXuan ? '"Noto Serif SC", serif' : '"Noto Sans SC", sans-serif',
        },
        axisLabel: { color: mutedColor, fontSize: 11 },
        splitLine: { show: false },
        axisLine: { lineStyle: { color: axisBorder } },
      },
      series: [
        {
          type: 'scatter',
          symbolSize: (val: number[]) => (val[2] === 1 ? 15 : 12),
          label: {
            show: true,
            position: 'top',
            distance: 7,
            formatter: '{b}',
            color: textColor,
            fontSize: 11,
            fontWeight: 600,
            fontFamily: isXuan ? '"Noto Serif SC", Georgia, serif' : '"Noto Sans SC", sans-serif',
          },
          labelLayout: {
            moveOverlap: 'shiftY',
          },
          markLine: {
            silent: true,
            symbol: ['none', 'none'],
            lineStyle: {
              type: 'dashed',
              width: 1,
              color: isXuan ? 'rgba(138, 102, 66, 0.42)' : 'rgba(100, 116, 139, 0.35)',
            },
            data: projectionLines as never,
          },
          data: data.models.map((m, idx) => {
            const labelPositionMap: Record<string, 'top' | 'bottom' | 'left' | 'right'> = {
              'paddleocr-vl-1.8': 'left',
              ovisocr3: 'top',
              'hunyuanocr-1.5': 'right',
              'paddleocr-vl-1.6': 'left',
              'xiaomi-ocr-0': 'right',
              'pp-ocrv6-corr': 'top',
              'pp-ocrv6': 'bottom',
              'glm-ocr': 'top',
              'minicpm-ocr': 'bottom',
              'mineru-4.0': 'bottom',
              'dots-mocr': 'bottom',
              'unlimited-ocr-2': 'bottom',
            };
            return {
              name: m.name,
              value: [m.latency_sec_per_page, m[yKey], paretoIds.has(m.id) ? 1 : 0],
              raw: m,
              label: {
                position: labelPositionMap[m.id] ?? 'top',
              },
              itemStyle: {
                color: DOT_PALETTE[idx % DOT_PALETTE.length],
                borderColor: paretoIds.has(m.id) ? '#fffdf8' : 'transparent',
                borderWidth: paretoIds.has(m.id) ? 2 : 0,
                shadowBlur: paretoIds.has(m.id) ? 8 : 2,
                shadowColor: 'rgba(0,0,0,0.16)',
              },
            };
          }),
        },
      ],
    };

    chart.setOption(option, true);

    const onResize = () => chart.resize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [data.models, paretoIds, theme, yKey]);

  useEffect(() => {
    return () => {
      instanceRef.current?.dispose();
      instanceRef.current = null;
    };
  }, []);

  async function handleExportPareto() {
    setExporting(true);
    try {
      await exportElementAsPng(
        exportRef.current,
        `tcm-eval-ocr-pareto-${yKey}-${data.meta.updated_at}.png`,
        theme === 'xuan' ? '#f4ead6' : '#f8fafc'
      );
    } finally {
      setExporting(false);
    }
  }

  const isXuan = theme === 'xuan';
  const canvasBg = isXuan ? '#f4ead6' : '#ffffff';
  const borderCol = isXuan ? '#d8c7a7' : 'rgba(15, 23, 42, 0.08)';

  return (
    <div
      ref={exportRef}
      className="rounded-2xl border p-5 sm:p-7"
      style={{ backgroundColor: canvasBg, borderColor: borderCol, boxShadow: 'var(--card-shadow)' }}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="mx-auto text-center">
          <h3 className="font-display text-xl font-bold tracking-wide sm:text-2xl" style={{ color: 'var(--text-primary)' }}>
            {data.meta.pareto_title}
          </h3>
          <p className="mt-1 text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
            {data.meta.updated_at} · 横坐标：单页耗时（对数轴）｜纵坐标：质量得分
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2" data-export-ignore="true">
          <select
            value={yKey}
            onChange={(e) => setYKey(e.target.value as YScoreKey)}
            className="rounded-lg px-2.5 py-1.5 text-xs outline-none cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface-alt)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="overall_score">纵轴：各类版面得分</option>
            <option value="regular_score">纵轴：常规古籍得分</option>
            <option value="herb_dosage_accuracy">纵轴：药名/剂量准确率</option>
          </select>

          <button
            type="button"
            disabled={exporting}
            onClick={handleExportPareto}
            className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-opacity hover:opacity-80 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface-alt)',
              color: 'var(--text-primary)',
            }}
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>{exporting ? '导出中...' : '导出散点图 PNG'}</span>
          </button>
        </div>
      </div>

      <div ref={chartRef} className="mt-3 h-[430px] w-full sm:h-[470px]" />

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 text-[11px]" style={{ borderColor: borderCol, color: 'var(--text-muted)' }}>
        <span>
          * 左上角越接近帕累托前沿（速度更快、得分更高）；生产部署可按“极速初筛 → 精校复核”双阶段组合选型。
        </span>
        <span className="font-display font-semibold" style={{ color: isXuan ? 'var(--accent-seal)' : 'var(--text-muted)' }}>
          {SITE_CONFIG.watermark}
        </span>
      </div>
    </div>
  );
}
