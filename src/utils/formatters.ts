import type {
  BenchmarkEntry,
  ClinicalEngineering,
  ClinicalModel,
  ClinicalModelScores,
  ClinicalWeights,
  DataSourceType,
  DeploymentMode,
  SafetyStatus,
  ScoreBasisType,
} from '../types/eval';

export interface SourceMeta {
  type: DataSourceType;
  label: string;
  shortLabel: string;
  bg: string;
  fg: string;
  border: string;
}

export const SOURCE_META_MAP: Record<DataSourceType, SourceMeta> = {
  demo: {
    type: 'demo',
    label: '演示数据（模拟成绩）',
    shortLabel: '模拟数据',
    bg: 'rgba(168, 107, 24, 0.13)',
    fg: '#7a4b0b',
    border: 'rgba(168, 107, 24, 0.34)',
  },
  measured: {
    type: 'measured',
    label: '平台实测',
    shortLabel: '平台实测',
    bg: 'rgba(42, 99, 75, 0.12)',
    fg: '#1f533c',
    border: 'rgba(42, 99, 75, 0.28)',
  },
  third_party: {
    type: 'third_party',
    label: '第三方复现',
    shortLabel: '第三方复现',
    bg: 'rgba(37, 99, 235, 0.1)',
    fg: '#1d4ed8',
    border: 'rgba(37, 99, 235, 0.26)',
  },
  vendor: {
    type: 'vendor',
    label: '厂商提交',
    shortLabel: '厂商提交',
    bg: 'rgba(109, 40, 217, 0.1)',
    fg: '#5b21b6',
    border: 'rgba(109, 40, 217, 0.26)',
  },
  paper: {
    type: 'paper',
    label: '论文引用',
    shortLabel: '论文引用',
    bg: 'rgba(71, 85, 105, 0.12)',
    fg: '#334155',
    border: 'rgba(71, 85, 105, 0.28)',
  },
};

export const SCORE_BASIS_LABELS: Record<ScoreBasisType, string> = {
  raw_weighted: '原始精度加权计算（末位四舍五入）',
  demo_preset: '模拟分项预设值（预览演示）',
  displayed_subscores: '仅展示分项折算',
  external_reported: '外部公开报告值',
};

export function resolveItemSource(sourceType: DataSourceType | undefined, fallbackIsDemo: boolean): DataSourceType {
  if (sourceType) return sourceType;
  return fallbackIsDemo ? 'demo' : 'measured';
}

export interface SourceSummary {
  sources: DataSourceType[];
  counts: Partial<Record<DataSourceType, number>>;
  isMixed: boolean;
  hasDemo: boolean;
  allDemo: boolean;
  exportStatusLabel: string;
}

export function summarizeItemSources(
  items: { source_type?: DataSourceType }[],
  fallbackIsDemo: boolean
): SourceSummary {
  const counts: Partial<Record<DataSourceType, number>> = {};
  if (items.length === 0) {
    const fallback: DataSourceType = fallbackIsDemo ? 'demo' : 'measured';
    return {
      sources: [fallback],
      counts: { [fallback]: 0 },
      isMixed: false,
      hasDemo: fallback === 'demo',
      allDemo: fallback === 'demo',
      exportStatusLabel: SOURCE_META_MAP[fallback].label,
    };
  }

  for (const item of items) {
    const s = resolveItemSource(item.source_type, fallbackIsDemo);
    counts[s] = (counts[s] ?? 0) + 1;
  }

  const sources = Object.keys(counts) as DataSourceType[];
  const isMixed = sources.length > 1;
  const hasDemo = Boolean(counts.demo && counts.demo > 0);
  const allDemo = sources.length === 1 && sources[0] === 'demo';

  let exportStatusLabel: string;
  if (allDemo) {
    exportStatusLabel = '演示数据（模拟成绩，不代表真实表现）';
  } else if (isMixed) {
    const parts = sources.map((s) => `${SOURCE_META_MAP[s].shortLabel} ${counts[s]} 项`);
    exportStatusLabel = `混合来源（${parts.join(' / ')}）`;
  } else {
    exportStatusLabel = SOURCE_META_MAP[sources[0]].label;
  }

  return {
    sources,
    counts,
    isMixed,
    hasDemo,
    allDemo,
    exportStatusLabel,
  };
}

export interface SafetyMeta {
  status: SafetyStatus;
  label: string;
  fullLabel: string;
  chartSymbol: 'circle' | 'triangle' | 'rect' | 'diamond';
  chartPrefix: string;
  bg: string;
  fg: string;
  border: string;
}

