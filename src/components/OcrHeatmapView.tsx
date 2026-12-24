import { Fragment, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Download,
  Grid2X2,
  Info,
  RotateCcw,
  ScanText,
  Search,
  X,
} from 'lucide-react';
import { SITE_CONFIG } from '../config/site';
import type { OcrBenchmarkData, OcrCategory, OcrModel, ThemeMode } from '../types/eval';
import {
  ERROR_RATE_STOPS,
  getErrorRateLegendGradient,
  getErrorRateStyle,
} from '../utils/colorScale';
import { exportElementAsPng } from '../utils/exportImage';
import {
  formatOcrVram,
  resolveItemSource,
  SOURCE_META_MAP,
  summarizeItemSources,
} from '../utils/formatters';
import { FSelect } from './FSelect';
import { BrandSeal, ModelIcon } from './ModelIcon';
import { OcrParetoChart } from './OcrParetoChart';

interface OcrHeatmapViewProps {
  data: OcrBenchmarkData;
  theme: ThemeMode;
  onOpenOcrCases?: () => void;
}

type MetricMode = 'cer' | 'entity_cer';
type SortMode = 'overall_score' | 'regular_score' | 'herb_dosage_accuracy' | 'latency';
type VramCapFilter = 'all' | '4' | '8' | '12' | '16';

const SHORT_CATEGORY_LABELS: Record<string, string> = {
  woodblock_plain: '无夹注刻本',
  woodblock_interlinear: '双行夹注',
  kaishu_manuscript: '楷书抄本',
  herb_diagram_mixed: '本草图文',
  republic_medical_print: '民国铅印',
  four_in_one_scan: '四拼影印',
  blurry_damaged_scan: '模糊虫蛀',
  stamped_clinic_rx: '门诊处方',
  cursive_tcm_rx: '草书处方',
};

const SORT_LABELS: Record<SortMode, string> = {
  overall_score: '综合分（各类版面降序）',
  regular_score: '常规古籍得分（降序）',
  herb_dosage_accuracy: '药名/剂量准确率（降序）',
  latency: '单页耗时（从快到慢）',
};

const FORMULA_LABELS: Record<NonNullable<OcrBenchmarkData['meta']['aggregation_formula']>, string> = {
  category_macro_mean: '分型等权宏平均（100 - 纳入版面错误率算术均值）',
  page_weighted_mean: '按页加权平均（100 - 按 sample_pages 加权错误率）',
  char_micro_mean: '按总字符/实体微平均（100 - 总错字÷总字数）',
};

function formatOcrConfigLine(m: OcrModel): string {
  const vram = formatOcrVram(m.min_vram_gb, m.deployment_mode);
  const vramPart =
    vram.kind === 'positive'
      ? `最低显存 ${m.min_vram_gb} GB`
      : vram.kind === 'zero'
        ? '0 GB（纯 CPU）'
        : vram.label;
  return m.params ? `${m.params} · ${vramPart}` : vramPart;
}

