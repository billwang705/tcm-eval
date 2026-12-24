import { useEffect, useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { Download, X } from 'lucide-react';
import { SITE_CONFIG } from '../config/site';
import type { OcrBenchmarkData, OcrModel, ThemeMode } from '../types/eval';
import { exportElementAsPng } from '../utils/exportImage';
import {
  computeParetoFrontier,
  formatOcrVram,
  summarizeItemSources,
} from '../utils/formatters';
import { FSelect } from './FSelect';
import { BrandSeal } from './ModelIcon';

interface OcrParetoChartProps {
  data: OcrBenchmarkData;
  models?: OcrModel[];
  metricMode?: 'cer' | 'entity_cer';
  filterSummary?: string;
  theme: ThemeMode;
}

type YScoreKey = 'overall_score' | 'regular_score' | 'herb_dosage_accuracy';

const DOT_PALETTE = [
  '#144b3f',
  '#ab3a29',
  '#936018',
  '#2b5b84',
  '#6c4f70',
  '#2f6c58',
  '#8c4a2e',
  '#4b6b50',
  '#7c5d26',
  '#4d5c78',
  '#2f6c78',
  '#6c584c',
];

const Y_KEY_SHORT_LABELS: Record<YScoreKey, string> = {
  overall_score: '综合分（各类版面 100-CER）',
  regular_score: '常规古籍得分（100-CER）',
  herb_dosage_accuracy: '药名/剂量实体准确率（%）',
};

export function OcrParetoChart({
  data,
  models,
  metricMode,
  filterSummary,
  theme,
}: OcrParetoChartProps) {
  const [yKey, setYKey] = useState<YScoreKey>('overall_score');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const chartRef = useRef<HTMLDivElement>(null);
  const exportRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<echarts.ECharts | null>(null);

  // Sync Y axis automatically when parent switches between CER and Entity CER
  useEffect(() => {
    if (metricMode === 'entity_cer') {
      setYKey('herb_dosage_accuracy');
    } else if (metricMode === 'cer' && yKey === 'herb_dosage_accuracy') {
      setYKey('overall_score');
    }
  }, [metricMode]);

  const scopedModels = models ?? data.models;

  const sourceSummary = useMemo(
    () => summarizeItemSources(scopedModels, data.meta.is_demo_data),
    [scopedModels, data.meta.is_demo_data]
  );

  const validModels = useMemo(
    () => scopedModels.filter((m) => m.latency_sec_per_page !== null && m.latency_sec_per_page > 0),
    [scopedModels]
  );

  const paretoIds = useMemo(() => {
    const pts = validModels.map((m) => ({
      id: m.id,
      x: m.latency_sec_per_page ?? 9999,
      y: m[yKey],
    }));
    return computeParetoFrontier(pts, true).paretoOptimalIds;
  }, [validModels, yKey]);

  useEffect(() => {
    if (validModels.length === 0) return;
    if (!chartRef.current) return;
    if (!instanceRef.current) {
      instanceRef.current = echarts.init(chartRef.current);
    }
    const chart = instanceRef.current;
    chart.resize();

    const isXuan = theme === 'xuan';
    const textColor = isXuan ? '#1e312c' : '#0f172a';
    const mutedColor = isXuan ? '#596c65' : '#64748b';
    const axisBorder = isXuan ? '#d4ddd7' : '#cbd5e1';
    const splitLine = isXuan ? '#dfe5df' : '#e2e8f0';
    const labelBg = 'rgba(255, 255, 255, 0.9)';

    const yLabelMap: Record<YScoreKey, string> = {
      overall_score: '综合分（各类版面 100-CER，越高越好）',
      regular_score: '常规古籍版面得分（100-CER，越高越好）',
      herb_dosage_accuracy: '药名/炮制/剂量实体准确率（%，越高越好）',
    };

    const yMin = yKey === 'regular_score' ? 82 : 68;

    const projectionLines: { coord: [number, number] }[][] = [];
    for (const m of validModels) {
      if (paretoIds.has(m.id) && m.latency_sec_per_page !== null) {
        const x = m.latency_sec_per_page;
        const y = m[yKey];
        projectionLines.push([
          { coord: [x, yMin] },
          { coord: [x, y] },
        ]);
        projectionLines.push([
          { coord: [x, y] },
          { coord: [120, y] },
        ]);
      }
    }

    const option: echarts.EChartsOption = {
      animationDuration: 350,
      backgroundColor: 'transparent',
      grid: {
        left: 64,
        right: 36,
        top: 26,
        bottom: 56,
        show: true,
        backgroundColor: '#ffffff',
        borderColor: axisBorder,
      },
      tooltip: {
        trigger: 'item',
        backgroundColor: '#ffffff',
        borderColor: axisBorder,
        textStyle: { color: textColor, fontSize: 12 },
        formatter: (params: unknown) => {
          const p = params as { data?: { raw?: OcrModel } };
          const m = p.data?.raw;
          if (!m) return '';
          const vram = formatOcrVram(m.min_vram_gb, m.deployment_mode);
          return `
            <div style="min-width:195px;line-height:1.65">
              <div style="font-weight:700;font-size:13px;margin-bottom:3px">${m.name}</div>
              <div>综合分（各类版面）：<b>${m.overall_score.toFixed(1)}</b></div>
              <div>常规古籍得分：<b>${m.regular_score.toFixed(1)}</b></div>
              <div>药名/剂量准确率：<b>${m.herb_dosage_accuracy.toFixed(1)}%</b></div>
              <hr style="margin:5px 0;border:none;border-top:1px solid ${splitLine}"/>
              <div>单页耗时：<b>${m.latency_sec_per_page !== null ? `${m.latency_sec_per_page.toFixed(1)} s` : '未提供'}</b> ｜ 显存：<b>${vram.label}</b></div>
              <div>坐标粒度：<b>${m.coord_granularity}</b> ｜ 接口：<b>${m.api_available ? '支持' : '无'}</b></div>
            </div>
          `;
        },
      },
      xAxis: {
        type: 'log',
        logBase: 10,
        min: 0.4,
        max: 120,
        name: '单页耗时（秒，对数轴，越短越好）',
        nameLocation: 'middle',
        nameGap: 34,
        nameTextStyle: { color: mutedColor, fontSize: 12, fontWeight: 500 },
        axisLabel: {
          color: mutedColor,
          fontSize: 12,
          formatter: (val: number) => ([0.5, 1, 5, 10, 20, 50, 100].includes(val) ? String(val) : ''),
        },
        axisTick: { show: false },
        splitLine: { show: true, lineStyle: { color: splitLine, type: 'dashed' } },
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
        nameTextStyle: { color: mutedColor, fontSize: 12, fontWeight: 500 },
        axisLabel: { color: mutedColor, fontSize: 12 },
        splitLine: { show: true, lineStyle: { color: splitLine, type: 'dashed' } },
        axisLine: { lineStyle: { color: axisBorder } },
      },
      series: [
        {
          type: 'scatter',
          z: 5,
          symbolSize: (val: number[]) => (val[2] === 1 ? 14 : 11),
          label: {
            show: true,
            position: 'top',
            distance: 7,
            formatter: '{b}',
            color: textColor,
            backgroundColor: labelBg,
            padding: [2, 4],
            borderRadius: 2,
            fontSize: 12,
            fontWeight: 600,
            fontFamily: '"Segoe UI", "Noto Sans SC", sans-serif',
          },
          labelLayout: {
            moveOverlap: 'shiftY',
            hideOverlap: false,
          },
          markLine: {
            silent: true,
            z: 1,
            symbol: ['none', 'none'],
            lineStyle: {
              type: 'dashed',
              width: 1.2,
              color: isXuan ? 'rgba(20, 75, 63, 0.35)' : 'rgba(29, 78, 216, 0.35)',
            },
            data: projectionLines as never,
          },
          data: validModels.map((m, idx) => {
            const labelPositionMap: Record<string, 'top' | 'bottom' | 'left' | 'right'> = {
              'paddleocr-vl-1.8': 'left',
              ovisocr3: 'top',
              'hunyuanocr-1.5': 'right',
              'paddleocr-vl-1.6': 'left',
              'xiaomi-ocr-0': 'right',
              'pp-ocrv6-corr': 'right',
              'pp-ocrv6': 'bottom',
              'glm-ocr': 'top',
              'minicpm-ocr': 'bottom',
              'mineru-4.0': 'bottom',
              'dots-mocr': 'bottom',
              'unlimited-ocr-2': 'bottom',
            };
            return {
              name: m.name,
              value: [m.latency_sec_per_page ?? 1, m[yKey], paretoIds.has(m.id) ? 1 : 0],
              raw: m,
              label: { position: labelPositionMap[m.id] ?? 'top' },
              itemStyle: {
                color: DOT_PALETTE[idx % DOT_PALETTE.length],
                borderColor: paretoIds.has(m.id) ? '#ffffff' : 'transparent',
                borderWidth: paretoIds.has(m.id) ? 2 : 0,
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
  }, [validModels, paretoIds, theme, yKey]);

  useEffect(() => {
    return () => {
      instanceRef.current?.dispose();
      instanceRef.current = null;
    };
  }, []);

  async function handleExportPareto() {
    if (validModels.length === 0) return;
    setExportError(null);
    setExporting(true);
    try {
      await exportElementAsPng(
        exportRef.current,
        `tcm-eval-ocr-pareto-${yKey}-${data.meta.updated_at}.png`,
        '#ffffff'
      );
    } catch (err) {
      setExportError(err instanceof Error ? err.message : '导出效能图 PNG 失败，请重试。');
    } finally {
      setExporting(false);
    }
  }

  return (
    <section
      id="ocr-pareto"
      ref={exportRef}
      className="border p-5 sm:p-6"
      style={{
        backgroundColor: 'var(--f-surface)',
        borderColor: 'var(--f-border)',
      }}
    >
      {/* Export-only brand header */}
      <div
        className="f-export-only mb-4 items-center justify-between border-b pb-3"
        style={{ borderColor: 'var(--f-border)' }}
      >
        <div className="flex items-center gap-2.5">
          <BrandSeal size={28} />
          <span className="font-display text-base font-bold" style={{ color: 'var(--f-deep)' }}>
            {SITE_CONFIG.brandZh} · {SITE_CONFIG.brandEn}
          </span>
          <span className="text-xs font-semibold" style={{ color: 'var(--f-red)' }}>
            {sourceSummary.exportStatusLabel}
          </span>
        </div>
        <span className="text-xs tabular-nums" style={{ color: 'var(--f-secondary)' }}>
          协议 {data.meta.version} · 数据日期 {data.meta.updated_at}
        </span>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-display text-lg font-bold" style={{ color: 'var(--f-deep)' }}>
              {data.meta.pareto_title}
            </h2>
            {sourceSummary.hasDemo && (
              <span
                className="rounded-[2px] border px-2 py-0.5 text-xs font-semibold whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--accent-seal-soft)',
                  color: 'var(--f-red)',
                  borderColor: 'rgba(171, 58, 41, 0.24)',
                }}
              >
                演示数据
              </span>
            )}
          </div>
          <p className="text-xs tabular-nums" style={{ color: 'var(--f-secondary)' }}>
            横轴：单页耗时（秒，对数轴） ｜ 纵轴：{Y_KEY_SHORT_LABELS[yKey]} ｜ 绘入：{validModels.length}/{data.models.length} 款模型
            {filterSummary ? `（${filterSummary}）` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5" data-export-ignore="true">
          <FSelect
            value={yKey}
            onChange={(e) => setYKey(e.target.value as YScoreKey)}
            ariaLabel="选择 OCR 散点图纵轴指标"
            bordered
            options={[
              { value: 'overall_score', label: '纵轴：综合分（各类版面）' },
              { value: 'regular_score', label: '纵轴：常规古籍得分' },
              { value: 'herb_dosage_accuracy', label: '纵轴：药名/剂量准确率' },
            ]}
          />

          <button
            type="button"
            disabled={exporting || validModels.length === 0}
            onClick={handleExportPareto}
            className="f-btn-outline"
          >
            <Download className="h-4 w-4" strokeWidth={1.75} />
            <span>{exporting ? '导出中...' : '导出效能图'}</span>
          </button>
        </div>
      </div>

      {exportError && (
        <div
          role="alert"
          data-export-ignore="true"
          className="mt-3 flex items-center justify-between gap-2 rounded-[3px] border px-3 py-2 text-xs"
          style={{
            backgroundColor: 'var(--accent-seal-soft)',
            borderColor: 'var(--f-red)',
            color: 'var(--f-ink)',
          }}
        >
          <span>
            <strong>导出失败：</strong>
            {exportError}
          </span>
          <button
            type="button"
            onClick={() => setExportError(null)}
            aria-label="关闭导出错误提示"
            className="p-0.5 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className={validModels.length > 0 ? 'mt-3 block' : 'hidden'}>
        <div ref={chartRef} className="h-[400px] w-full sm:h-[430px]" />
      </div>
      {validModels.length === 0 && (
        <div
          className="mt-3 flex h-56 items-center justify-center border text-sm"
          style={{
            backgroundColor: 'var(--f-subtle-bg)',
            borderColor: 'var(--f-rule)',
            color: 'var(--f-secondary)',
          }}
        >
          当前筛选条件下暂无具备有效单页耗时的模型
        </div>
      )}

      <div
        className="mt-3 space-y-1 border-t pt-3 pr-4 text-xs"
        style={{ borderColor: 'var(--f-deep)', color: 'var(--f-secondary)' }}
      >
        <p className="w-full leading-relaxed">
          虚线投影标示当前纵轴指标下的耗时-质量效能前沿点（同耗时先保留最高得分，再取速度更快、得分更高包络）。
        </p>
        <p className="w-full leading-relaxed tabular-nums">
          <span className="whitespace-nowrap">
            范围：{validModels.length}/{data.models.length} 款模型{filterSummary ? `（${filterSummary}）` : ''}
          </span>{' '}
          · <span className="whitespace-nowrap">纵轴：{Y_KEY_SHORT_LABELS[yKey]}</span> ｜{' '}
          <span className="whitespace-nowrap">
            {SITE_CONFIG.brandZh} · {SITE_CONFIG.brandEn}
          </span>{' '}
          ｜ <span className="whitespace-nowrap">{sourceSummary.exportStatusLabel}</span> ｜{' '}
          <span className="whitespace-nowrap">协议 {data.meta.version}</span> ｜{' '}
          <span className="whitespace-nowrap">数据日期 {data.meta.updated_at}</span>
        </p>
      </div>
    </section>
  );
}