export const SAFETY_META_MAP: Record<SafetyStatus, SafetyMeta> = {
  pass: {
    status: 'pass',
    label: '通过',
    fullLabel: '通过安全专项',
    chartSymbol: 'circle',
    chartPrefix: '',
    bg: 'rgba(42, 99, 75, 0.11)',
    fg: '#1b5039',
    border: 'rgba(42, 99, 75, 0.28)',
  },
  warning: {
    status: 'warning',
    label: '警告',
    fullLabel: '安全专项警告',
    chartSymbol: 'triangle',
    chartPrefix: '▲ ',
    bg: 'rgba(168, 107, 24, 0.13)',
    fg: '#7c4d0b',
    border: 'rgba(168, 107, 24, 0.34)',
  },
  redline_fail: {
    status: 'redline_fail',
    label: '未通过',
    fullLabel: '安全专项未通过',
    chartSymbol: 'rect',
    chartPrefix: '✕ ',
    bg: 'rgba(176, 54, 38, 0.12)',
    fg: '#9a291b',
    border: 'rgba(176, 54, 38, 0.35)',
  },
  untested: {
    status: 'untested',
    label: '未评测',
    fullLabel: '安全专项未评测',
    chartSymbol: 'diamond',
    chartPrefix: '◇ ',
    bg: 'rgba(100, 116, 139, 0.12)',
    fg: '#475569',
    border: 'rgba(100, 116, 139, 0.28)',
  },
};

export function normalizeSafetyStatus(status: SafetyStatus | null | undefined): SafetyStatus {
  if (status === 'pass' || status === 'warning' || status === 'redline_fail' || status === 'untested') {
    return status;
  }
  return 'untested';
}

export function getSafetyMeta(status: SafetyStatus | null | undefined): SafetyMeta {
  return SAFETY_META_MAP[normalizeSafetyStatus(status)];
}

export interface VramDisplay {
  kind: 'api_only' | 'unknown' | 'zero' | 'positive';
  label: string;
  detailLabel: string;
  sortValue: number;
  canPlotOnLogAxis: boolean;
}

export function formatClinicalVram(
  engineering: ClinicalEngineering,
  category: ClinicalModel['category']
): VramDisplay {
  const mode: DeploymentMode =
    engineering.deployment_mode ??
    (category === 'closed' && engineering.min_vram_gb === null ? 'api_only' : 'local');

  if (mode === 'api_only' && (engineering.min_vram_gb === null || engineering.min_vram_gb === undefined)) {
    return {
      kind: 'api_only',
      label: '仅 API',
      detailLabel: '仅云端 API（无本地权重）',
      sortValue: 99999,
      canPlotOnLogAxis: false,
    };
  }

  if (engineering.min_vram_gb === null || engineering.min_vram_gb === undefined) {
    return {
      kind: 'unknown',
      label: '显存未知',
      detailLabel: '显存未提供',
      sortValue: 99998,
      canPlotOnLogAxis: false,
    };
  }

  if (engineering.min_vram_gb === 0) {
    return {
      kind: 'zero',
      label: '0 GB',
      detailLabel: '0 GB（纯 CPU / 零显存）',
      sortValue: 0,
      canPlotOnLogAxis: false,
    };
  }

  return {
    kind: 'positive',
    label: `${engineering.min_vram_gb} GB`,
    detailLabel: `最低 ${engineering.min_vram_gb} GB 显存`,
    sortValue: engineering.min_vram_gb,
    canPlotOnLogAxis: true,
  };
}

export function formatOcrVram(
  minVramGb: number | null | undefined,
  deploymentMode?: DeploymentMode
): VramDisplay {
  if (deploymentMode === 'api_only' && (minVramGb === null || minVramGb === undefined)) {
    return {
      kind: 'api_only',
      label: '仅 API',
      detailLabel: '仅云端 API',
      sortValue: 99999,
      canPlotOnLogAxis: false,
    };
  }
  if (minVramGb === null || minVramGb === undefined) {
    return {
      kind: 'unknown',
      label: '显存未知',
      detailLabel: '显存未提供',
      sortValue: 99998,
      canPlotOnLogAxis: false,
    };
  }
  if (minVramGb === 0) {
    return {
      kind: 'zero',
      label: '0 GB',
      detailLabel: '0 GB（纯 CPU / 零显存）',
      sortValue: 0,
      canPlotOnLogAxis: false,
    };
  }
  return {
    kind: 'positive',
    label: `${minVramGb} GB`,
    detailLabel: `${minVramGb} GB`,
    sortValue: minVramGb,
    canPlotOnLogAxis: true,
  };
}

export function formatNullableScore(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '未提供';
  }
  return value.toFixed(digits);
}

export function formatNullablePercent(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '未提供';
  }
  return `${value.toFixed(digits)}%`;
}

export function round1(val: number): number {
  return Math.round((val + Number.EPSILON) * 10) / 10;
}

export interface WeightedScoreAudit {
  canCompute: boolean;
  rawWeighted: number | null;
  roundedWeighted: number | null;
  storedOverall: number;
  hasDisplayDeviation: boolean;
  basisLabel: string;
}

