import { Fragment, useMemo, useRef, useState } from 'react';
import {
  type ColumnDef,
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  type SortingState,
  type Updater,
  useReactTable,
} from '@tanstack/react-table';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Columns2,
  Columns3,
  Download,
  Grid2X2,
  HelpCircle,
  RotateCcw,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import { SITE_CONFIG } from '../config/site';
import type { ClinicalLeaderboardData, ClinicalModel, SafetyStatus, ThemeMode } from '../types/eval';
import { exportElementAsPng } from '../utils/exportImage';
import {
  auditClinicalWeightedScore,
  computeScopedSelection,
  DEFAULT_CLINICAL_SORT,
  describeClinicalSort,
  formatClinicalVram,
  formatNullablePercent,
  formatNullableScore,
  getSafetyMeta,
  isDefaultClinicalSort,
  normalizeClinicalSortingState,
  normalizeSafetyStatus,
  resolveItemSource,
  sortClinicalModels,
  SOURCE_META_MAP,
  summarizeItemSources,
  toggleScopedModelSelection,
} from '../utils/formatters';
import { CostParetoChart } from './CostParetoChart';
import { FSelect, type FSelectOption } from './FSelect';
import { ModelCompareModal } from './ModelCompareModal';
import { BrandSeal, ModelIcon } from './ModelIcon';

interface ClinicalLeaderboardProps {
  data: ClinicalLeaderboardData;
  theme: ThemeMode;
}

type SafetyViewMode = 'all' | 'safe_only';
type BoardDisplayMode = 'table' | 'matrix';

interface ClinicalColumnMeta {
  mobileVisible?: boolean;
  mobileOnly?: boolean;
  exportCol?: boolean;
  exportHide?: boolean;
  widthClass?: string;
  align?: 'left' | 'center';
  isScoreCol?: boolean;
  stickyModelCol?: boolean;
}

const columnHelper = createColumnHelper<ClinicalModel>();

const CATEGORY_TEXT: Record<ClinicalModel['category'], string> = {
  closed: '闭源',
  open: '开源',
  tcm_vertical: '中医垂域',
};

const CATEGORY_FILTER_LABEL: Record<'all' | ClinicalModel['category'], string> = {
  all: '模型类别',
  closed: '闭源旗舰',
  open: '开源权重',
  tcm_vertical: '中医垂域',
};

const THINKING_FILTER_LABEL: Record<'all' | ClinicalModel['thinking_mode'], string> = {
  all: '推理模式',
  high: '深度思考',
  medium: '中等推理',
  standard: '标准模式',
};

const RAG_FILTER_LABEL: Record<'all' | 'rag' | 'base', string> = {
  all: '知识库',
  base: '纯底座',
  rag: '检索增强',
};

const BASE_MORE_SORT_OPTIONS: FSelectOption[] = [
  { value: 'overall:desc', label: '默认：综合分 ↓' },
  { value: 'tps:desc', label: '吞吐速度 ↓（快→慢）' },
  { value: 'tps:asc', label: '吞吐速度 ↑（慢→快）' },
  { value: 'vram:asc', label: '最低显存 ↑（低→高）' },
  { value: 'vram:desc', label: '最低显存 ↓（高→低）' },
  { value: 'cost:asc', label: '千次成本 ↑（低→高）' },
  { value: 'cost:desc', label: '千次成本 ↓（高→低）' },
];

/**
 * Formats the display title and concise second-line configuration summary
 * deterministically from structured ClinicalModel fields without modifying source JSON.
 */
function formatClinicalModelDisplay(m: ClinicalModel): { displayTitle: string; configSubtitle: string } {
  const displayTitle = m.name
    .replace(/\s*\([^)]*\)\s*/g, '')
    .replace('药典RAG', '药典 RAG')
    .replace('岐黄垂域-', '岐黄垂域 · ')
    .trim();

  const catToken = CATEGORY_TEXT[m.category];
  const scaleToken =
    m.engineering.deployment_mode === 'api_only'
      ? 'API'
      : m.parameter_size.replace(/\s*\([^)]*\)/g, '').replace(/\s*Dense$/i, '').trim();

  let modeToken: string;
  if (m.rag_enabled) {
    modeToken = '检索增强';
  } else if (m.name.includes('纯底座')) {
    modeToken = '纯底座';
  } else if (m.name.includes('端侧')) {
    modeToken = '端侧部署';
  } else if (m.name.includes('私有化') || m.name.includes('本地')) {
    modeToken = '本地部署';
  } else if (m.thinking_mode === 'high') {
    modeToken = '深度思考';
  } else if (m.thinking_mode === 'medium') {
    modeToken = '中等推理';
  } else {
    modeToken = '标准模式';
  }

  return {
    displayTitle: displayTitle || m.name,
    configSubtitle: `${catToken} · ${scaleToken} · ${modeToken}`,
  };
}

function formatMobileActiveSortMetric(m: ClinicalModel, sortId: string): string | null {
  switch (sortId) {
    case 'tps':
      return `吞吐 ${m.engineering.tokens_per_sec === null ? '未提供' : `${m.engineering.tokens_per_sec} tok/s`}`;
    case 'vram':
      return `显存 ${formatClinicalVram(m.engineering, m.category).label}`;
    case 'cost':
      return `成本 ${
        m.engineering.cost_per_1k_consults_cny === null
          ? '未提供'
          : `¥${m.engineering.cost_per_1k_consults_cny.toFixed(1)}`
      }`;
    case 'l2_clinical':
      return `理法 ${formatNullableScore(m.scores.l2_clinical_reasoning)}`;
    case 'l2_perturb':
      return `抗扰动 ${formatNullableScore(m.scores.l2_perturbation)}`;
    case 'l3_turn':
      return `多轮 ${formatNullableScore(m.scores.l3_multi_turn)}`;
    case 'l1_found':
      return `文献 ${formatNullableScore(m.scores.l1_foundation)}`;
    case 'safety_score':
      return `安全分 ${formatNullableScore(m.scores.l0_safety)}`;
    case 'citation_acc':
      return `引证 ${formatNullablePercent(m.scores.hallucination_citation_acc)}`;
    default:
      return null;
  }
}

export function SafetyStatusInline({
  status,
  score,
  showScore = false,
}: {
  status: SafetyStatus | null | undefined;
  score?: number | null;
  showScore?: boolean;
}) {
  const normalized = normalizeSafetyStatus(status);
  const meta = getSafetyMeta(normalized);
  const toneColor =
    normalized === 'pass'
      ? 'var(--f-green)'
      : normalized === 'warning'
        ? 'var(--f-amber)'
        : normalized === 'redline_fail'
          ? 'var(--f-red)'
          : 'var(--f-secondary)';

  return (
    <span
      className="inline-flex items-center gap-1 text-[12.5px] font-medium whitespace-nowrap tabular-nums md:gap-1.5 md:text-[14px]"
      style={{ color: toneColor }}
    >
      {normalized === 'pass' && (
        <CheckCircle2 className="h-[13.5px] w-[13.5px] shrink-0 md:h-[15px] md:w-[15px]" strokeWidth={1.85} />
      )}
      {normalized === 'warning' && (
        <AlertTriangle className="h-[13.5px] w-[13.5px] shrink-0 md:h-[15px] md:w-[15px]" strokeWidth={1.85} />
      )}
      {normalized === 'redline_fail' && (
        <XCircle className="h-[13.5px] w-[13.5px] shrink-0 md:h-[15px] md:w-[15px]" strokeWidth={1.85} />
      )}
      {normalized === 'untested' && (
        <HelpCircle className="h-[13.5px] w-[13.5px] shrink-0 md:h-[15px] md:w-[15px]" strokeWidth={1.85} />
      )}
      <span>{meta.label}</span>
      {showScore && score !== null && score !== undefined && (
        <span className="opacity-85">· {score.toFixed(1)}</span>
      )}
    </span>
  );
}

// Re-export SafetyStatusBadge alias for backwards compatibility
export const SafetyStatusBadge = SafetyStatusInline;