export function OcrHeatmapView({ data, theme, onOpenOcrCases }: OcrHeatmapViewProps) {
  const [metricMode, setMetricMode] = useState<MetricMode>('cer');
  const [sortMode, setSortMode] = useState<SortMode>('overall_score');
  const [vramFilter, setVramFilter] = useState<VramCapFilter>('all');
  const [search, setSearch] = useState('');
  const [heatmapOn, setHeatmapOn] = useState(false);
  const [forceHeatmapCapture, setForceHeatmapCapture] = useState(false);
  const [activeCategory, setActiveCategory] = useState<OcrCategory | null>(null);
  const [expandedModelId, setExpandedModelId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const matrixCardRef = useRef<HTMLDivElement>(null);

  const regularCategories = useMemo(
    () => data.categories.filter((c) => c.group === 'regular'),
    [data.categories]
  );
  const irregularCategories = useMemo(
    () => data.categories.filter((c) => c.group === 'irregular'),
    [data.categories]
  );

  // Global overall_score rank across all models (never overwritten by secondary sorts)
  const overallRankMap = useMemo(() => {
    const sorted = [...data.models].sort((a, b) => b.overall_score - a.overall_score);
    const map: Record<string, number> = {};
    let rank = 1;
    for (let i = 0; i < sorted.length; i++) {
      if (i > 0 && sorted[i].overall_score < sorted[i - 1].overall_score) {
        rank = i + 1;
      }
      map[sorted[i].id] = rank;
    }
    return map;
  }, [data.models]);

  const filteredModels = useMemo(() => {
    return data.models.filter((m) => {
      if (vramFilter !== 'all') {
        const cap = Number(vramFilter);
        if (m.min_vram_gb === null || m.min_vram_gb === undefined || m.min_vram_gb > cap) {
          return false;
        }
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (!m.name.toLowerCase().includes(q) && !m.organization.toLowerCase().includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [data.models, vramFilter, search]);

  const sortedModels = useMemo(() => {
    const copy = [...filteredModels];
    copy.sort((a, b) => {
      if (sortMode === 'latency') {
        return (a.latency_sec_per_page ?? 99999) - (b.latency_sec_per_page ?? 99999);
      }
      if (sortMode === 'regular_score') return b.regular_score - a.regular_score;
      if (sortMode === 'herb_dosage_accuracy') return b.herb_dosage_accuracy - a.herb_dosage_accuracy;
      return b.overall_score - a.overall_score;
    });
    return copy;
  }, [filteredModels, sortMode]);

  const sourceSummary = useMemo(
    () => summarizeItemSources(sortedModels, data.meta.is_demo_data),
    [sortedModels, data.meta.is_demo_data]
  );

  // Per-category minimum valid finite error rate (0.0 is valid, null/undefined excluded)
  const colMinMap = useMemo(() => {
    const map: Record<string, number> = {};
    if (sortedModels.length === 0) return map;
    for (const cat of data.categories) {
      const vals = sortedModels
        .map((m) => (metricMode === 'cer' ? m.cer_by_category?.[cat.id] : m.entity_cer_by_category?.[cat.id]))
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      if (vals.length > 0) {
        map[cat.id] = Math.min(...vals);
      }
    }
    return map;
  }, [data.categories, sortedModels, metricMode]);

  const hasActiveFilters = vramFilter !== 'all' || search.trim().length > 0;
  const isDefaultSort = sortMode === 'overall_score';

  const filterSummary = useMemo(() => {
    const parts: string[] = [];
    if (vramFilter !== 'all') parts.push(`显存 ≤ ${vramFilter} GB`);
    if (search.trim()) parts.push(`搜索“${search.trim()}”`);
    parts.push(`${sortedModels.length}/${data.models.length} 款模型`);
    return parts.join(' · ');
  }, [vramFilter, search, sortedModels.length, data.models.length]);

  const handleReset = () => {
    setVramFilter('all');
    setSearch('');
    setSortMode('overall_score');
  };

  const showColoredHeatmap = heatmapOn || forceHeatmapCapture;
  const legendGradient = useMemo(() => getErrorRateLegendGradient(), []);
  const metricLabel = metricMode === 'cer' ? '全页字符错误率 (CER)' : '关键实体错误率（药名/炮制/剂量）';
  const formulaKey = data.meta.aggregation_formula ?? 'category_macro_mean';

  async function handleExportHeatmap() {
    if (sortedModels.length === 0) return;
    setExportError(null);
    setExporting(true);
    setForceHeatmapCapture(true);
    try {
      // Allow React to flush heatmap cell colors & continuous color ramp before capture
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      await exportElementAsPng(
        matrixCardRef.current,
        `tcm-eval-ocr-heatmap-${metricMode}-${data.meta.updated_at}.png`,
        '#ffffff'
      );
    } catch (err) {
      setExportError(err instanceof Error ? err.message : '导出热力图 PNG 失败，请重试。');
    } finally {
      setForceHeatmapCapture(false);
      setExporting(false);
    }
  }

  return (
    <div>
      {/* Toolbar (y = 252..325 on 1440px desktop) */}
      <div className="f-toolbar" data-export-ignore="true">
        {/* Left Metric & Section Switchers */}
        <div className="flex flex-wrap items-center gap-7">
          <button
            type="button"
            data-active={metricMode === 'cer'}
            aria-pressed={metricMode === 'cer'}
            onClick={() => setMetricMode('cer')}
            className="f-view-tab"
          >
            全页字符错误率
          </button>
          <button
            type="button"
            data-active={metricMode === 'entity_cer'}
            aria-pressed={metricMode === 'entity_cer'}
            onClick={() => setMetricMode('entity_cer')}
            className="f-view-tab"
          >
            关键实体错误率
          </button>
          <button
            type="button"
            onClick={() => {
              document.getElementById('ocr-pareto')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            className="f-view-tab"
          >
            效能对比
          </button>
        </div>

        {/* Middle Search / VRAM / Sort + Right Heatmap / Cases / Export */}
        <div className="flex w-full flex-wrap items-center justify-start gap-x-3 gap-y-2 md:w-auto md:flex-1 md:justify-end md:gap-x-4 md:gap-y-2.5">
          <div
            className="relative flex min-h-[44px] w-full items-center border-b pb-1 sm:w-[178px] md:min-h-0"
            style={{ borderColor: 'var(--f-border)' }}
          >
            <Search
              className="pointer-events-none h-4 w-4 shrink-0"
              strokeWidth={1.75}
              style={{ color: 'var(--f-secondary)' }}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索模型或机构"
              aria-label="搜索 OCR 模型或机构"
              className="w-full border-0 bg-transparent py-0.5 pr-5 pl-2 text-[13.5px] outline-none"
              style={{ color: 'var(--f-ink)' }}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="清除搜索词"
                className="absolute right-0 p-0.5 cursor-pointer"
                style={{ color: 'var(--f-secondary)' }}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <FSelect
            value={vramFilter}
            onChange={(e) => setVramFilter(e.target.value as VramCapFilter)}
            ariaLabel="按最低显存要求筛选"
            active={vramFilter !== 'all'}
            options={[
              { value: 'all', label: '显存要求' },
              { value: '4', label: '显存 ≤ 4 GB' },
              { value: '8', label: '显存 ≤ 8 GB' },
              { value: '12', label: '显存 ≤ 12 GB' },
              { value: '16', label: '显存 ≤ 16 GB' },
            ]}
          />

          <FSelect
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            ariaLabel="选择 OCR 模型排序口径"
            active={!isDefaultSort}
            options={[
              { value: 'overall_score', label: '排序：综合分' },
              { value: 'regular_score', label: '排序：常规古籍得分' },
              { value: 'herb_dosage_accuracy', label: '排序：药名/剂量准确率' },
              { value: 'latency', label: '排序：单页耗时 ↑' },
            ]}
          />

          {(hasActiveFilters || !isDefaultSort) && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex min-h-[34px] items-center gap-1 border-0 bg-transparent px-1.5 text-[13px] font-semibold cursor-pointer"
              style={{ color: 'var(--f-red)' }}
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.8} />
              <span>重置</span>
            </button>
          )}

          <span
            aria-hidden="true"
            className="hidden h-4 w-px lg:inline-block"
            style={{ backgroundColor: 'var(--f-border)' }}
          />

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              data-active={heatmapOn}
              aria-pressed={heatmapOn}
              onClick={() => setHeatmapOn((v) => !v)}
              className="f-btn-ghost"
            >
              <Grid2X2 className="h-4 w-4" strokeWidth={1.75} />
              <span>热力图</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (onOpenOcrCases) {
                  onOpenOcrCases();
                } else {
                  window.location.hash = '#cases?group=ocr';
                }
              }}
              className="f-btn-primary"
            >
              <ScanText className="h-4 w-4" strokeWidth={1.75} />
              <span>识别错例</span>
            </button>

            <button
              type="button"
              disabled={exporting || sortedModels.length === 0}
              onClick={handleExportHeatmap}
              title={sortedModels.length === 0 ? '当前筛选无匹配模型，无法导出' : '导出当前范围 OCR 热力图为高清 PNG'}
              className="f-btn-outline"
            >
              <Download className="h-4 w-4" strokeWidth={1.75} />
              <span>{exporting ? '导出中...' : '导出热力图'}</span>
            </button>
          </div>
        </div>
      </div>

      {exportError && (
        <div
          role="alert"
          data-export-ignore="true"
          className="mb-3 flex items-center justify-between gap-2 rounded-[3px] border px-3.5 py-2 text-xs"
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

      {/* Non-default sort clarification banner */}
      {!isDefaultSort && (
        <div
          data-export-ignore="true"
          className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-[3px] border px-3.5 py-2 text-xs"
          style={{
            backgroundColor: '#fdf8ef',
            borderColor: 'rgba(147, 96, 24, 0.28)',
            color: 'var(--f-ink)',
          }}
        >
          <span>
            <strong>当前排序：{SORT_LABELS[sortMode]}</strong>
            　行顺序反映该口径表现（单页耗时越短越好），名次列保留各类版面综合分原排名供对照。
          </span>
          <button
            type="button"
            onClick={() => setSortMode('overall_score')}
            className="border-0 bg-transparent p-0 font-semibold underline cursor-pointer"
            style={{ color: 'var(--f-green)' }}
          >
            恢复按综合分降序
          </button>
        </div>
      )}

      {/* Mobile horizontal scroll & active metric context cue */}
      <div
        data-export-ignore="true"
        className="mb-2 flex items-center justify-between rounded-[2px] border px-3 py-1.5 text-xs xl:hidden"
        style={{
          backgroundColor: 'var(--f-subtle-bg)',
          borderColor: 'var(--f-rule)',
          color: 'var(--f-secondary)',
        }}
      >
        <span>当前指标：{metricMode === 'cer' ? '全页 CER (%) ↓' : '实体 CER (%) ↓'}</span>
        <span>左右滑动查看 {data.categories.length} 类版面 →</span>
      </div>

      {/* Exportable Transposed Matrix / Heatmap Container */}
      <div ref={matrixCardRef} style={{ backgroundColor: 'var(--f-surface)' }}>
        {/* Export-only brand, protocol, metric, filter & sort header */}
        <div
          className="f-export-only mb-4 items-center justify-between border-b pb-3"
          style={{ borderColor: 'var(--f-border)' }}
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <BrandSeal size={30} />
              <span className="font-display text-lg font-bold" style={{ color: 'var(--f-deep)' }}>
                {SITE_CONFIG.brandZh} · {SITE_CONFIG.brandEn} —{' '}
                {metricMode === 'cer' ? '古籍与处方全页字符错误率热力图' : '药名/炮制/剂量关键实体错误率热力图'}
              </span>
            </div>
            <div className="text-xs tabular-nums" style={{ color: 'var(--f-secondary)' }}>
              指标：{metricLabel} · 范围：{filterSummary} · 排序：{SORT_LABELS[sortMode]}
            </div>
          </div>
          <div className="text-right text-xs tabular-nums" style={{ color: 'var(--f-secondary)' }}>
            <div className="font-semibold" style={{ color: 'var(--f-red)' }}>
              {sourceSummary.exportStatusLabel}
            </div>
            <div className="mt-0.5">
              协议 {data.meta.version} · 数据日期 {data.meta.updated_at}
            </div>
          </div>
        </div>

        {/* Continuous Color Ramp + Full Tick Scale (visible whenever heatmap mode or heatmap export is active) */}
        {showColoredHeatmap && (
          <div
            className="mb-3 border px-4 py-2.5 text-xs"
            style={{
              backgroundColor: 'var(--f-subtle-bg)',
              borderColor: 'var(--f-border)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2" style={{ color: 'var(--f-ink)' }}>
              <span className="f-export-nowrap font-semibold">
                {metricLabel}连续色阶（0%–100%，越低越绿越好）：
              </span>
              <span className="f-export-nowrap" style={{ color: 'var(--f-secondary)' }}>
                圆点标示该版面列最低有效错误率
                <span className="f-export-hide"> ｜ 点击版面列头可查看样本定义</span>
              </span>
            </div>
            <div
              className="mt-2 h-2.5 w-full rounded-[2px] border"
              style={{
                background: legendGradient,
                borderColor: 'var(--f-border)',
              }}
            />
            <div
              className="mt-1 flex items-center justify-between text-[11px] tabular-nums"
              style={{ color: 'var(--f-secondary)' }}
            >
              {ERROR_RATE_STOPS.map((s) => (
                <span key={s.at}>{s.at}%</span>
              ))}
            </div>
          </div>
        )}

        {/* Transposed Table: Models as Rows, Categories as Grouped Columns */}
        <div className="overflow-x-auto">
          <table className="f-table f-table--ocr">
            <thead>
              {/* Row 1 of 69px Double Header (34px) */}
              <tr className="h-[34px]">
                <th rowSpan={2} className="w-[46px] whitespace-nowrap px-1.5 text-center align-middle md:w-[64px] md:px-2">
                  名次
                </th>
                <th
                  rowSpan={2}
                  className="f-sticky-col w-[154px] min-w-[154px] max-w-[154px] px-2.5 text-left align-middle sm:w-[205px] sm:min-w-[205px] sm:max-w-[220px] lg:w-[231px] lg:min-w-[231px] lg:max-w-none"
                >
                  模型与配置
                </th>
                <th
                  rowSpan={2}
                  tabIndex={0}
                  aria-sort={sortMode === 'overall_score' ? 'descending' : 'none'}
                  onClick={() => setSortMode('overall_score')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSortMode('overall_score');
                    }
                  }}
                  className="w-[74px] whitespace-nowrap px-1.5 text-center align-middle cursor-pointer select-none hover:opacity-90 md:w-[96px] md:px-2"
                >
                  <span className="inline-flex items-center justify-center gap-1">
                    <span>综合分</span>
                    {sortMode === 'overall_score' && <ArrowDown className="h-3.5 w-3.5" strokeWidth={2} />}
                  </span>
                </th>
                {regularCategories.length > 0 && (
                  <th
                    colSpan={regularCategories.length}
                    className="border-b border-l px-2 text-center text-[13px] font-semibold"
                    style={{ borderColor: 'rgba(255, 255, 255, 0.18)' }}
                  >
                    常规古籍 · {metricMode === 'cer' ? 'CER (%) ↓' : '实体 CER (%) ↓'}
                  </th>
                )}
                {irregularCategories.length > 0 && (
                  <th
                    colSpan={irregularCategories.length}
                    className="border-b border-l px-2 text-center text-[13px] font-semibold"
                    style={{ borderColor: 'rgba(255, 255, 255, 0.18)' }}
                  >
                    非常规版面 · {metricMode === 'cer' ? 'CER (%) ↓' : '实体 CER (%) ↓'}
                  </th>
                )}
                <th
                  rowSpan={2}
                  tabIndex={0}
                  aria-sort={sortMode === 'latency' ? 'ascending' : 'none'}
                  onClick={() => setSortMode('latency')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSortMode('latency');
                    }
                  }}
                  className="w-[88px] border-l px-2 text-center align-middle leading-tight cursor-pointer select-none hover:opacity-90 md:w-[96px]"
                  style={{ borderColor: 'rgba(255, 255, 255, 0.18)' }}
                >
                  <div className="inline-flex items-center justify-center gap-0.5">
                    <span>单页耗时</span>
                    {sortMode === 'latency' && <ArrowUp className="h-3.5 w-3.5" strokeWidth={2} />}
                  </div>
                  <div className="mt-0.5 text-[11.5px] font-normal opacity-85">(秒)</div>
                </th>
              </tr>

              {/* Row 2 of 69px Double Header (35px) */}
              <tr className="h-[35px]">
                {[...regularCategories, ...irregularCategories].map((cat, idx) => {
                  const isGroupBoundary = idx === 0 || idx === regularCategories.length;
                  const shortName = SHORT_CATEGORY_LABELS[cat.id] ?? cat.name;
                  const isSelectedCat = activeCategory?.id === cat.id;
                  return (
                    <th
                      key={cat.id}
                      tabIndex={0}
                      onClick={() => setActiveCategory((prev) => (prev?.id === cat.id ? null : cat))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setActiveCategory((prev) => (prev?.id === cat.id ? null : cat));
                        }
                      }}
                      title={`${cat.name}（规划 ${cat.sample_pages} 页）：${cat.description ?? ''}（点击展开分型说明）`}
                      className={`min-w-[78px] px-1.5 text-center text-[12.5px] font-medium whitespace-nowrap cursor-pointer hover:underline ${
                        isGroupBoundary ? 'border-l' : ''
                      }`}
                      style={{
                        borderColor: 'rgba(255, 255, 255, 0.18)',
                        backgroundColor: isSelectedCat ? 'var(--f-deep)' : undefined,
                      }}
                    >
                      {shortName}
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody>
              {sortedModels.map((m, displayIdx) => {
                const overallRank = overallRankMap[m.id];
                const currentOrder = displayIdx + 1;
                const itemSource = resolveItemSource(m.source_type, data.meta.is_demo_data);
                const sourceMeta = SOURCE_META_MAP[itemSource];
                const expanded = expandedModelId === m.id;
                const allCats = [...regularCategories, ...irregularCategories];

                return (
                  <Fragment key={m.id}>
                    <tr>
                      {/* Rank */}
                      <td className="px-2 text-center align-middle">
                        <span
                          className="f-rank"
                          style={{
                            color: overallRank <= 3 ? 'var(--f-red)' : 'var(--f-secondary)',
                            fontWeight: overallRank <= 3 ? 600 : 400,
                          }}
                        >
                          {String(overallRank).padStart(2, '0')}
                        </span>
                        {!isDefaultSort && (
                          <div className="text-[10.5px] tabular-nums" style={{ color: 'var(--f-secondary)' }}>
                            序{currentOrder}
                          </div>
                        )}
                      </td>

                      {/* Model & Config (frozen across narrow & tablet horizontal scroll, static during PNG export) */}
                      <td className="f-sticky-col w-[154px] min-w-[154px] max-w-[154px] px-2.5 align-middle sm:w-[205px] sm:min-w-[205px] sm:max-w-[220px] lg:w-[231px] lg:min-w-[231px] lg:max-w-none">
                        <div className="flex items-center gap-2 py-0.5 sm:gap-2.5">
                          <ModelIcon domain="ocr" id={m.id} nameOrOrg={m.organization} size={20} />
                          <div className="min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => setExpandedModelId((prev) => (prev === m.id ? null : m.id))}
                              aria-expanded={expanded}
                              title={`${m.name}（点击展开常规得分、实体准确率、坐标粒度与接口详情）`}
                              className="f-export-nowrap block max-w-full border-0 bg-transparent p-0 text-left text-[13.5px] font-semibold leading-snug break-words whitespace-normal transition-colors hover:text-[var(--f-green)] sm:text-[15px] lg:whitespace-nowrap cursor-pointer"
                              style={{ color: 'var(--f-ink)' }}
                            >
                              {m.name}
                            </button>
                            <div className="truncate text-[12px] leading-tight" style={{ color: 'var(--f-secondary)' }}>
                              {formatOcrConfigLine(m)}
                              {sourceSummary.isMixed ? ` · ${sourceMeta.shortLabel}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Overall Score (always higher is better, never mixes CER & entity_cer) */}
                      <td className="f-score px-2 text-center align-middle">
                        <div>{m.overall_score.toFixed(1)}</div>
                        {sortMode === 'regular_score' && (
                          <div className="text-[10.5px] font-normal" style={{ color: 'var(--f-secondary)' }}>
                            常规 {m.regular_score.toFixed(1)}
                          </div>
                        )}
                        {sortMode === 'herb_dosage_accuracy' && (
                          <div className="text-[10.5px] font-normal" style={{ color: 'var(--f-secondary)' }}>
                            实体 {m.herb_dosage_accuracy.toFixed(1)}%
                          </div>
                        )}
                      </td>

                      {/* 9 Category Error Rate Cells (keyed strictly by m.id and cat.id) */}
                      {allCats.map((cat, cIdx) => {
                        const rawVal =
                          metricMode === 'cer' ? m.cer_by_category?.[cat.id] : m.entity_cer_by_category?.[cat.id];
                        const isValid = typeof rawVal === 'number' && Number.isFinite(rawVal);
                        const colMin = colMinMap[cat.id];
                        const isBest = isValid && colMin !== undefined && Math.abs(rawVal - colMin) < 1e-6;
                        const heatStyle = showColoredHeatmap && isValid ? getErrorRateStyle(rawVal) : null;
                        const isGroupStart = cIdx === regularCategories.length;

                        return (
                          <td
                            key={`${m.id}-${cat.id}`}
                            onClick={() => setActiveCategory(cat)}
                            title={
                              isValid
                                ? `${m.name} · ${cat.name}：${rawVal.toFixed(1)}%`
                                : `${m.name} · ${cat.name}：未提供`
                            }
                            className={`px-1.5 text-center align-middle text-[15px] whitespace-nowrap cursor-pointer ${
                              isGroupStart && !showColoredHeatmap ? 'border-l' : ''
                            }`}
                            style={{
                              borderColor: showColoredHeatmap ? 'rgba(255,255,255,0.45)' : 'var(--f-rule)',
                              backgroundColor: heatStyle ? heatStyle.backgroundColor : undefined,
                              color: heatStyle
                                ? heatStyle.color
                                : !isValid
                                  ? 'var(--f-secondary)'
                                  : isBest
                                    ? 'var(--f-deep)'
                                    : 'var(--f-ink)',
                              fontWeight: isBest ? 700 : showColoredHeatmap ? 600 : 400,
                            }}
                          >
                            {!isValid ? (
                              <span>—</span>
                            ) : (
                              <span className="inline-flex items-start justify-center">
                                <span>{rawVal.toFixed(1)}</span>
                                {isBest && (
                                  <span
                                    className="f-best-dot"
                                    style={
                                      showColoredHeatmap
                                        ? {
                                            backgroundColor: '#fff5a8',
                                            boxShadow: '0 0 0 1px rgba(16, 59, 52, 0.55)',
                                          }
                                        : undefined
                                    }
                                    aria-label="该版面最低错误率"
                                  />
                                )}
                              </span>
                            )}
                          </td>
                        );
                      })}

                      {/* Per-page Latency (seconds) */}
                      <td className="px-2 text-center align-middle text-[15px]">
                        {m.latency_sec_per_page === null || m.latency_sec_per_page === undefined ? (
                          <span title="未提供" style={{ color: 'var(--f-secondary)' }}>
                            —
                          </span>
                        ) : (
                          <span>{m.latency_sec_per_page.toFixed(1)}</span>
                        )}
                      </td>
                    </tr>

                    {expanded && (
                      <tr style={{ backgroundColor: 'var(--f-subtle-bg)', height: 'auto' }}>
                        <td colSpan={4 + allCats.length} className="px-4 py-3 text-xs">
                          <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 tabular-nums">
                            <strong style={{ color: 'var(--f-deep)' }}>{m.name}</strong>
                            <span>机构：{m.organization}</span>
                            <span>常规古籍得分：{m.regular_score.toFixed(1)}</span>
                            <span>各类版面综合分：{m.overall_score.toFixed(1)}</span>
                            <span>药名/炮制/剂量准确率：{m.herb_dosage_accuracy.toFixed(1)}%</span>
                            <span>坐标粒度：{m.coord_granularity}</span>
                            <span>服务化接口：{m.api_available ? '支持' : '无'}</span>
                            {m.license && <span>许可：{m.license}</span>}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Empty Result State */}
        {sortedModels.length === 0 && (
          <div
            className="flex flex-col items-center justify-center border-x border-b py-14 text-center"
            style={{ borderColor: 'var(--f-rule)', color: 'var(--f-secondary)' }}
          >
            <p className="text-sm font-medium" style={{ color: 'var(--f-ink)' }}>
              当前筛选条件下暂无匹配的 OCR 模型
            </p>
            <button type="button" onClick={handleReset} className="f-btn-outline mt-3" data-export-ignore="true">
              <RotateCcw className="h-3.5 w-3.5" />
              <span>重置筛选条件</span>
            </button>
          </div>
        )}

        {/* Immediate 1px Deep-Green Bottom Rule & Legend Bar */}
        <div
          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t pt-3.5 text-[13px]"
          style={{ borderColor: 'var(--f-deep)', color: 'var(--f-secondary)' }}
        >
          <div className="flex flex-wrap items-center gap-y-1">
            <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--f-ink)' }}>
              <span
                aria-hidden="true"
                className="inline-block h-[5.5px] w-[5.5px] rounded-full"
                style={{ backgroundColor: 'var(--f-red)' }}
              />
              <span>该版面最低错误率</span>
            </span>
            <span
              aria-hidden="true"
              className="mx-3.5 inline-block h-3.5 w-px"
              style={{ backgroundColor: 'var(--f-border)' }}
            />
            <span>
              {metricMode === 'cer' ? '字符错误率（CER）' : '关键实体错误率'}越低越好，综合分越高越好。
              {sourceSummary.allDemo ? '表中数据为模拟值，仅供演示。' : `${sourceSummary.exportStatusLabel}。`}
            </span>
          </div>

          <a
            href="#page-methodology"
            data-export-ignore="true"
            className="inline-flex items-center gap-1 font-semibold no-underline hover:underline"
            style={{ color: 'var(--f-deep)' }}
          >
            <span>查看评测口径</span>
            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.85} />
          </a>
        </div>
      </div>

      {/* Interactive Category Description Inspector */}
      {activeCategory && (
        <div
          className="mt-4 flex items-start justify-between gap-3 border px-4 py-3 text-xs"
          style={{
            backgroundColor: 'var(--f-subtle-bg)',
            borderColor: 'var(--f-border)',
            color: 'var(--f-ink)',
          }}
        >
          <div className="flex items-start gap-2.5">
            <Info className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} style={{ color: 'var(--f-green)' }} />
            <div>
              <strong>
                版面定义：{activeCategory.name}（
                {activeCategory.group === 'regular' ? '常规古籍版面' : '非常规与临床手写版面'} · 规划收录{' '}
                {activeCategory.sample_pages} 页）
              </strong>
              <p className="mt-0.5" style={{ color: 'var(--f-secondary)' }}>
                {activeCategory.description}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveCategory(null)}
            aria-label="关闭版面说明"
            className="p-0.5 cursor-pointer"
            style={{ color: 'var(--f-secondary)' }}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Below-the-Fold Sections: Companion Efficiency Scatter Plot & Methodology */}
      <div className="mt-12 space-y-6">
        <OcrParetoChart
          data={data}
          models={sortedModels}
          metricMode={metricMode}
          filterSummary={hasActiveFilters ? filterSummary : undefined}
          theme={theme}
        />

        <section
          id="page-methodology"
          className="border p-5 sm:p-6 text-xs"
          style={{
            backgroundColor: 'var(--f-surface)',
            borderColor: 'var(--f-border)',
          }}
        >
          <h2 className="font-display text-base font-bold" style={{ color: 'var(--f-deep)' }}>
            古籍与处方 OCR 评测口径与汇总公式
          </h2>
          <div className="mt-3 space-y-2 leading-relaxed" style={{ color: 'var(--f-secondary)' }}>
            <p>{data.meta.sample_summary}</p>
            <p>
              <strong style={{ color: 'var(--f-ink)' }}>汇总公式：</strong>
              {FORMULA_LABELS[formulaKey]}
              {sourceSummary.hasDemo
                ? '（当前预览版中常规版面得分为模拟预设值，与分型宏平均/按页加权折算存在预设偏差，已在校验报告中记录且未擅自篡改）。'
                : '。'}
            </p>
            <p>{data.meta.hardware_footnote}</p>
          </div>
        </section>
      </div>
    </div>
  );
}