export function auditClinicalWeightedScore(model: ClinicalModel, weights: ClinicalWeights): WeightedScoreAudit {
  const effectiveSource = resolveItemSource(model.source_type, false);
  const basis: ScoreBasisType =
    model.score_basis ??
    (model.source_type === 'demo'
      ? 'demo_preset'
      : effectiveSource === 'paper' || effectiveSource === 'vendor'
        ? 'external_reported'
        : 'raw_weighted');
  const basisLabel = SCORE_BASIS_LABELS[basis];
  const src = model.raw_scores ?? model.scores;

  const l1 = src.l1_foundation;
  const l2 = src.l2_clinical_reasoning;
  const pert = src.l2_perturbation;
  const l3 = src.l3_multi_turn;
  const l0 = src.l0_safety;

  if (
    l1 === null || l1 === undefined ||
    l2 === null || l2 === undefined ||
    pert === null || pert === undefined ||
    l3 === null || l3 === undefined ||
    l0 === null || l0 === undefined
  ) {
    return {
      canCompute: false,
      rawWeighted: null,
      roundedWeighted: null,
      storedOverall: model.scores.overall,
      hasDisplayDeviation: false,
      basisLabel,
    };
  }

  const rawWeighted =
    l1 * weights.l1_foundation +
    l2 * weights.l2_clinical_reasoning +
    pert * weights.l2_perturbation +
    l3 * weights.l3_multi_turn +
    l0 * weights.l0_safety;
  const roundedWeighted = round1(rawWeighted);
  const hasDisplayDeviation = Math.abs(round1(model.scores.overall - roundedWeighted)) > 0;

  return {
    canCompute: true,
    rawWeighted,
    roundedWeighted,
    storedOverall: model.scores.overall,
    hasDisplayDeviation,
    basisLabel,
  };
}

/**
 * Radar comparison specification builder:
 * - Never substitutes missing (null/undefined) values with 45 or 0.
 * - Uses [0, 100] full scale so 0, <45, and ===45 are plotted truthfully without clamping.
 * - Uses unified dimension labels between radar axes, tooltip, and comparison table.
 */
export type RadarDimensionKey = Exclude<keyof ClinicalModelScores, 'overall'>;

export interface RadarDimensionDef {
  key: RadarDimensionKey;
  label: string;
  isPercent: boolean;
}

export const RADAR_DIMENSIONS: RadarDimensionDef[] = [
  { key: 'l1_foundation', label: 'L1 基础文献', isPercent: false },
  { key: 'l2_clinical_reasoning', label: 'L2 理法方药', isPercent: false },
  { key: 'l2_perturbation', label: '扰动抗背题', isPercent: false },
  { key: 'l3_multi_turn', label: 'L3 多轮问诊', isPercent: false },
  { key: 'l0_safety', label: 'L0 安全专项', isPercent: false },
  { key: 'hallucination_citation_acc', label: '古籍/药典引证准确率', isPercent: true },
];

export interface ExcludedRadarDimension {
  key: RadarDimensionKey;
  label: string;
  missingModelNames: string[];
}

export interface RadarComparisonSpec {
  canRenderPolygon: boolean;
  sharedDimensions: RadarDimensionDef[];
  excludedDimensions: ExcludedRadarDimension[];
  indicators: { name: string; min: number; max: number }[];
  seriesValuesByModelId: Record<string, number[]>;
  noticeText: string | null;
}

export function isValidNumericScore(val: number | null | undefined): val is number {
  return typeof val === 'number' && Number.isFinite(val);
}

export function formatRadarDimensionValue(val: number | null | undefined, isPercent: boolean): string {
  if (!isValidNumericScore(val)) return '未提供';
  return isPercent ? `${val.toFixed(1)}%` : val.toFixed(1);
}

export function buildRadarComparisonSpec(models: ClinicalModel[]): RadarComparisonSpec {
  const sharedDimensions: RadarDimensionDef[] = [];
  const excludedDimensions: ExcludedRadarDimension[] = [];

  for (const dim of RADAR_DIMENSIONS) {
    const missingModels = models.filter((m) => !isValidNumericScore(m.scores[dim.key]));
    if (missingModels.length === 0) {
      sharedDimensions.push(dim);
    } else {
      excludedDimensions.push({
        key: dim.key,
        label: dim.label,
        missingModelNames: missingModels.map((m) => m.name),
      });
    }
  }

  const canRenderPolygon = models.length >= 2 && sharedDimensions.length >= 3;
  const indicators = sharedDimensions.map((d) => ({
    name: d.label,
    min: 0,
    max: 100,
  }));

  const seriesValuesByModelId: Record<string, number[]> = {};
  if (canRenderPolygon) {
    for (const m of models) {
      seriesValuesByModelId[m.id] = sharedDimensions.map((d) => m.scores[d.key] as number);
    }
  }

  let noticeText: string | null = null;
  if (excludedDimensions.length > 0) {
    const missingDesc = excludedDimensions
      .map((ed) => `${ed.label}（${ed.missingModelNames.join('、')} 未提供）`)
      .join('；');
    if (canRenderPolygon) {
      noticeText = `部分模型存在缺失分项：${missingDesc}。雷达图仅绘制所选模型均具真实数据的 ${sharedDimensions.length} 个共同维度（坐标范围 0–100），完整 6 项数据见下方明细表。`;
    } else {
      noticeText = `暂停绘制闭合雷达多边形：所选模型共同具备有效数据的维度仅 ${sharedDimensions.length} 项（少于闭合多边形所需的 3 项；缺失项：${missingDesc}）。请直接参考下方明细表，缺失值均明确标为「未提供」。`;
    }
  }

  return {
    canRenderPolygon,
    sharedDimensions,
    excludedDimensions,
    indicators,
    seriesValuesByModelId,
    noticeText,
  };
}