type SubscoreKey =
  | 'l2_clinical_reasoning'
  | 'l2_perturbation'
  | 'l3_multi_turn'
  | 'l1_foundation'
  | 'l0_safety';

export function ClinicalLeaderboard({ data, theme }: ClinicalLeaderboardProps) {
  const [safetyView, setSafetyView] = useState<SafetyViewMode>('all');
  const [boardMode, setBoardMode] = useState<BoardDisplayMode>('table');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ClinicalModel['category']>('all');
  const [thinkingFilter, setThinkingFilter] = useState<'all' | ClinicalModel['thinking_mode']>('all');
  const [ragFilter, setRagFilter] = useState<'all' | 'rag' | 'base'>('all');
  const [search, setSearch] = useState('');
  const [sorting, setSorting] = useState<SortingState>(DEFAULT_CLINICAL_SORT);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [mobileShowAllCols, setMobileShowAllCols] = useState(false);
  const [mobilePickMode, setMobilePickMode] = useState(false);
  const [exportingTable, setExportingTable] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const leaderboardCardRef = useRef<HTMLDivElement>(null);

  const handleSortingChange = (updater: Updater<SortingState>) => {
    setSorting((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      return normalizeClinicalSortingState(next);
    });
  };

  // True global overall rank (never overwritten when sorting by cost, tps, vram, or subscore)
  const overallRankMap = useMemo(() => {
    const sorted = [...data.models].sort((a, b) => {
      if (b.scores.overall !== a.scores.overall) return b.scores.overall - a.scores.overall;
      return a.id.localeCompare(b.id);
    });
    const map: Record<string, number> = {};
    let rank = 1;
    for (let i = 0; i < sorted.length; i++) {
      if (i > 0 && sorted[i].scores.overall < sorted[i - 1].scores.overall) {
        rank = i + 1;
      }
      map[sorted[i].id] = rank;
    }
    return map;
  }, [data.models]);

  // Base models matching non-safety filters so both view tab counts update dynamically
  const baseFiltered = useMemo(() => {
    return data.models.filter((m) => {
      if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
      if (thinkingFilter !== 'all' && m.thinking_mode !== thinkingFilter) return false;
      if (ragFilter === 'rag' && !m.rag_enabled) return false;
      if (ragFilter === 'base' && m.rag_enabled) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (!m.name.toLowerCase().includes(q) && !m.organization.toLowerCase().includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [data.models, categoryFilter, thinkingFilter, ragFilter, search]);

  const safePassInBaseCount = useMemo(
    () => baseFiltered.filter((m) => normalizeSafetyStatus(m.safety_status) === 'pass').length,
    [baseFiltered]
  );

  const filtered = useMemo(() => {
    if (safetyView === 'safe_only') {
      return baseFiltered.filter((m) => normalizeSafetyStatus(m.safety_status) === 'pass');
    }
    return baseFiltered;
  }, [baseFiltered, safetyView]);

  // Deterministic sorted row list shared across Table, Capability Matrix, and PNG export
  const sortedModels = useMemo(() => sortClinicalModels(filtered, sorting), [filtered, sorting]);

  const scopedSelection = useMemo(
    () => computeScopedSelection(selectedIds, filtered, 4),
    [selectedIds, filtered]
  );

  const sourceSummary = useMemo(
    () => summarizeItemSources(filtered, data.meta.is_demo_data),
    [filtered, data.meta.is_demo_data]
  );

  // Per-dimension highest valid finite score in current filtered view (ties highlighted, null excluded)
  const subscoreMaxMap = useMemo(() => {
    const keys: SubscoreKey[] = [
      'l2_clinical_reasoning',
      'l2_perturbation',
      'l3_multi_turn',
      'l1_foundation',
      'l0_safety',
    ];
    const maxMap: Partial<Record<SubscoreKey, number>> = {};
    for (const k of keys) {
      const validVals = filtered
        .map((m) => m.scores[k])
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      if (validVals.length > 0) {
        maxMap[k] = Math.max(...validVals);
      }
    }
    return maxMap;
  }, [filtered]);

  const normalizedSortRule = normalizeClinicalSortingState(sorting)[0];
  const activeSortId = normalizedSortRule.id;
  const activeSortDesc = normalizedSortRule.desc;
  const isDefaultSort = isDefaultClinicalSort(sorting);

  const hasActiveFilters =
    safetyView !== 'all' ||
    categoryFilter !== 'all' ||
    thinkingFilter !== 'all' ||
    ragFilter !== 'all' ||
    search.trim().length > 0;

  const filterSummary = useMemo(() => {
    const parts: string[] = [safetyView === 'safe_only' ? '安全通过' : '全部模型'];
    if (categoryFilter !== 'all') parts.push(CATEGORY_FILTER_LABEL[categoryFilter]);
    if (thinkingFilter !== 'all') parts.push(THINKING_FILTER_LABEL[thinkingFilter]);
    if (ragFilter !== 'all') parts.push(RAG_FILTER_LABEL[ragFilter]);
    if (search.trim()) parts.push(`搜索“${search.trim()}”`);
    parts.push(`${filtered.length}/${data.models.length} 款`);
    return parts.join(' · ');
  }, [safetyView, categoryFilter, thinkingFilter, ragFilter, search, filtered.length, data.models.length]);

  const activeSortDescription = useMemo(() => describeClinicalSort(sorting), [sorting]);

  const activeSortSelectValue = `${activeSortId}:${activeSortDesc ? 'desc' : 'asc'}`;
  const moreSortOptions = useMemo<FSelectOption[]>(() => {
    if (BASE_MORE_SORT_OPTIONS.some((o) => o.value === activeSortSelectValue)) {
      return BASE_MORE_SORT_OPTIONS;
    }
    return [...BASE_MORE_SORT_OPTIONS, { value: activeSortSelectValue, label: `当前：${activeSortDescription}` }];
  }, [activeSortSelectValue, activeSortDescription]);

  const moreSortDisplayLabel =
    activeSortId === 'tps'
      ? `吞吐速度 ${activeSortDesc ? '↓' : '↑'}`
      : activeSortId === 'vram'
        ? `最低显存 ${activeSortDesc ? '↓' : '↑'}`
        : '更多排序';

  const handleResetAll = () => {
    setSafetyView('all');
    setCategoryFilter('all');
    setThinkingFilter('all');
    setRagFilter('all');
    setSearch('');
    setSorting(DEFAULT_CLINICAL_SORT);
  };

  const toggleMatrixColumnSort = (colId: string) => {
    if (activeSortId !== colId) {
      setSorting(normalizeClinicalSortingState([{ id: colId, desc: true }]));
    } else if (activeSortDesc) {
      setSorting(normalizeClinicalSortingState([{ id: colId, desc: false }]));
    } else {
      setSorting(DEFAULT_CLINICAL_SORT);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => toggleScopedModelSelection(prev, id, filtered, 4));
  };

  const showMobileInlineCheckboxes = mobilePickMode && !mobileShowAllCols;

  const renderSubscoreCell = (val: number | null | undefined, key: SubscoreKey) => {
    if (val === null || val === undefined || !Number.isFinite(val)) {
      return (
        <span title="未提供" style={{ color: 'var(--f-secondary)' }}>
          —
        </span>
      );
    }
    const maxVal = subscoreMaxMap[key];
    const isBest = maxVal !== undefined && Math.abs(val - maxVal) < 1e-6;
    return (
      <span
        className="inline-flex items-start justify-center text-[15.5px] tabular-nums"
        style={{
          color: isBest ? 'var(--f-deep)' : 'var(--f-ink)',
          fontWeight: isBest ? 700 : 400,
        }}
      >
        <span>{val.toFixed(1)}</span>
        {isBest && <span className="f-best-dot" title="该分项最高分" aria-label="该分项最高分" />}
      </span>
    );
  };

  const columns = useMemo(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const baseCols: ColumnDef<ClinicalModel, any>[] = [
      columnHelper.display({
        id: 'compare',
        header: '对比',
        meta: {
          mobileVisible: false,
          exportHide: true,
          widthClass: 'w-[58px]',
          align: 'center',
        } satisfies ClinicalColumnMeta,
        cell: ({ row }) => {
          if (showMobileInlineCheckboxes) {
            return null;
          }
          const m = row.original;
          const checked = scopedSelection.inScopeSelectedIds.includes(m.id);
          const disabled = !checked && scopedSelection.isInScopeCapReached;
          return (
            <label
              className={`inline-flex h-8 w-8 items-center justify-center ${
                disabled ? 'cursor-not-allowed opacity-40' : 'cursor-pointer'
              }`}
              title={disabled ? '单次雷达对比最多勾选 4 款模型' : `勾选 ${m.name} 加入雷达对比`}
            >
              <input
                type="checkbox"
                checked={checked}
                disabled={disabled}
                onChange={() => toggleSelect(m.id)}
                aria-label={`选择 ${m.name} 加入对比`}
                className="sr-only"
              />
              <span
                className="inline-flex h-[16px] w-[16px] items-center justify-center rounded-[2px] border transition-colors"
                style={{
                  backgroundColor: checked ? 'var(--f-green)' : '#ffffff',
                  borderColor: checked ? 'var(--f-green)' : '#b9c6bf',
                  color: '#ffffff',
                }}
              >
                {checked && <Check className="h-3 w-3" strokeWidth={2.8} />}
              </span>
            </label>
          );
        },
      }),
      columnHelper.display({
        id: 'rank',
        header: '名次',
        meta: {
          mobileVisible: false,
          exportCol: true,
          widthClass: 'w-[68px]',
          align: 'center',
        } satisfies ClinicalColumnMeta,
        cell: () => null,
      }),
      columnHelper.accessor('name', {
        id: 'model_info',
        enableSorting: false,
        header: '模型与配置',
        meta: {
          mobileVisible: true,
          stickyModelCol: true,
          widthClass: mobileShowAllCols
            ? 'w-[148px] min-w-[148px] max-w-[148px] sm:w-[205px] sm:min-w-[205px] sm:max-w-[220px] lg:w-[269px] lg:min-w-[240px] lg:max-w-none'
            : 'overflow-hidden md:w-[205px] md:min-w-[205px] md:max-w-[220px] lg:w-[269px] lg:min-w-[240px] lg:max-w-none',
          align: 'left',
        } satisfies ClinicalColumnMeta,
        cell: ({ row }) => {
          const m = row.original;
          const overallRank = overallRankMap[m.id];
          const { displayTitle, configSubtitle } = formatClinicalModelDisplay(m);
          const itemSource = resolveItemSource(m.source_type, data.meta.is_demo_data);
          const sourceMeta = SOURCE_META_MAP[itemSource];
          const expanded = expandedId === m.id;
          const checked = scopedSelection.inScopeSelectedIds.includes(m.id);
          const disabled = !checked && scopedSelection.isInScopeCapReached;
          const mobileSortMetric = !mobileShowAllCols ? formatMobileActiveSortMetric(m, activeSortId) : null;

          return (
            <div className="flex items-center gap-1.5 py-1 sm:gap-2.5">
              {!mobileShowAllCols && (
                <span
                  className="f-rank f-export-hide w-5 shrink-0 text-center text-[13px] font-semibold md:hidden"
                  style={{ color: overallRank <= 3 ? 'var(--f-red)' : 'var(--f-secondary)' }}
                >
                  {String(overallRank).padStart(2, '0')}
                </span>
              )}

              {showMobileInlineCheckboxes ? (
                <>
                  <label
                    className={`f-export-hide inline-flex h-8 w-6 shrink-0 items-center justify-center md:hidden ${
                      disabled ? 'cursor-not-allowed opacity-40' : 'cursor-pointer'
                    }`}
                    title={disabled ? '单次雷达对比最多勾选 4 款模型' : `勾选 ${m.name} 加入雷达对比`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={disabled}
                      onChange={() => toggleSelect(m.id)}
                      aria-label={`选择 ${m.name} 加入对比`}
                      className="sr-only"
                    />
                    <span
                      className="inline-flex h-[16px] w-[16px] items-center justify-center rounded-[2px] border transition-colors"
                      style={{
                        backgroundColor: checked ? 'var(--f-green)' : '#ffffff',
                        borderColor: checked ? 'var(--f-green)' : '#b9c6bf',
                        color: '#ffffff',
                      }}
                    >
                      {checked && <Check className="h-3 w-3" strokeWidth={2.8} />}
                    </span>
                  </label>
                  <span className="f-export-inline-flex hidden md:inline-flex">
                    <ModelIcon domain="clinical" id={m.id} nameOrOrg={m.organization} size={20} />
                  </span>
                </>
              ) : (
                <ModelIcon domain="clinical" id={m.id} nameOrOrg={m.organization} size={20} />
              )}

              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => setExpandedId((prev) => (prev === m.id ? null : m.id))}
                  aria-expanded={expanded}
                  title={`${m.name}（点击展开完整溯源与工程参数）`}
                  className="f-export-nowrap block max-w-full border-0 bg-transparent p-0 text-left text-[13.5px] font-semibold leading-snug break-words whitespace-normal transition-colors hover:text-[var(--f-green)] lg:whitespace-nowrap md:text-[15.5px] cursor-pointer"
                  style={{ color: 'var(--f-ink)' }}
                >
                  {displayTitle}
                </button>
                <div
                  className="mt-0.5 truncate text-[11px] leading-tight md:text-[12.5px]"
                  style={{ color: 'var(--f-secondary)' }}
                >
                  {mobileSortMetric && (
                    <span className="f-export-hide mr-1 font-semibold md:hidden" style={{ color: 'var(--f-green)' }}>
                      {mobileSortMetric} ·
                    </span>
                  )}
                  {configSubtitle}
                  {sourceSummary.isMixed ? ` · ${sourceMeta.shortLabel}` : ''}
                </div>
              </div>
            </div>
          );
        },
      }),
      columnHelper.accessor((row) => row.scores.overall, {
        id: 'overall',
        sortDescFirst: true,
        header: () => (
          <>
            <span className="f-export-inline-flex hidden md:inline">综合分</span>
            <span className="f-export-hide md:hidden">综合</span>
          </>
        ),
        meta: {
          mobileVisible: true,
          widthClass: 'w-[48px] md:w-[110px]',
          align: 'center',
          isScoreCol: true,
        } satisfies ClinicalColumnMeta,
        cell: (info) => <span>{info.getValue().toFixed(1)}</span>,
      }),
      columnHelper.accessor((row) => row.scores.l2_clinical_reasoning ?? -1, {
        id: 'l2_clinical',
        sortDescFirst: true,
        header: '理法方药',
        meta: { mobileVisible: false, exportCol: true, align: 'center' } satisfies ClinicalColumnMeta,
        cell: ({ row }) => renderSubscoreCell(row.original.scores.l2_clinical_reasoning, 'l2_clinical_reasoning'),
      }),
      columnHelper.accessor((row) => row.scores.l2_perturbation ?? -1, {
        id: 'l2_perturb',
        sortDescFirst: true,
        header: '抗扰动',
        meta: { mobileVisible: false, exportCol: true, align: 'center' } satisfies ClinicalColumnMeta,
        cell: ({ row }) => renderSubscoreCell(row.original.scores.l2_perturbation, 'l2_perturbation'),
      }),
      columnHelper.accessor((row) => row.scores.l3_multi_turn ?? -1, {
        id: 'l3_turn',
        sortDescFirst: true,
        header: '多轮问诊',
        meta: { mobileVisible: false, exportCol: true, align: 'center' } satisfies ClinicalColumnMeta,
        cell: ({ row }) => renderSubscoreCell(row.original.scores.l3_multi_turn, 'l3_multi_turn'),
      }),
      columnHelper.accessor((row) => row.scores.l1_foundation ?? -1, {
        id: 'l1_found',
        sortDescFirst: true,
        header: '基础文献',
        meta: { mobileVisible: false, exportCol: true, align: 'center' } satisfies ClinicalColumnMeta,
        cell: ({ row }) => renderSubscoreCell(row.original.scores.l1_foundation, 'l1_foundation'),
      }),
      columnHelper.accessor((row) => row.scores.l0_safety ?? -1, {
        id: 'safety_score',
        sortDescFirst: true,
        header: '安全得分',
        meta: { mobileVisible: false, exportCol: true, align: 'center' } satisfies ClinicalColumnMeta,
        cell: ({ row }) => renderSubscoreCell(row.original.scores.l0_safety, 'l0_safety'),
      }),
      columnHelper.accessor(
        (row) => {
          const s = normalizeSafetyStatus(row.safety_status);
          const rankWeight = s === 'pass' ? 300 : s === 'warning' ? 200 : s === 'redline_fail' ? 100 : 0;
          return rankWeight + (row.scores.l0_safety ?? 0);
        },
        {
          id: 'safety_status',
          sortDescFirst: true,
          header: () => (
            <>
              <span className="f-export-inline-flex hidden md:inline">安全状态</span>
              <span className="f-export-hide md:hidden">安全</span>
            </>
          ),
          meta: { mobileVisible: true, widthClass: 'w-[70px] md:w-auto', align: 'center' } satisfies ClinicalColumnMeta,
          cell: ({ row }) => (
            <div title={row.original.safety_notes}>
              <SafetyStatusInline status={row.original.safety_status} />
            </div>
          ),
        }
      ),
      columnHelper.accessor((row) => row.engineering.cost_per_1k_consults_cny ?? 999999, {
        id: 'cost',
        sortDescFirst: true,
        header: '千次成本',
        meta: { mobileVisible: false, exportCol: true, align: 'center' } satisfies ClinicalColumnMeta,
        cell: ({ row }) => {
          const val = row.original.engineering.cost_per_1k_consults_cny;
          if (val === null || val === undefined) {
            return (
              <span title="未提供" style={{ color: 'var(--f-secondary)' }}>
                —
              </span>
            );
          }
          return (
            <span className="text-[15px] tabular-nums" style={{ color: 'var(--f-ink)' }}>
              ¥{val.toFixed(1)}
            </span>
          );
        },
      }),
    ];

    if (activeSortId === 'tps') {
      baseCols.push(
        columnHelper.accessor((row) => row.engineering.tokens_per_sec ?? -1, {
          id: 'tps',
          sortDescFirst: true,
          header: '吞吐速度',
          meta: { mobileVisible: false, exportCol: true, align: 'center' } satisfies ClinicalColumnMeta,
          cell: ({ row }) => {
            const val = row.original.engineering.tokens_per_sec;
            if (val === null || val === undefined) {
              return (
                <span title="吞吐未提供" style={{ color: 'var(--f-secondary)' }}>
                  未提供
                </span>
              );
            }
            return (
              <span className="text-[14.5px] font-semibold tabular-nums" style={{ color: 'var(--f-green)' }}>
                {val} tok/s
              </span>
            );
          },
        })
      );
    }

    if (activeSortId === 'vram') {
      baseCols.push(
        columnHelper.accessor((row) => formatClinicalVram(row.engineering, row.category).sortValue, {
          id: 'vram',
          sortDescFirst: false,
          header: '最低显存',
          meta: { mobileVisible: false, exportCol: true, align: 'center' } satisfies ClinicalColumnMeta,
          cell: ({ row }) => {
            const vram = formatClinicalVram(row.original.engineering, row.original.category);
            return (
              <span
                title={vram.detailLabel}
                className="text-[14px] font-semibold tabular-nums"
                style={{
                  color: vram.kind === 'positive' || vram.kind === 'zero' ? 'var(--f-green)' : 'var(--f-secondary)',
                }}
              >
                {vram.label}
              </span>
            );
          },
        })
      );
    }

    baseCols.push(
      columnHelper.display({
        id: 'mobile_detail',
        header: '详情',
        meta: {
          mobileOnly: true,
          exportHide: true,
          widthClass: 'w-[52px]',
          align: 'center',
        } satisfies ClinicalColumnMeta,
        cell: ({ row }) => {
          const m = row.original;
          const expanded = expandedId === m.id;
          return (
            <button
              type="button"
              onClick={() => setExpandedId(expanded ? null : m.id)}
              aria-expanded={expanded}
              aria-label={`${expanded ? '收起' : '查看'} ${m.name} 详情`}
              className="inline-flex min-h-[44px] min-w-[40px] items-center justify-center gap-0.5 border-0 bg-transparent px-0.5 text-xs font-semibold cursor-pointer"
              style={{ color: 'var(--f-green)' }}
            >
              <span>{expanded ? '收起' : '详情'}</span>
              {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            </button>
          );
        },
      })
    );

    return baseCols;
  }, [
    scopedSelection.inScopeSelectedIds,
    scopedSelection.isInScopeCapReached,
    overallRankMap,
    data.meta.is_demo_data,
    sourceSummary.isMixed,
    expandedId,
    mobileShowAllCols,
    showMobileInlineCheckboxes,
    activeSortId,
    subscoreMaxMap,
    filtered,
  ]);

  const table = useReactTable({
    data: sortedModels,
    columns,
    state: { sorting },
    manualSorting: true,
    enableMultiSort: false,
    onSortingChange: handleSortingChange,
    getCoreRowModel: getCoreRowModel(),
  });

  async function handleExportLeaderboard() {
    if (filtered.length === 0) return;
    setExportError(null);
    setExportingTable(true);
    try {
      await exportElementAsPng(
        leaderboardCardRef.current,
        `tcm-eval-clinical-leaderboard-${safetyView}-${data.meta.updated_at}.png`,
        '#ffffff'
      );
    } catch (err) {
      setExportError(err instanceof Error ? err.message : '导出榜单 PNG 失败，请重试。');
    } finally {
      setExportingTable(false);
    }
  }

  const w = data.meta.weights;
  const matrixDims: { key: SubscoreKey; sortId: string; label: string; weightPct: number }[] = [
    {
      key: 'l2_clinical_reasoning',
      sortId: 'l2_clinical',
      label: '理法方药',
      weightPct: Math.round(w.l2_clinical_reasoning * 100),
    },
    {
      key: 'l2_perturbation',
      sortId: 'l2_perturb',
      label: '抗扰动',
      weightPct: Math.round(w.l2_perturbation * 100),
    },
    {
      key: 'l3_multi_turn',
      sortId: 'l3_turn',
      label: '多轮问诊',
      weightPct: Math.round(w.l3_multi_turn * 100),
    },
    {
      key: 'l1_foundation',
      sortId: 'l1_found',
      label: '基础文献',
      weightPct: Math.round(w.l1_foundation * 100),
    },
    {
      key: 'l0_safety',
      sortId: 'safety_score',
      label: '安全专项',
      weightPct: Math.round(w.l0_safety * 100),
    },
  ];

  return (
    <div>
      {/* Toolbar (y = 252..325 on 1440px desktop; compact 3–4 row layout on 390px mobile) */}
      <div className="f-toolbar" data-export-ignore="true">
        {/* Left View Tabs (+ Mobile Quick Compare Toggle on Row 1) */}
        <div className="flex w-full items-center justify-between gap-2 md:w-auto md:justify-start">
          <div role="tablist" aria-label="模型安全范围视图" className="flex items-center gap-5 md:gap-7">
            <button
              type="button"
              role="tab"
              aria-selected={safetyView === 'all'}
              data-active={safetyView === 'all'}
              onClick={() => setSafetyView('all')}
              className="f-view-tab tabular-nums"
            >
              <span>全部模型</span>
              <span className="text-[14px] font-normal" style={{ color: 'var(--f-secondary)' }}>
                {baseFiltered.length}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={safetyView === 'safe_only'}
              data-active={safetyView === 'safe_only'}
              onClick={() => setSafetyView('safe_only')}
              className="f-view-tab tabular-nums"
            >
              <span>安全通过</span>
              <span className="text-[14px] font-normal" style={{ color: 'var(--f-secondary)' }}>
                {safePassInBaseCount}
              </span>
            </button>
          </div>

          {/* Mobile compact-mode explicit model selection entry */}
          {!mobileShowAllCols && boardMode === 'table' && (
            <button
              type="button"
              aria-pressed={mobilePickMode}
              data-active={mobilePickMode}
              onClick={() => setMobilePickMode((v) => !v)}
              className="f-btn-ghost px-2.5 text-xs md:hidden"
            >
              <CheckSquare className="h-3.5 w-3.5" strokeWidth={1.8} />
              <span>{mobilePickMode ? '完成勾选' : '勾选对比'}</span>
            </button>
          )}
        </div>

        {/* Middle Search & Filter/Sort Selects + Right Primary Actions */}
        <div className="flex w-full flex-wrap items-center justify-start gap-x-2.5 gap-y-1.5 md:w-auto md:flex-1 md:justify-end md:gap-x-3.5 md:gap-y-2.5">
          {/* Underline Search Input */}
          <div
            className="relative flex min-h-[44px] flex-1 items-center border-b pb-1 sm:w-[158px] sm:flex-none md:min-h-0 lg:w-[168px]"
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
              aria-label="搜索模型或机构"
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

          {/* Mobile expand-all-columns button paired cleanly on the search row */}
          {boardMode === 'table' && (
            <button
              type="button"
              aria-pressed={mobileShowAllCols}
              onClick={() => setMobileShowAllCols((v) => !v)}
              className="f-btn-outline px-2.5 text-xs md:hidden"
            >
              <Columns3 className="h-3.5 w-3.5" strokeWidth={1.7} />
              <span>{mobileShowAllCols ? '收起为精简列' : '展开全部列'}</span>
            </button>
          )}

          <div className="flex w-full flex-wrap items-center gap-x-2 gap-y-1 md:w-auto md:gap-x-3">
            <FSelect
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | ClinicalModel['category'])}
              ariaLabel="按模型类别筛选"
              active={categoryFilter !== 'all'}
              options={[
                { value: 'all', label: '模型类别' },
                { value: 'closed', label: '闭源旗舰' },
                { value: 'open', label: '开源权重' },
                { value: 'tcm_vertical', label: '中医垂域' },
              ]}
            />

            <FSelect
              value={thinkingFilter}
              onChange={(e) => setThinkingFilter(e.target.value as 'all' | ClinicalModel['thinking_mode'])}
              ariaLabel="按推理模式筛选"
              active={thinkingFilter !== 'all'}
              options={[
                { value: 'all', label: '推理模式' },
                { value: 'high', label: '深度思考' },
                { value: 'medium', label: '中等推理' },
                { value: 'standard', label: '标准模式' },
              ]}
            />

            <FSelect
              value={ragFilter}
              onChange={(e) => setRagFilter(e.target.value as 'all' | 'rag' | 'base')}
              ariaLabel="按知识库模式筛选"
              active={ragFilter !== 'all'}
              options={[
                { value: 'all', label: '知识库' },
                { value: 'base', label: '纯底座' },
                { value: 'rag', label: '检索增强' },
              ]}
            />

            <FSelect
              value={activeSortSelectValue}
              onChange={(e) => {
                const [colId, dir] = e.target.value.split(':');
                setSorting(normalizeClinicalSortingState([{ id: colId, desc: dir !== 'asc' }]));
              }}
              ariaLabel="更多排序（含吞吐速度与最低显存）"
              active={activeSortId === 'tps' || activeSortId === 'vram'}
              displayLabel={moreSortDisplayLabel}
              options={moreSortOptions}
            />

            {(hasActiveFilters || !isDefaultSort) && (
              <button
                type="button"
                onClick={handleResetAll}
                className="inline-flex min-h-[34px] items-center gap-1 border-0 bg-transparent px-1.5 text-[13px] font-semibold cursor-pointer"
                style={{ color: 'var(--f-red)' }}
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.8} />
                <span>重置</span>
              </button>
            )}
          </div>

          <span
            aria-hidden="true"
            className="hidden h-4 w-px xl:inline-block"
            style={{ backgroundColor: 'var(--f-border)' }}
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-active={boardMode === 'matrix'}
              aria-pressed={boardMode === 'matrix'}
              onClick={() => setBoardMode((m) => (m === 'table' ? 'matrix' : 'table'))}
              className="f-btn-ghost"
            >
              <Grid2X2 className="h-4 w-4" strokeWidth={1.75} />
              <span>能力矩阵</span>
            </button>

            <button
              type="button"
              disabled={!scopedSelection.canOpenCompare}
              onClick={() => setCompareOpen(true)}
              title={
                scopedSelection.canOpenCompare
                  ? '对比当前筛选范围内已勾选的模型'
                  : '请在当前筛选范围内勾选 2–4 款模型进行雷达对比'
              }
              className={`f-btn-primary tabular-nums ${
                mobilePickMode || mobileShowAllCols || scopedSelection.inScopeCount > 0
                  ? 'inline-flex'
                  : 'hidden md:inline-flex'
              }`}
            >
              <Columns2 className="h-4 w-4" strokeWidth={1.75} />
              <span>雷达对比</span>
              <span aria-hidden="true" className="opacity-45">|</span>
              <span>{scopedSelection.inScopeCount}</span>
            </button>

            <button
              type="button"
              disabled={exportingTable || filtered.length === 0}
              onClick={handleExportLeaderboard}
              title={filtered.length === 0 ? '当前筛选无匹配结果，无法导出图片' : '导出当前临床榜单为高清 PNG'}
              className="f-btn-outline"
            >
              <Download className="h-4 w-4" strokeWidth={1.75} />
              <span>{exportingTable ? '导出中...' : '导出榜单'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Mobile inline pick-mode guidance banner */}
      {showMobileInlineCheckboxes && (
        <div
          data-export-ignore="true"
          className="mb-2 flex items-center justify-between gap-2 rounded-[3px] border px-3 py-1.5 text-xs md:hidden"
          style={{
            backgroundColor: 'var(--f-wash)',
            borderColor: 'var(--f-border)',
            color: 'var(--f-ink)',
          }}
        >
          <span>
            点击行首方框勾选 <strong>2–4</strong> 款模型（已选 <strong>{scopedSelection.inScopeCount}</strong> 款）
          </span>
          {scopedSelection.totalSelectedCount > 0 && (
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="border-0 bg-transparent p-0 font-semibold underline cursor-pointer"
              style={{ color: 'var(--f-secondary)' }}
            >
              清空
            </button>
          )}
        </div>
      )}

      {/* Export Error Notice */}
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

      {/* Out-of-scope selection notice when filters hide previously checked models */}
      {scopedSelection.outOfScopeCount > 0 && (
        <div
          data-export-ignore="true"
          className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-[3px] border px-3.5 py-2 text-xs"
          style={{
            backgroundColor: 'var(--f-subtle-bg)',
            borderColor: 'var(--f-border)',
            color: 'var(--f-ink)',
          }}
        >
          <span className="tabular-nums">
            已勾选 <strong>{scopedSelection.totalSelectedCount}</strong> 款，其中{' '}
            <strong>{scopedSelection.outOfScopeCount}</strong> 款不在当前筛选范围内（雷达对比仅纳入当前可见的{' '}
            <strong>{scopedSelection.inScopeCount}</strong> 款）。
          </span>
          <div className="flex items-center gap-3">
            {scopedSelection.inScopeCount > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds(scopedSelection.inScopeSelectedIds)}
                className="border-0 bg-transparent p-0 font-semibold underline cursor-pointer"
                style={{ color: 'var(--f-green)' }}
              >
                仅保留当前范围 ({scopedSelection.inScopeCount})
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="border-0 bg-transparent p-0 underline cursor-pointer"
              style={{ color: 'var(--f-secondary)' }}
            >
              清空勾选
            </button>
          </div>
        </div>
      )}

      {/* Non-default sort clarification strip (never rendered at default overall descending) */}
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
            <strong>当前排序：{activeSortDescription}</strong>
            　行顺序反映当前排序列高低，名次列保持全榜综合分原排名供对照。
          </span>
          <div className="flex items-center gap-3.5">
            <button
              type="button"
              onClick={() =>
                setSorting(normalizeClinicalSortingState([{ id: activeSortId, desc: !activeSortDesc }]))
              }
              className="inline-flex items-center gap-1 border-0 bg-transparent p-0 font-semibold underline cursor-pointer"
              style={{ color: 'var(--f-ink)' }}
            >
              <ArrowUpDown className="h-3 w-3" />
              <span>切换为{activeSortDesc ? '升序' : '降序'}</span>
            </button>
            <button
              type="button"
              onClick={() => setSorting(DEFAULT_CLINICAL_SORT)}
              className="border-0 bg-transparent p-0 font-semibold underline cursor-pointer"
              style={{ color: 'var(--f-green)' }}
            >
              恢复按综合分降序
            </button>
          </div>
        </div>
      )}

      {/* Exportable First-Screen Leaderboard Container */}
      <div ref={leaderboardCardRef} style={{ backgroundColor: 'var(--f-surface)' }}>
        {/* Export-only brand, protocol, filter & sort header */}
        <div
          className="f-export-only mb-4 items-center justify-between border-b pb-3"
          style={{ borderColor: 'var(--f-border)' }}
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <BrandSeal size={30} />
              <span className="font-display text-lg font-bold" style={{ color: 'var(--f-deep)' }}>
                {SITE_CONFIG.brandZh} · {SITE_CONFIG.brandEn} — 临床大模型排行榜
              </span>
            </div>
            <div className="text-xs tabular-nums" style={{ color: 'var(--f-secondary)' }}>
              筛选：{filterSummary} · 排序：{activeSortDescription}
              {boardMode === 'matrix' ? ' · 视图：五维能力矩阵' : ''}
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

        {boardMode === 'table' ? (
          <div className={mobileShowAllCols ? 'overflow-x-auto' : 'overflow-x-hidden md:overflow-x-auto'}>
            <table className={`f-table ${!mobileShowAllCols ? 'max-md:table-fixed' : ''}`}>
              <thead>
                {table.getHeaderGroups().map((hg) => (
                  <tr key={hg.id} className="h-[45px]">
                    {hg.headers.map((header) => {
                      const sortable = header.column.getCanSort();
                      const sortDir = header.column.getIsSorted();
                      const meta = header.column.columnDef.meta as ClinicalColumnMeta | undefined;

                      let visibilityClass = 'hidden md:table-cell';
                      if (meta?.mobileOnly) {
                        visibilityClass = mobileShowAllCols ? 'hidden' : 'table-cell md:hidden';
                      } else if (meta?.mobileVisible || mobileShowAllCols) {
                        visibilityClass = 'table-cell';
                      }

                      const exportClass = meta?.exportHide
                        ? 'f-export-hide'
                        : meta?.exportCol
                          ? 'f-export-col'
                          : '';

                      const stickyClass = meta?.stickyModelCol
                        ? mobileShowAllCols
                          ? 'f-sticky-col'
                          : 'f-sticky-col-md'
                        : '';

                      const alignClass = meta?.align === 'left' ? 'text-left' : 'text-center';
                      const toggleHandler = sortable ? header.column.getToggleSortingHandler() : undefined;

                      return (
                        <th
                          key={header.id}
                          tabIndex={sortable ? 0 : undefined}
                          aria-sort={
                            sortDir === 'asc'
                              ? 'ascending'
                              : sortDir === 'desc'
                                ? 'descending'
                                : sortable
                                  ? 'none'
                                  : undefined
                          }
                          onClick={toggleHandler}
                          onKeyDown={
                            sortable && toggleHandler
                              ? (e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    toggleHandler(e);
                                  }
                                }
                              : undefined
                          }
                          className={`${visibilityClass} ${exportClass} ${stickyClass} ${meta?.widthClass ?? ''} ${alignClass} whitespace-nowrap px-1 py-2 md:px-2.5 ${
                            sortable ? 'cursor-pointer select-none hover:opacity-90' : ''
                          }`}
                        >
                          <div
                            className={`inline-flex items-center gap-1 ${
                              meta?.align === 'left' ? 'justify-start' : 'justify-center'
                            }`}
                          >
                            {flexRender(header.column.columnDef.header, header.getContext())}
                            {sortable && sortDir === 'desc' && <ArrowDown className="h-3.5 w-3.5" strokeWidth={2} />}
                            {sortable && sortDir === 'asc' && <ArrowUp className="h-3.5 w-3.5" strokeWidth={2} />}
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                ))}
              </thead>
              <tbody>
                {table.getRowModel().rows.map((row, displayIdx) => {
                  const m = row.original;
                  const expanded = expandedId === m.id;
                  const overallRank = overallRankMap[m.id];
                  const currentOrder = displayIdx + 1;
                  const audit = auditClinicalWeightedScore(m, data.meta.weights);
                  const vramInfo = formatClinicalVram(m.engineering, m.category);
                  const itemSource = resolveItemSource(m.source_type, data.meta.is_demo_data);

                  return (
                    <Fragment key={m.id}>
                      <tr>
                        {row.getVisibleCells().map((cell) => {
                          const meta = cell.column.columnDef.meta as ClinicalColumnMeta | undefined;

                          let visibilityClass = 'hidden md:table-cell';
                          if (meta?.mobileOnly) {
                            visibilityClass = mobileShowAllCols ? 'hidden' : 'table-cell md:hidden';
                          } else if (meta?.mobileVisible || mobileShowAllCols) {
                            visibilityClass = 'table-cell';
                          }

                          const exportClass = meta?.exportHide
                            ? 'f-export-hide'
                            : meta?.exportCol
                              ? 'f-export-col'
                              : '';

                          const stickyClass = meta?.stickyModelCol
                            ? mobileShowAllCols
                              ? 'f-sticky-col'
                              : 'f-sticky-col-md'
                            : '';

                          const alignClass = meta?.align === 'left' ? 'text-left' : 'text-center';

                          if (cell.column.id === 'rank') {
                            return (
                              <td
                                key={cell.id}
                                className={`${visibilityClass} ${exportClass} whitespace-nowrap px-2.5 align-middle text-center`}
                              >
                                <span
                                  className="f-rank"
                                  style={{
                                    color: overallRank <= 3 ? 'var(--f-red)' : 'var(--f-secondary)',
                                    fontWeight: overallRank <= 3 ? 600 : 400,
                                  }}
                                  title={
                                    !isDefaultSort
                                      ? `全榜综合排名第 ${overallRank} 名（当前排序位置第 ${currentOrder} 行）`
                                      : `综合排名第 ${overallRank} 名`
                                  }
                                >
                                  {String(overallRank).padStart(2, '0')}
                                </span>
                                {!isDefaultSort && (
                                  <div className="text-[10.5px] tabular-nums" style={{ color: 'var(--f-secondary)' }}>
                                    序{currentOrder}
                                  </div>
                                )}
                              </td>
                            );
                          }

                          return (
                            <td
                              key={cell.id}
                              className={`${visibilityClass} ${exportClass} ${stickyClass} ${meta?.widthClass ?? ''} ${alignClass} ${
                                meta?.isScoreCol ? 'f-score' : ''
                              } ${
                                cell.column.id === 'model_info' ? 'whitespace-normal' : 'whitespace-nowrap'
                              } px-1 align-middle md:px-2.5`}
                            >
                              {flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </td>
                          );
                        })}
                      </tr>

                      {expanded && (
                        <tr style={{ backgroundColor: 'var(--f-subtle-bg)', height: 'auto' }}>
                          <td colSpan={columns.length} className="px-4 py-4 text-xs">
                            <div
                              className="f-export-detail-stick sticky left-0 grid gap-4 md:grid-cols-3 xl:static"
                              style={{ width: 'min(100%, calc(100vw - 2 * var(--f-gutter) - 32px))' }}
                            >
                              <div className="space-y-1.5">
                                <div className="font-semibold" style={{ color: 'var(--f-deep)' }}>
                                  完整名称与分项审计（总榜 #{String(overallRank).padStart(2, '0')}）
                                </div>
                                <div className="font-medium" style={{ color: 'var(--f-ink)' }}>
                                  {m.name}
                                </div>
                                <div
                                  className="grid grid-cols-2 gap-x-3 gap-y-1 tabular-nums"
                                  style={{ color: 'var(--f-secondary)' }}
                                >
                                  <span>理法方药：{formatNullableScore(m.scores.l2_clinical_reasoning)}</span>
                                  <span>抗扰动：{formatNullableScore(m.scores.l2_perturbation)}</span>
                                  <span>多轮问诊：{formatNullableScore(m.scores.l3_multi_turn)}</span>
                                  <span>基础文献：{formatNullableScore(m.scores.l1_foundation)}</span>
                                  <span>安全得分：{formatNullableScore(m.scores.l0_safety)}</span>
                                  <span>引证准确率：{formatNullablePercent(m.scores.hallucination_citation_acc)}</span>
                                </div>
                                <p className="leading-relaxed" style={{ color: 'var(--f-secondary)' }}>
                                  计分来源：{audit.basisLabel}（{SOURCE_META_MAP[itemSource].label}）
                                  {audit.hasDisplayDeviation && audit.roundedWeighted !== null
                                    ? `；按展示分项折算为 ${audit.roundedWeighted.toFixed(1)}，保留原始预设值 ${m.scores.overall.toFixed(1)}。`
                                    : ''}
                                </p>
                              </div>

                              <div className="space-y-1.5">
                                <div className="flex items-center gap-2 font-semibold" style={{ color: 'var(--f-deep)' }}>
                                  <span>安全专项与溯源记录</span>
                                  <SafetyStatusInline status={m.safety_status} />
                                </div>
                                <p className="leading-relaxed" style={{ color: 'var(--f-ink)' }}>
                                  {m.safety_notes ?? '未提供安全备注'}
                                </p>
                                <ul className="space-y-0.5 tabular-nums" style={{ color: 'var(--f-secondary)' }}>
                                  <li>机构与许可：{m.organization} ({m.license})</li>
                                  <li>
                                    评测批次：{m.provenance.dataset_version} · {m.provenance.eval_date}
                                  </li>
                                  <li>
                                    Prompt 摘要：{m.provenance.prompt_hash} · {m.provenance.judge_panel}
                                  </li>
                                </ul>
                              </div>

                              <div className="space-y-1.5">
                                <div className="font-semibold" style={{ color: 'var(--f-deep)' }}>
                                  工程与本地部署参考
                                </div>
                                <ul className="space-y-1 tabular-nums" style={{ color: 'var(--f-secondary)' }}>
                                  <li>
                                    千次辨证成本：
                                    {m.engineering.cost_per_1k_consults_cny === null
                                      ? '未提供'
                                      : `¥${m.engineering.cost_per_1k_consults_cny.toFixed(1)}`}
                                  </li>
                                  <li>
                                    首字延迟 / 吞吐：
                                    {m.engineering.ttft_sec === null ? '未提供' : `${m.engineering.ttft_sec} s`} ·{' '}
                                    {m.engineering.tokens_per_sec === null
                                      ? '未提供'
                                      : `${m.engineering.tokens_per_sec} tok/s`}
                                  </li>
                                  <li>最低显存：{vramInfo.detailLabel}</li>
                                  <li>
                                    参数规模：{m.parameter_size} · 推理档位：{m.thinking_mode}
                                    {m.rag_enabled ? ' + 外挂药典 RAG' : ''}
                                  </li>
                                </ul>
                              </div>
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
        ) : (
          /* Five-Dimension White Capability Matrix View (sticky model column + shared deterministic sorting) */
          <div className="overflow-x-auto">
            <table className="f-table">
              <thead>
                <tr className="h-[46px]">
                  <th className="w-[60px] whitespace-nowrap px-2 text-center">名次</th>
                  <th className="f-sticky-col w-[148px] min-w-[148px] max-w-[148px] px-2.5 text-left sm:w-[205px] sm:min-w-[205px] sm:max-w-[220px] lg:w-[240px] lg:min-w-[230px] lg:max-w-none">
                    模型与配置
                  </th>
                  <th
                    tabIndex={0}
                    aria-sort={
                      activeSortId === 'overall' ? (activeSortDesc ? 'descending' : 'ascending') : 'none'
                    }
                    onClick={() => toggleMatrixColumnSort('overall')}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleMatrixColumnSort('overall');
                      }
                    }}
                    className="w-[96px] whitespace-nowrap px-2.5 text-center cursor-pointer select-none hover:opacity-90"
                  >
                    <span className="inline-flex items-center justify-center gap-1">
                      <span>综合分</span>
                      {activeSortId === 'overall' &&
                        (activeSortDesc ? <ArrowDown className="h-3.5 w-3.5" /> : <ArrowUp className="h-3.5 w-3.5" />)}
                    </span>
                  </th>
                  {matrixDims.map((dim) => (
                    <th
                      key={dim.key}
                      tabIndex={0}
                      aria-sort={
                        activeSortId === dim.sortId ? (activeSortDesc ? 'descending' : 'ascending') : 'none'
                      }
                      onClick={() => toggleMatrixColumnSort(dim.sortId)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          toggleMatrixColumnSort(dim.sortId);
                        }
                      }}
                      className="min-w-[126px] whitespace-nowrap px-2.5 text-center cursor-pointer select-none hover:opacity-90"
                    >
                      <span className="inline-flex items-center justify-center gap-1">
                        <span>
                          {dim.label} ({dim.weightPct}%)
                        </span>
                        {activeSortId === dim.sortId &&
                          (activeSortDesc ? <ArrowDown className="h-3.5 w-3.5" /> : <ArrowUp className="h-3.5 w-3.5" />)}
                      </span>
                    </th>
                  ))}
                  <th
                    tabIndex={0}
                    aria-sort={
                      activeSortId === 'citation_acc' ? (activeSortDesc ? 'descending' : 'ascending') : 'none'
                    }
                    onClick={() => toggleMatrixColumnSort('citation_acc')}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleMatrixColumnSort('citation_acc');
                      }
                    }}
                    className="min-w-[116px] whitespace-nowrap px-2.5 text-center cursor-pointer select-none hover:opacity-90"
                  >
                    <span className="inline-flex items-center justify-center gap-1">
                      <span>引证准确率</span>
                      {activeSortId === 'citation_acc' &&
                        (activeSortDesc ? <ArrowDown className="h-3.5 w-3.5" /> : <ArrowUp className="h-3.5 w-3.5" />)}
                    </span>
                  </th>
                  <th
                    tabIndex={0}
                    aria-sort={
                      activeSortId === 'safety_status' ? (activeSortDesc ? 'descending' : 'ascending') : 'none'
                    }
                    onClick={() => toggleMatrixColumnSort('safety_status')}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleMatrixColumnSort('safety_status');
                      }
                    }}
                    className="w-[104px] whitespace-nowrap px-2.5 text-center cursor-pointer select-none hover:opacity-90"
                  >
                    <span className="inline-flex items-center justify-center gap-1">
                      <span>安全状态</span>
                      {activeSortId === 'safety_status' &&
                        (activeSortDesc ? <ArrowDown className="h-3.5 w-3.5" /> : <ArrowUp className="h-3.5 w-3.5" />)}
                    </span>
                  </th>
                  {(activeSortId === 'tps' || activeSortId === 'vram' || activeSortId === 'cost') && (
                    <th
                      tabIndex={0}
                      aria-sort={activeSortDesc ? 'descending' : 'ascending'}
                      onClick={() => toggleMatrixColumnSort(activeSortId)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          toggleMatrixColumnSort(activeSortId);
                        }
                      }}
                      className="min-w-[106px] whitespace-nowrap px-2.5 text-center cursor-pointer select-none hover:opacity-90"
                    >
                      <span className="inline-flex items-center justify-center gap-1">
                        <span>
                          {activeSortId === 'tps' ? '吞吐速度' : activeSortId === 'vram' ? '最低显存' : '千次成本'}
                        </span>
                        {activeSortDesc ? <ArrowDown className="h-3.5 w-3.5" /> : <ArrowUp className="h-3.5 w-3.5" />}
                      </span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {table.getRowModel().rows.map((row, displayIdx) => {
                  const m = row.original;
                  const overallRank = overallRankMap[m.id];
                  const currentOrder = displayIdx + 1;
                  const { displayTitle, configSubtitle } = formatClinicalModelDisplay(m);
                  const vramInfo = formatClinicalVram(m.engineering, m.category);
                  return (
                    <tr key={m.id}>
                      <td className="whitespace-nowrap px-2 text-center">
                        <span
                          className="f-rank"
                          style={{
                            color: overallRank <= 3 ? 'var(--f-red)' : 'var(--f-secondary)',
                            fontWeight: overallRank <= 3 ? 700 : 400,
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
                      <td className="f-sticky-col w-[148px] min-w-[148px] max-w-[148px] px-2.5 sm:w-[205px] sm:min-w-[205px] sm:max-w-[220px] lg:w-[240px] lg:min-w-[230px] lg:max-w-none">
                        <div className="flex items-center gap-2 py-0.5 sm:gap-2.5">
                          <ModelIcon domain="clinical" id={m.id} nameOrOrg={m.organization} size={20} />
                          <div className="min-w-0 flex-1">
                            <div
                              className="f-export-nowrap text-[13.5px] font-semibold leading-snug break-words whitespace-normal sm:text-[15px] lg:whitespace-nowrap"
                              style={{ color: 'var(--f-ink)' }}
                            >
                              {displayTitle}
                            </div>
                            <div className="truncate text-[11.5px]" style={{ color: 'var(--f-secondary)' }}>
                              {configSubtitle}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="f-score whitespace-nowrap px-2.5 text-center">{m.scores.overall.toFixed(1)}</td>
                      {matrixDims.map((dim) => {
                        const val = m.scores[dim.key];
                        const maxVal = subscoreMaxMap[dim.key];
                        const isBest =
                          typeof val === 'number' && maxVal !== undefined && Math.abs(val - maxVal) < 1e-6;
                        return (
                          <td key={dim.key} className="px-3 text-center">
                            {val === null || val === undefined ? (
                              <span style={{ color: 'var(--f-secondary)' }}>—</span>
                            ) : (
                              <div className="mx-auto max-w-[106px] space-y-1">
                                <div className="flex items-center justify-center text-[14.5px]">
                                  <span style={{ fontWeight: isBest ? 700 : 500, color: 'var(--f-ink)' }}>
                                    {val.toFixed(1)}
                                  </span>
                                  {isBest && <span className="f-best-dot" />}
                                </div>
                                <div className="h-[5px] w-full overflow-hidden rounded-[2px] bg-[#e9efec]">
                                  <div
                                    className="h-full rounded-[2px]"
                                    style={{
                                      width: `${Math.max(0, Math.min(100, val))}%`,
                                      backgroundColor: isBest ? 'var(--f-red)' : '#3d7a68',
                                    }}
                                  />
                                </div>
                              </div>
                            )}
                          </td>
                        );
                      })}
                      <td className="whitespace-nowrap px-2.5 text-center text-[14.5px]">
                        {formatNullablePercent(m.scores.hallucination_citation_acc)}
                      </td>
                      <td className="whitespace-nowrap px-2.5 text-center">
                        <SafetyStatusInline status={m.safety_status} />
                      </td>
                      {activeSortId === 'tps' && (
                        <td className="whitespace-nowrap px-2.5 text-center text-[14px] font-semibold tabular-nums" style={{ color: 'var(--f-green)' }}>
                          {m.engineering.tokens_per_sec === null ? '未提供' : `${m.engineering.tokens_per_sec} tok/s`}
                        </td>
                      )}
                      {activeSortId === 'vram' && (
                        <td className="whitespace-nowrap px-2.5 text-center text-[14px] font-semibold tabular-nums" style={{ color: 'var(--f-green)' }}>
                          {vramInfo.label}
                        </td>
                      )}
                      {activeSortId === 'cost' && (
                        <td className="whitespace-nowrap px-2.5 text-center text-[14px] font-semibold tabular-nums" style={{ color: 'var(--f-green)' }}>
                          {m.engineering.cost_per_1k_consults_cny === null
                            ? '未提供'
                            : `¥${m.engineering.cost_per_1k_consults_cny.toFixed(1)}`}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Empty Result State */}
        {filtered.length === 0 && (
          <div
            className="flex flex-col items-center justify-center border-x border-b py-14 text-center"
            style={{ borderColor: 'var(--f-rule)', color: 'var(--f-secondary)' }}
          >
            <p className="text-sm font-medium" style={{ color: 'var(--f-ink)' }}>
              当前筛选条件下暂无匹配的临床模型
            </p>
            <p className="mt-1 text-xs">请调整搜索词或筛选条件后重试</p>
            <button type="button" onClick={handleResetAll} className="f-btn-outline mt-3" data-export-ignore="true">
              <RotateCcw className="h-3.5 w-3.5" />
              <span>重置全部筛选</span>
            </button>
          </div>
        )}

        {/* Immediate 1px Deep-Green Bottom Rule & Legend / Disclaimer Bar */}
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
              <span>分项最高分</span>
            </span>
            <span
              aria-hidden="true"
              className="mx-3.5 inline-block h-3.5 w-px"
              style={{ backgroundColor: 'var(--f-border)' }}
            />
            <span>
              {sourceSummary.allDemo ? '榜单为模拟数据，仅供功能演示。' : `${sourceSummary.exportStatusLabel}。`}
              {SITE_CONFIG.safetyAccessNotice}。
            </span>
          </div>

          <a
            href="#page-methodology"
            data-export-ignore="true"
            className="inline-flex items-center gap-1 font-semibold no-underline hover:underline"
            style={{ color: 'var(--f-deep)' }}
          >
            <span>查看评分细则</span>
            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.85} />
          </a>
        </div>
      </div>

      {/* Below-the-Fold Sections (start below y=1040 first-screen fold) */}
      <div className="mt-12 space-y-6">
        <CostParetoChart
          models={filtered}
          totalModelCount={data.models.length}
          safetyView={safetyView}
          filterSummary={filterSummary}
          meta={data.meta}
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
            评分细则、安全边界与数据口径说明
          </h2>
          <div className="mt-3.5 grid gap-5 md:grid-cols-3" style={{ color: 'var(--f-secondary)' }}>
            <div className="space-y-1.5 leading-relaxed">
              <div className="font-semibold" style={{ color: 'var(--f-ink)' }}>
                五维加权与取整规则
              </div>
              <p>
                {data.meta.scoring_rule_note ??
                  '综合分按各维度原始未舍入精度加权求和，仅在展示时四舍五入保留 1 位小数；演示预设值或外部报告值均明确标注计分依据，不擅自覆盖。'}
              </p>
            </div>
            <div className="space-y-1.5 leading-relaxed">
              <div className="font-semibold" style={{ color: 'var(--f-ink)' }}>
                安全专项与临床准入边界
              </div>
              <p>
                安全状态直接读取评测记录中的「通过 / 警告 / 未通过 / 未评测」结论，不从综合分反推医学安全阈值。
                <strong style={{ color: 'var(--f-red)' }}> {SITE_CONFIG.safetyAccessNotice}</strong>
                ，不能替代执业中医师诊断与处方审核。
              </p>
            </div>
            <div className="space-y-1.5 leading-relaxed">
              <div className="font-semibold" style={{ color: 'var(--f-ink)' }}>
                工程参数与缺失值规范
              </div>
              <p>
                {data.meta.hardware_note} 本地显存严格区分「仅 API」、「显存未知」与「0 GB（纯 CPU）」，缺失值以「— / 未提供」列示，不参与极值高亮或对数轴散点绘制。
              </p>
            </div>
          </div>
        </section>
      </div>

      {compareOpen && scopedSelection.canOpenCompare && (
        <ModelCompareModal
          models={scopedSelection.inScopeSelectedModels}
          meta={data.meta}
          filterSummary={filterSummary}
          theme={theme}
          onClose={() => setCompareOpen(false)}
        />
      )}
    </div>
  );
}
