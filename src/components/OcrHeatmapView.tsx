import { useMemo, useRef, useState } from 'react';
import { Download, Info } from 'lucide-react';
import { SITE_CONFIG } from '../config/site';
import type { OcrBenchmarkData, OcrCategory, ThemeMode } from '../types/eval';
import {
  getErrorRateStyle,
  getGranularityStyle,
  getLatencyStyle,
  getScoreStyle,
} from '../utils/colorScale';
import { exportElementAsPng } from '../utils/exportImage';
import { OcrParetoChart } from './OcrParetoChart';

interface OcrHeatmapViewProps {
  data: OcrBenchmarkData;
  theme: ThemeMode;
}

type MetricMode = 'cer' | 'entity_cer';
type SortMode = 'regular_score' | 'overall_score' | 'herb_dosage_accuracy' | 'latency';

export function OcrHeatmapView({ data, theme }: OcrHeatmapViewProps) {
  const [metricMode, setMetricMode] = useState<MetricMode>('cer');
  const [sortMode, setSortMode] = useState<SortMode>('regular_score');
  const [activeCategory, setActiveCategory] = useState<OcrCategory | null>(null);
  const [exporting, setExporting] = useState(false);
  const heatmapCardRef = useRef<HTMLDivElement>(null);

  const regularCategories = useMemo(
    () => data.categories.filter((c) => c.group === 'regular'),
    [data.categories]
  );
  const irregularCategories = useMemo(
    () => data.categories.filter((c) => c.group === 'irregular'),
    [data.categories]
  );

  const sortedModels = useMemo(() => {
    const copy = [...data.models];
    copy.sort((a, b) => {
      if (sortMode === 'latency') return a.latency_sec_per_page - b.latency_sec_per_page;
      if (sortMode === 'overall_score') return b.overall_score - a.overall_score;
      if (sortMode === 'herb_dosage_accuracy') return b.herb_dosage_accuracy - a.herb_dosage_accuracy;
      return b.regular_score - a.regular_score;
    });
    return copy;
  }, [data.models, sortMode]);

  const rowMinMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const cat of data.categories) {
      const vals = sortedModels.map((m) =>
        metricMode === 'cer' ? m.cer_by_category[cat.id] : m.entity_cer_by_category[cat.id]
      );
      map[cat.id] = Math.min(...vals);
    }
    return map;
  }, [data.categories, sortedModels, metricMode]);

  const summaryBest = useMemo(() => {
    return {
      regular_score: Math.max(...sortedModels.map((m) => m.regular_score)),
      overall_score: Math.max(...sortedModels.map((m) => m.overall_score)),
      herb_dosage_accuracy: Math.max(...sortedModels.map((m) => m.herb_dosage_accuracy)),
      latency: Math.min(...sortedModels.map((m) => m.latency_sec_per_page)),
      vram: Math.min(...sortedModels.map((m) => m.min_vram_gb)),
    };
  }, [sortedModels]);

  async function handleExportHeatmap() {
    setExporting(true);
    try {
      await exportElementAsPng(
        heatmapCardRef.current,
        `tcm-eval-ocr-heatmap-${metricMode}-${data.meta.updated_at}.png`,
        theme === 'xuan' ? '#f4ead6' : '#f8fafc'
      );
    } finally {
      setExporting(false);
    }
  }

  const isXuan = theme === 'xuan';
  const canvasBg = isXuan ? '#f4ead6' : '#ffffff';
  const headerCellBg = isXuan ? '#efe2c8' : '#f4f5f7';
  const borderCol = isXuan ? '#d8c7a7' : '#e2e6ec';

  const renderCategoryRows = (cats: OcrCategory[], groupLabel: string) =>
    cats.map((cat, idx) => {
      const bestVal = rowMinMap[cat.id];
      return (
        <tr key={cat.id} className="group">
          {idx === 0 && (
            <th
              rowSpan={cats.length}
              className="w-9 px-1 py-2 text-center font-display text-xs font-bold tracking-[0.22em]"
              style={{
                backgroundColor: headerCellBg,
                border: `1px solid ${borderCol}`,
                color: 'var(--text-primary)',
                writingMode: 'vertical-rl',
              }}
            >
              {groupLabel}
            </th>
          )}
          <th
            onClick={() => setActiveCategory(cat)}
            title={cat.description}
            className="min-w-[116px] cursor-pointer px-2.5 py-2 text-right font-display text-xs font-bold whitespace-nowrap transition-colors hover:underline"
            style={{
              backgroundColor: activeCategory?.id === cat.id ? 'var(--accent-primary-soft)' : headerCellBg,
              border: `1px solid ${borderCol}`,
              color: 'var(--text-primary)',
            }}
          >
            {cat.name}
          </th>
          {sortedModels.map((m) => {
            const val = metricMode === 'cer' ? m.cer_by_category[cat.id] : m.entity_cer_by_category[cat.id];
            const isBest = Math.abs(val - bestVal) < 0.001;
            const style = getErrorRateStyle(val);
            return (
              <td
                key={m.id}
                onClick={() => setActiveCategory(cat)}
                title={`${m.name} · ${cat.name}：${val.toFixed(1)}%`}
                className="min-w-[66px] cursor-pointer px-1.5 py-2 text-center text-[11px] font-semibold tabular-nums transition-transform hover:scale-[1.03]"
                style={{
                  backgroundColor: style.backgroundColor,
                  color: style.color,
                  border: `1px solid ${borderCol}`,
                }}
              >
                <span>{val.toFixed(1)}%</span>
                {isBest && (
                  <span className="ml-0.5 text-[11px]" style={{ color: '#ffe552', textShadow: '0 0 2px rgba(0,0,0,0.45)' }}>
                    ★
                  </span>
                )}
              </td>
            );
          })}
        </tr>
      );
    });

  return (
    <div className="space-y-5">
      {/* Control bar */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5 sm:p-6">
        <div className="space-y-0.5">
          <h2 className="font-display text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
            中医古籍与临床文书 OCR 专项
          </h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {data.meta.sample_summary}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* CER vs Herb/Dosage Entity-CER toggle */}
          <div
            className="inline-flex rounded-xl p-1 text-xs"
            style={{ backgroundColor: 'var(--bg-surface-alt)' }}
          >
            <button
              type="button"
              onClick={() => setMetricMode('cer')}
              className="rounded-lg px-2.5 py-1 font-medium transition-all cursor-pointer"
              style={{
                backgroundColor: metricMode === 'cer' ? 'var(--bg-surface)' : 'transparent',
                color: metricMode === 'cer' ? 'var(--text-primary)' : 'var(--text-secondary)',
                boxShadow: metricMode === 'cer' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
              }}
            >
              全页错误率 (CER)
            </button>
            <button
              type="button"
              onClick={() => setMetricMode('entity_cer')}
              className="rounded-lg px-2.5 py-1 font-medium transition-all cursor-pointer"
              style={{
                backgroundColor: metricMode === 'entity_cer' ? 'var(--bg-surface)' : 'transparent',
                color: metricMode === 'entity_cer' ? 'var(--accent-seal)' : 'var(--text-secondary)',
                boxShadow: metricMode === 'entity_cer' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
              }}
            >
              药名/剂量错误率
            </button>
          </div>

          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="rounded-lg px-2.5 py-1.5 text-xs outline-none cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface-alt)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="regular_score">按常规版面得分</option>
            <option value="overall_score">按各类版面得分</option>
            <option value="herb_dosage_accuracy">按药名/剂量准确率</option>
            <option value="latency">按单页耗时从快到慢</option>
          </select>

          <button
            type="button"
            disabled={exporting}
            onClick={handleExportHeatmap}
            className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90 cursor-pointer"
            style={{ backgroundColor: isXuan ? 'var(--accent-seal)' : 'var(--accent-primary)' }}
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>{exporting ? '生成中...' : '导出热力图 PNG'}</span>
          </button>
        </div>
      </div>

      {/* Exportable Antique-Paper Heatmap Canvas (modeled after user's reference Image 1) */}
      <div
        ref={heatmapCardRef}
        className="overflow-hidden rounded-2xl border p-5 sm:p-7 shadow-md"
        style={{
          backgroundColor: canvasBg,
          borderColor: borderCol,
        }}
      >
        <div className="mb-4 border-b pb-3 text-center" style={{ borderColor: borderCol }}>
          <h3 className="font-display text-xl font-bold tracking-wide sm:text-2xl" style={{ color: 'var(--text-primary)' }}>
            {metricMode === 'cer'
              ? `${data.meta.title}（${data.meta.updated_at}）`
              : `开源本地OCR模型药名/炮制/剂量致命错误率热力图（${data.meta.updated_at}）`}
          </h3>
          <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
            {metricMode === 'cer'
              ? '数值为各细分版面字符错误率 CER（越低越绿越好，★ 为该行最优）；点击任意行名可查看分型样本定义。'
              : '仅统计药名、炮制（如炙/先煎/去皮）及剂量关键实体误识率（越低越安全，★ 为该行最优）。'}
          </p>
        </div>

        <div className="overflow-x-auto pb-2 pr-14">
          <table className="mx-auto w-full border-collapse">
            <thead>
              <tr>
                <th colSpan={2} className="align-bottom pb-2 pr-2 text-right text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  版面分型 ↓ / 本地模型 →
                </th>
                {sortedModels.map((m) => (
                  <th key={m.id} className="relative h-36 min-w-[66px] align-bottom p-0">
                    <div className="absolute bottom-2 left-1/2 origin-bottom-left -translate-x-1 -rotate-[52deg] whitespace-nowrap font-display text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                      {m.name}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {renderCategoryRows(regularCategories, '常规古籍')}
              {renderCategoryRows(irregularCategories, '临床非常规')}

              {/* Summary & Engineering Property Rows (exact tribute to reference image 1) */}
              <tr>
                <th
                  colSpan={2}
                  className="px-2.5 py-2 text-right font-display text-xs font-bold whitespace-nowrap"
                  style={{ backgroundColor: headerCellBg, border: `1px solid ${borderCol}`, color: 'var(--text-primary)' }}
                >
                  常规版面得分
                </th>
                {sortedModels.map((m) => {
                  const style = getScoreStyle(m.regular_score);
                  const isBest = Math.abs(m.regular_score - summaryBest.regular_score) < 0.01;
                  return (
                    <td
                      key={m.id}
                      className="px-1.5 py-2 text-center text-[11px] font-bold tabular-nums whitespace-nowrap"
                      style={{ backgroundColor: style.backgroundColor, color: style.color, border: `1px solid ${borderCol}` }}
                    >
                      {m.regular_score.toFixed(1)} 分
                      {isBest && <span className="ml-0.5 text-[#ffe552]">★</span>}
                    </td>
                  );
                })}
              </tr>

              <tr>
                <th
                  colSpan={2}
                  className="px-2.5 py-2 text-right font-display text-xs font-bold whitespace-nowrap"
                  style={{ backgroundColor: headerCellBg, border: `1px solid ${borderCol}`, color: 'var(--text-primary)' }}
                >
                  各类版面得分
                </th>
                {sortedModels.map((m) => {
                  const style = getScoreStyle(m.overall_score);
                  const isBest = Math.abs(m.overall_score - summaryBest.overall_score) < 0.01;
                  return (
                    <td
                      key={m.id}
                      className="px-1.5 py-2 text-center text-[11px] font-bold tabular-nums whitespace-nowrap"
                      style={{ backgroundColor: style.backgroundColor, color: style.color, border: `1px solid ${borderCol}` }}
                    >
                      {m.overall_score.toFixed(1)} 分
                      {isBest && <span className="ml-0.5 text-[#ffe552]">★</span>}
                    </td>
                  );
                })}
              </tr>

              <tr>
                <th
                  colSpan={2}
                  className="px-2.5 py-2 text-right font-display text-xs font-bold whitespace-nowrap"
                  style={{ backgroundColor: headerCellBg, border: `1px solid ${borderCol}`, color: 'var(--text-primary)' }}
                >
                  药名/剂量准确率
                </th>
                {sortedModels.map((m) => {
                  const style = getScoreStyle(m.herb_dosage_accuracy);
                  const isBest = Math.abs(m.herb_dosage_accuracy - summaryBest.herb_dosage_accuracy) < 0.01;
                  return (
                    <td
                      key={m.id}
                      className="px-1.5 py-2 text-center text-[11px] font-bold tabular-nums whitespace-nowrap"
                      style={{ backgroundColor: style.backgroundColor, color: style.color, border: `1px solid ${borderCol}` }}
                    >
                      {m.herb_dosage_accuracy.toFixed(1)}%
                      {isBest && <span className="ml-0.5 text-[#ffe552]">★</span>}
                    </td>
                  );
                })}
              </tr>

              <tr>
                <th
                  colSpan={2}
                  className="px-2.5 py-2 text-right font-display text-xs font-bold whitespace-nowrap"
                  style={{ backgroundColor: headerCellBg, border: `1px solid ${borderCol}`, color: 'var(--text-primary)' }}
                >
                  单页耗时*
                </th>
                {sortedModels.map((m) => {
                  const style = getLatencyStyle(m.latency_sec_per_page);
                  const isBest = Math.abs(m.latency_sec_per_page - summaryBest.latency) < 0.01;
                  return (
                    <td
                      key={m.id}
                      className="px-1.5 py-2 text-center text-[11px] font-bold tabular-nums whitespace-nowrap"
                      style={{ backgroundColor: style.backgroundColor, color: style.color, border: `1px solid ${borderCol}` }}
                    >
                      {m.latency_sec_per_page.toFixed(1)} s
                      {isBest && <span className="ml-0.5 text-[#ffe552]">★</span>}
                    </td>
                  );
                })}
              </tr>

              <tr>
                <th
                  colSpan={2}
                  className="px-2.5 py-2 text-right font-display text-xs font-bold whitespace-nowrap"
                  style={{ backgroundColor: headerCellBg, border: `1px solid ${borderCol}`, color: 'var(--text-primary)' }}
                >
                  坐标粒度
                </th>
                {sortedModels.map((m) => {
                  const style = getGranularityStyle(m.coord_granularity);
                  return (
                    <td
                      key={m.id}
                      className="px-1.5 py-2 text-center text-[11px] font-bold whitespace-nowrap"
                      style={{ backgroundColor: style.backgroundColor, color: style.color, border: `1px solid ${borderCol}` }}
                    >
                      {m.coord_granularity}
                    </td>
                  );
                })}
              </tr>

              <tr>
                <th
                  colSpan={2}
                  className="px-2.5 py-2 text-right font-display text-xs font-bold whitespace-nowrap"
                  style={{ backgroundColor: headerCellBg, border: `1px solid ${borderCol}`, color: 'var(--text-primary)' }}
                >
                  API调用
                </th>
                {sortedModels.map((m) => (
                  <td
                    key={m.id}
                    className="px-1.5 py-2 text-center text-[11px] font-bold whitespace-nowrap"
                    style={{
                      backgroundColor: m.api_available ? '#5fb856' : '#a92c24',
                      color: m.api_available ? '#1b2416' : '#fffdf8',
                      border: `1px solid ${borderCol}`,
                    }}
                  >
                    {m.api_available ? '可' : '无'}
                  </td>
                ))}
              </tr>

              <tr>
                <th
                  colSpan={2}
                  className="px-2.5 py-2 text-right font-display text-xs font-bold whitespace-nowrap"
                  style={{ backgroundColor: headerCellBg, border: `1px solid ${borderCol}`, color: 'var(--text-primary)' }}
                >
                  最低显存
                </th>
                {sortedModels.map((m) => {
                  const isBest = m.min_vram_gb === summaryBest.vram;
                  return (
                    <td
                      key={m.id}
                      className="px-1.5 py-2 text-center text-[11px] font-semibold tabular-nums whitespace-nowrap"
                      style={{
                        backgroundColor: isXuan ? '#fbf4e4' : '#ffffff',
                        color: 'var(--text-primary)',
                        border: `1px solid ${borderCol}`,
                      }}
                    >
                      {m.min_vram_gb} GB
                      {isBest && <span className="ml-0.5 text-emerald-700">★</span>}
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>

        {/* Footnote & Watermark inside exportable card */}
        <div className="mt-4 flex flex-col justify-between gap-2 border-t pt-3 text-[11px] leading-relaxed sm:flex-row sm:items-end" style={{ borderColor: borderCol, color: 'var(--text-secondary)' }}>
          <p className="max-w-4xl">{data.meta.hardware_footnote}</p>
          <span className="shrink-0 font-display text-xs font-semibold" style={{ color: isXuan ? 'var(--accent-seal)' : 'var(--text-muted)' }}>
            {SITE_CONFIG.watermark} · {data.meta.version}
          </span>
        </div>
      </div>

      {/* Interactive Category Detail Bar */}
      {activeCategory && (
        <div
          className="surface-card flex items-start gap-2.5 rounded-xl px-4 py-3 text-xs"
          style={{ color: 'var(--text-primary)' }}
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} style={{ color: 'var(--accent-primary)' }} />
          <div>
            <strong>
              分型说明：{activeCategory.name}（{activeCategory.group === 'regular' ? '常规古籍版面' : '临床极难/非常规版面'} · 样本量 {activeCategory.sample_pages} 页）
            </strong>
            <p className="mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              {activeCategory.description}
            </p>
          </div>
        </div>
      )}

      {/* Companion Log-Axis Latency vs Quality Scatter Plot (modeled after user's reference Image 2) */}
      <OcrParetoChart data={data} theme={theme} />
    </div>
  );
}