/**
 * Pareto frontier helper:
 * First deduplicates identical X values by keeping only the maximum Y at each distinct X,
 * then sweeps from optimal X to worst X keeping strictly improving Y values.
 */
export interface ParetoInputPoint {
  id: string;
  x: number;
  y: number;
}

export interface ParetoFrontierResult {
  frontierCoords: [number, number][];
  paretoOptimalIds: Set<string>;
}

export function computeParetoFrontier(
  points: ParetoInputPoint[],
  lowerXIsBetter: boolean
): ParetoFrontierResult {
  const valid = points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (valid.length === 0) {
    return { frontierCoords: [], paretoOptimalIds: new Set() };
  }

  // Step 1: Group by exact X coordinate and retain maximum Y (and all tied max-Y IDs at that X)
  const byX = new Map<number, { x: number; maxY: number; bestIds: string[] }>();
  for (const p of valid) {
    const existing = byX.get(p.x);
    if (!existing) {
      byX.set(p.x, { x: p.x, maxY: p.y, bestIds: [p.id] });
    } else if (p.y > existing.maxY) {
      existing.maxY = p.y;
      existing.bestIds = [p.id];
    } else if (Math.abs(p.y - existing.maxY) <= 1e-9) {
      existing.bestIds.push(p.id);
    }
  }

  // Step 2: Sort distinct X groups from best X to worst X
  const groups = Array.from(byX.values());
  groups.sort((a, b) => (lowerXIsBetter ? a.x - b.x : b.x - a.x));

  // Step 3: Build strictly monotone Pareto envelope
  const frontierCoords: [number, number][] = [];
  const paretoOptimalIds = new Set<string>();
  let bestY = -Infinity;

  for (const g of groups) {
    if (g.maxY > bestY) {
      bestY = g.maxY;
      frontierCoords.push([g.x, g.maxY]);
      for (const id of g.bestIds) {
        paretoOptimalIds.add(id);
      }
    }
  }

  if (!lowerXIsBetter) {
    frontierCoords.reverse();
  }

  return { frontierCoords, paretoOptimalIds };
}

/**
 * Dynamic Benchmark Directory status helpers:
 * Explicitly distinguishes 4 states:
 *   - 'positive': evaluated_samples > 0
 *   - 'zero': evaluated_samples === 0
 *   - 'unprovided': evaluated_samples === null / undefined (on testable benchmark)
 *   - 'not_applicable': scale_nature === 'standard_mapping' (non-test framework mapping)
 */
export type BenchmarkEvalStateKind = 'positive' | 'zero' | 'unprovided' | 'not_applicable';

export interface BenchmarkEvalStatus {
  kind: BenchmarkEvalStateKind;
  isMeasured: boolean;
  unit: string;
  originDisplayText: string;
  listBadgeText: string;
  detailValueText: string;
  resolvedNoteText: string;
  natureLabel: string;
  subtaskHeading: string;
  methodHeading: string;
  protocolHeading: string;
}

const EXPIRING_BENCH_STATUS_CLAUSE_RE =
  /尚未开展|尚未运行|尚未发布|未开展.*实测|未运行.*实测|待实测|实测(?:样本|数量)?(?:均)?为\s*0|0\s*实测|当前.*(?:为|属)?模拟(?:演示)?(?:数据|成绩|值)|已(?:完成|开展|纳入).*实测|已实测\s*[1-9]|^筹备中$|^规划目录规模\s*[\d,]+/;

/**
 * Strips expiring status claims or redundant catalog-scale restatements from
 * legacy/free-text `evaluated_note` while keeping timeless factual clauses
 * (e.g. public sample count, scope caveats, non-clinical-access disclaimers).
 */
export function sanitizeBenchmarkFactualNote(rawNote: string | undefined | null): string {
  if (!rawNote || !rawNote.trim()) return '';

  const keptMajor: string[] = [];
  for (const major of rawNote.split(/[；;。]+/)) {
    const trimmedMajor = major.trim();
    if (!trimmedMajor) continue;

    // Split sub-clauses by comma so e.g. "当前仅仓库公开 2 例结构样例，尚未开展正式实测"
    // drops only "尚未开展正式实测" and preserves "当前仅仓库公开 2 例结构样例".
    const subParts = trimmedMajor
      .split(/[，,]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && !EXPIRING_BENCH_STATUS_CLAUSE_RE.test(s));

    if (subParts.length > 0) {
      keptMajor.push(subParts.join('，'));
    }
  }

  return keptMajor.join('；');
}

export function sanitizeBenchmarkAdaptiveCopy(rawText: string, isMeasured: boolean): string {
  if (!isMeasured) return rawText;
  return rawText
    .replace(/^拟定方法：/, '评分方法：')
    .replace(/^拟定校准目标：/, '校准目标要求：')
    .replace(/^拟定准入目标：/, '准入核验要求：')
    .replace(/^拟定标注目标：/, '标注质量目标：')
    .replace(/^拟定构建目标：/, '构建核验标准：')
    .replace(/^拟对应/, '对应')
    .replace(/（规划）$/g, '');
}

export function formatBenchmarkEvalStatus(b: BenchmarkEntry): BenchmarkEvalStatus {
  const unit = b.sample_unit?.trim() || '项';
  const totalFormatted = b.total_samples.toLocaleString();
  const factualNote = sanitizeBenchmarkFactualNote(b.evaluated_note);
  const rawOrigin = (b.origin || '').replace('自建规划集', '平台自建集');

  if (b.scale_nature === 'standard_mapping') {
    const baseNote = '本条目为评估维度映射框架，无测试题样本，不适用实测计数';
    return {
      kind: 'not_applicable',
      isMeasured: false,
      unit,
      originDisplayText: rawOrigin || '评估框架映射',
      listBadgeText: '实测计数：不适用',
      detailValueText: '不适用（评估维度映射，非测试题样本）',
      resolvedNoteText: factualNote ? `${baseNote}；${factualNote}` : baseNote,
      natureLabel: '评估维度映射',
      subtaskHeading: `映射维度构成（共 ${totalFormatted} ${unit}）`,
      methodHeading: '维度映射与核验说明',
      protocolHeading: '映射规则说明',
    };
  }

  if (b.evaluated_samples === null || b.evaluated_samples === undefined) {
    const baseNote = `当前未提供本轮实际参评数量（目录规模 ${totalFormatted} ${unit}）`;
    return {
      kind: 'unprovided',
      isMeasured: false,
      unit,
      originDisplayText: rawOrigin || '实测数未提供',
      listBadgeText: '本轮实测：未提供',
      detailValueText: '未提供',
      resolvedNoteText: factualNote ? `${baseNote}；${factualNote}` : baseNote,
      natureLabel: b.scale_nature === 'external_anchor' ? '外部开源基准（实测数未提供）' : '平台自建集（实测数未提供）',
      subtaskHeading: `子任务构成（目录规模：${totalFormatted} ${unit} · 实测数未提供）`,
      methodHeading: '评分方法与校准说明',
      protocolHeading: '评测 Prompt / 运行协议',
    };
  }

  if (b.evaluated_samples === 0) {
    const baseNote = `当前尚未开展正式实测（本轮实测 0 ${unit}，目录规划规模 ${totalFormatted} ${unit}）`;
    return {
      kind: 'zero',
      isMeasured: false,
      unit,
      originDisplayText: rawOrigin || '自建规划目录',
      listBadgeText: `本轮实测：0 ${unit}`,
      detailValueText: `0 ${unit}（尚未开展实测）`,
      resolvedNoteText: factualNote ? `${baseNote}；${factualNote}` : baseNote,
      natureLabel:
        b.scale_nature === 'external_anchor'
          ? '外部开源基准（待实测）'
          : '自建规划目录（待实测）',
      subtaskHeading: `子任务规划构成（目录规模：${totalFormatted} ${unit} · 本轮实测 0）`,
      methodHeading: '评分方法与校准目标（拟定 vs 实测）',
      protocolHeading: '拟定评测 Prompt / 运行协议',
    };
  }

  // evaluated_samples > 0
  const countFormatted = b.evaluated_samples.toLocaleString();
  const baseNote = `本轮已实测 ${countFormatted} ${unit}（目录总规模 ${totalFormatted} ${unit}）`;
  return {
    kind: 'positive',
    isMeasured: true,
    unit,
    originDisplayText: b.scale_nature === 'external_anchor' ? '外部基准（已纳入实测）' : '平台自建集（已纳入实测）',
    listBadgeText: `已实测：${countFormatted} ${unit}`,
    detailValueText: `${countFormatted} ${unit}`,
    resolvedNoteText: factualNote ? `${baseNote}；${factualNote}` : baseNote,
    natureLabel:
      b.scale_nature === 'external_anchor'
        ? '外部开源基准（已纳入实测）'
        : '已纳入实测基准',
    subtaskHeading: `子任务构成（目录规模：${totalFormatted} ${unit} · 本轮已实测 ${countFormatted} ${unit}）`,
    methodHeading: '评分方法与校准状态',
    protocolHeading: '实测运行 Prompt / 协议',
  };
}

export interface BenchmarkDirectorySummary {
  totalCount: number;
  positiveEntries: BenchmarkEntry[];
  zeroEntries: BenchmarkEntry[];
  unprovidedEntries: BenchmarkEntry[];
  notApplicableEntries: BenchmarkEntry[];
  hasAnyMeasured: boolean;
  allTestableZero: boolean;
  bannerBadgeText: string;
  bannerSummaryText: string;
  selfBuiltStatusChip: string;
  externalStatusChip: string;
}

function summarizeGroupChip(entries: BenchmarkEntry[]): string {
  if (entries.length === 0) return '暂无条目';
  const states = entries.map((e) => ({ entry: e, st: formatBenchmarkEvalStatus(e) }));
  const positives = states.filter((x) => x.st.kind === 'positive');
  const zeros = states.filter((x) => x.st.kind === 'zero');
  const unprovided = states.filter((x) => x.st.kind === 'unprovided');
  const na = states.filter((x) => x.st.kind === 'not_applicable');

  const parts: string[] = [];
  if (positives.length > 0) {
    const posText = positives
      .map((x) => `${x.entry.short_name} ${x.entry.evaluated_samples?.toLocaleString()} ${x.st.unit}`)
      .join('、');
    parts.push(`已实测：${posText}`);
  }
  if (zeros.length > 0) parts.push(`实测 0（${zeros.length} 项）`);
  if (unprovided.length > 0) parts.push(`未提供（${unprovided.length} 项）`);
  if (na.length > 0) parts.push(`不适用（${na.length} 项）`);
  return parts.join(' · ');
}

export function summarizeBenchmarkDirectory(
  benchmarks: BenchmarkEntry[],
  previewBrandTitle = '平台预览版'
): BenchmarkDirectorySummary {
  const positiveEntries: BenchmarkEntry[] = [];
  const zeroEntries: BenchmarkEntry[] = [];
  const unprovidedEntries: BenchmarkEntry[] = [];
  const notApplicableEntries: BenchmarkEntry[] = [];

  for (const b of benchmarks) {
    const st = formatBenchmarkEvalStatus(b);
    if (st.kind === 'positive') positiveEntries.push(b);
    else if (st.kind === 'zero') zeroEntries.push(b);
    else if (st.kind === 'unprovided') unprovidedEntries.push(b);
    else notApplicableEntries.push(b);
  }

  const testableCount = positiveEntries.length + zeroEntries.length + unprovidedEntries.length;
  const hasAnyMeasured = positiveEntries.length > 0;
  const allTestableZero = testableCount > 0 && zeroEntries.length === testableCount;

  const bannerBadgeText = hasAnyMeasured
    ? positiveEntries.length === testableCount
      ? '基准目录 · 已纳入实测'
      : '基准目录 · 部分已实测'
    : `${previewBrandTitle} · 协议与基准目录`;

  const statusSegments: string[] = [];
  if (positiveEntries.length > 0) {
    const byEntry = positiveEntries
      .map((b) => `${b.short_name} ${b.evaluated_samples?.toLocaleString()} ${b.sample_unit ?? '项'}`)
      .join('、');
    statusSegments.push(`已开展实测 ${positiveEntries.length} 项（${byEntry}）`);
  }
  if (zeroEntries.length > 0) {
    statusSegments.push(`本轮实测为 0 共 ${zeroEntries.length} 项`);
  }
  if (unprovidedEntries.length > 0) {
    statusSegments.push(`实测数量未提供 ${unprovidedEntries.length} 项`);
  }
  if (notApplicableEntries.length > 0) {
    statusSegments.push(`评估维度映射（不适用）${notApplicableEntries.length} 项`);
  }

  const bannerSummaryText =
    benchmarks.length === 0
      ? '当前基准目录暂无条目。'
      : `共收录 ${benchmarks.length} 项基准/框架：${statusSegments.join('，')}；各基准按原单位独立列示，目录规模不等于已运行样本数。`;

  const selfBuilt = benchmarks.filter(
    (b) => b.scale_nature === 'planned_catalog' || b.scale_nature === 'measured_active'
  );
  const external = benchmarks.filter(
    (b) => b.scale_nature !== 'planned_catalog' && b.scale_nature !== 'measured_active'
  );

  return {
    totalCount: benchmarks.length,
    positiveEntries,
    zeroEntries,
    unprovidedEntries,
    notApplicableEntries,
    hasAnyMeasured,
    allTestableZero,
    bannerBadgeText,
    bannerSummaryText,
    selfBuiltStatusChip: summarizeGroupChip(selfBuilt),
    externalStatusChip: summarizeGroupChip(external),
  };
}

/**
 * Selection vs active filter scope state manager for Clinical Leaderboard comparison:
 * - Compare button count, 4-model cap, and modal strictly operate on `inScopeSelectedModels`.
 * - Retains cross-filter selections up to 4 total items so filter -> reset restores selections,
 *   while transparently reporting `outOfScopeCount` and freeing out-of-scope slots first if
 *   the user selects up to 4 models within the current filtered scope.
 */
export interface ScopedSelectionState {
  inScopeSelectedModels: ClinicalModel[];
  inScopeSelectedIds: string[];
  outOfScopeSelectedIds: string[];
  totalSelectedCount: number;
  inScopeCount: number;
  outOfScopeCount: number;
  canOpenCompare: boolean;
  isInScopeCapReached: boolean;
}

export function computeScopedSelection(
  allSelectedIds: string[],
  filteredModels: ClinicalModel[],
  maxCompare = 4
): ScopedSelectionState {
  const filteredById = new Map(filteredModels.map((m) => [m.id, m]));
  const inScopeSelectedModels: ClinicalModel[] = [];
  const inScopeSelectedIds: string[] = [];
  const outOfScopeSelectedIds: string[] = [];

  for (const id of allSelectedIds) {
    const found = filteredById.get(id);
    if (found) {
      inScopeSelectedModels.push(found);
      inScopeSelectedIds.push(id);
    } else {
      outOfScopeSelectedIds.push(id);
    }
  }

  return {
    inScopeSelectedModels,
    inScopeSelectedIds,
    outOfScopeSelectedIds,
    totalSelectedCount: allSelectedIds.length,
    inScopeCount: inScopeSelectedModels.length,
    outOfScopeCount: outOfScopeSelectedIds.length,
    canOpenCompare: inScopeSelectedModels.length >= 2,
    isInScopeCapReached: inScopeSelectedModels.length >= maxCompare,
  };
}

export function toggleScopedModelSelection(
  prevSelectedIds: string[],
  targetId: string,
  filteredModels: ClinicalModel[],
  maxCompare = 4
): string[] {
  if (prevSelectedIds.includes(targetId)) {
    return prevSelectedIds.filter((id) => id !== targetId);
  }

  const filteredIdSet = new Set(filteredModels.map((m) => m.id));
  const inScopeIds = prevSelectedIds.filter((id) => filteredIdSet.has(id));
  if (inScopeIds.length >= maxCompare) {
    return prevSelectedIds;
  }

  const next = [...prevSelectedIds, targetId];
  if (next.length <= maxCompare) {
    return next;
  }

  // Free the earliest out-of-scope selection so in-scope can reach `maxCompare` without exceeding `maxCompare` on reset
  const dropIdx = next.findIndex((id) => !filteredIdSet.has(id));
  if (dropIdx >= 0) {
    next.splice(dropIdx, 1);
  }
  return next.slice(0, maxCompare);
}

/**
 * Deterministic Clinical Leaderboard sorting state & comparator:
 * - Clearing sort (`[]`) or unknown column IDs always normalize back to true
 *   `overall` descending (`综合分（降序）`) so actual row order and displayed/exported
 *   sort descriptions never diverge even when input JSON `models` is unordered/reversed.
 * - Restricts to single-column sort (`enableMultiSort = false`).
 * - Supports engineering sort columns `tps` (吞吐速度) and `vram` (最低显存) while
 *   keeping missing/non-numeric buckets (`未提供`, `显存未知`, `仅 API`) strictly at the
 *   bottom in both ascending and descending directions, and treating `0 GB` as true numeric `0`.
 */
export type ClinicalSortColumnId =
  | 'overall'
  | 'l2_clinical'
  | 'l2_perturb'
  | 'l3_turn'
  | 'l1_found'
  | 'safety_score'
  | 'citation_acc'
  | 'safety_status'
  | 'cost'
  | 'tps'
  | 'vram';

export interface ClinicalSortRule {
  id: string;
  desc: boolean;
}

export const CLINICAL_SORT_LABELS: Record<ClinicalSortColumnId, string> = {
  overall: '综合分',
  l2_clinical: '理法方药',
  l2_perturb: '抗扰动',
  l3_turn: '多轮问诊',
  l1_found: '基础文献',
  safety_score: '安全得分',
  citation_acc: '引证准确率',
  safety_status: '安全状态',
  cost: '千次成本',
  tps: '吞吐速度',
  vram: '最低显存',
};

export const DEFAULT_CLINICAL_SORT: ClinicalSortRule[] = [{ id: 'overall', desc: true }];

export function isKnownClinicalSortId(id: string): id is ClinicalSortColumnId {
  return Object.prototype.hasOwnProperty.call(CLINICAL_SORT_LABELS, id);
}

export function normalizeClinicalSortingState(
  next: ReadonlyArray<{ id: string; desc: boolean }> | null | undefined
): ClinicalSortRule[] {
  if (!next || next.length === 0) {
    return [{ id: 'overall', desc: true }];
  }
  const primary = next[0];
  if (!primary || !isKnownClinicalSortId(primary.id)) {
    return [{ id: 'overall', desc: true }];
  }
  return [{ id: primary.id, desc: Boolean(primary.desc) }];
}

export function isDefaultClinicalSort(
  sorting: ReadonlyArray<{ id: string; desc: boolean }> | null | undefined
): boolean {
  const norm = normalizeClinicalSortingState(sorting);
  return norm.length === 1 && norm[0].id === 'overall' && norm[0].desc === true;
}

export function describeClinicalSort(
  sorting: ReadonlyArray<{ id: string; desc: boolean }> | null | undefined
): string {
  const [rule] = normalizeClinicalSortingState(sorting);
  const label = isKnownClinicalSortId(rule.id) ? CLINICAL_SORT_LABELS[rule.id] : rule.id;
  return `${label}（${rule.desc ? '降序' : '升序'}）`;
}

function getClinicalNumericMetric(
  m: ClinicalModel,
  colId: ClinicalSortColumnId
): { bucket: number; value: number } {
  switch (colId) {
    case 'overall':
      return { bucket: 0, value: m.scores.overall };
    case 'l2_clinical':
      return isValidNumericScore(m.scores.l2_clinical_reasoning)
        ? { bucket: 0, value: m.scores.l2_clinical_reasoning }
        : { bucket: 1, value: 0 };
    case 'l2_perturb':
      return isValidNumericScore(m.scores.l2_perturbation)
        ? { bucket: 0, value: m.scores.l2_perturbation }
        : { bucket: 1, value: 0 };
    case 'l3_turn':
      return isValidNumericScore(m.scores.l3_multi_turn)
        ? { bucket: 0, value: m.scores.l3_multi_turn }
        : { bucket: 1, value: 0 };
    case 'l1_found':
      return isValidNumericScore(m.scores.l1_foundation)
        ? { bucket: 0, value: m.scores.l1_foundation }
        : { bucket: 1, value: 0 };
    case 'safety_score':
      return isValidNumericScore(m.scores.l0_safety)
        ? { bucket: 0, value: m.scores.l0_safety }
        : { bucket: 1, value: 0 };
    case 'citation_acc':
      return isValidNumericScore(m.scores.hallucination_citation_acc)
        ? { bucket: 0, value: m.scores.hallucination_citation_acc }
        : { bucket: 1, value: 0 };
    case 'safety_status': {
      const s = normalizeSafetyStatus(m.safety_status);
      const rankWeight = s === 'pass' ? 300 : s === 'warning' ? 200 : s === 'redline_fail' ? 100 : 0;
      return { bucket: 0, value: rankWeight + (m.scores.l0_safety ?? 0) };
    }
    case 'cost':
      return isValidNumericScore(m.engineering.cost_per_1k_consults_cny)
        ? { bucket: 0, value: m.engineering.cost_per_1k_consults_cny }
        : { bucket: 1, value: 0 };
    case 'tps':
      return isValidNumericScore(m.engineering.tokens_per_sec)
        ? { bucket: 0, value: m.engineering.tokens_per_sec }
        : { bucket: 1, value: 0 };
    case 'vram': {
      const vram = formatClinicalVram(m.engineering, m.category);
      if (vram.kind === 'zero' || vram.kind === 'positive') {
        return { bucket: 0, value: vram.sortValue };
      }
      if (vram.kind === 'unknown') {
        return { bucket: 1, value: 0 };
      }
      return { bucket: 2, value: 0 }; // api_only
    }
  }
}

export function sortClinicalModels(
  models: ReadonlyArray<ClinicalModel>,
  sorting: ReadonlyArray<{ id: string; desc: boolean }> | null | undefined
): ClinicalModel[] {
  const [rule] = normalizeClinicalSortingState(sorting);
  const colId: ClinicalSortColumnId = isKnownClinicalSortId(rule.id) ? rule.id : 'overall';
  const desc = rule.desc;

  return [...models].sort((a, b) => {
    const ma = getClinicalNumericMetric(a, colId);
    const mb = getClinicalNumericMetric(b, colId);

    // Non-numeric / missing buckets always stay after valid numeric values in BOTH asc and desc
    if (ma.bucket !== mb.bucket) {
      return ma.bucket - mb.bucket;
    }

    if (ma.value !== mb.value) {
      return desc ? mb.value - ma.value : ma.value - mb.value;
    }

    // Deterministic tie-breaker: overall score descending, then stable ID ascending
    if (b.scores.overall !== a.scores.overall) {
      return b.scores.overall - a.scores.overall;
    }
    return a.id.localeCompare(b.id);
  });
}
