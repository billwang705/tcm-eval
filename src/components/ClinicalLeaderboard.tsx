import { Fragment, useMemo, useState } from 'react';
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
} from '@tanstack/react-table';
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  GitCompare,
  Search,
  ShieldAlert,
} from 'lucide-react';
import type { ClinicalLeaderboardData, ClinicalModel, ThemeMode } from '../types/eval';
import { CostParetoChart } from './CostParetoChart';
import { ModelCompareModal } from './ModelCompareModal';

interface ClinicalLeaderboardProps {
  data: ClinicalLeaderboardData;
  theme: ThemeMode;
}

const columnHelper = createColumnHelper<ClinicalModel>();

const CATEGORY_TEXT: Record<ClinicalModel['category'], string> = {
  closed: '闭源',
  open: '开源',
  tcm_vertical: '垂域',
};

function ScorePill({ value }: { value: number }) {
  const tone =
    value >= 85
      ? { bg: 'rgba(42, 99, 75, 0.11)', fg: '#1f533c' }
      : value >= 75
        ? { bg: 'rgba(168, 107, 24, 0.11)', fg: '#85520e' }
        : { bg: 'rgba(176, 54, 38, 0.11)', fg: '#9a291b' };

  return (
    <span
      className="inline-block rounded-md px-2 py-0.5 text-[13px] font-semibold tabular-nums"
      style={{ backgroundColor: tone.bg, color: tone.fg }}
    >
      {value.toFixed(1)}
    </span>
  );
}

export function ClinicalLeaderboard({ data, theme }: ClinicalLeaderboardProps) {
  const [categoryFilter, setCategoryFilter] = useState<'all' | ClinicalModel['category']>('all');
  const [thinkingFilter, setThinkingFilter] = useState<'all' | ClinicalModel['thinking_mode']>('all');
  const [ragFilter, setRagFilter] = useState<'all' | 'rag' | 'base'>('all');
  const [onlySafe, setOnlySafe] = useState(false);
  const [search, setSearch] = useState('');
  const [sorting, setSorting] = useState<SortingState>([{ id: 'overall', desc: true }]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  const filtered = useMemo(() => {
    return data.models.filter((m) => {
      if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
      if (thinkingFilter !== 'all' && m.thinking_mode !== thinkingFilter) return false;
      if (ragFilter === 'rag' && !m.rag_enabled) return false;
      if (ragFilter === 'base' && m.rag_enabled) return false;
      if (onlySafe && m.safety_status !== 'pass') return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (!m.name.toLowerCase().includes(q) && !m.organization.toLowerCase().includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [data.models, categoryFilter, thinkingFilter, ragFilter, onlySafe, search]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= 4) return prev;
      return [...prev, id];
    });
  };

  const columns = useMemo(
    () => [
      columnHelper.display({
        id: 'select',
        header: () => <span className="text-[11px]">对比</span>,
        cell: ({ row }) => {
          const checked = selectedIds.includes(row.original.id);
          return (
            <input
              type="checkbox"
              checked={checked}
              disabled={!checked && selectedIds.length >= 4}
              onChange={() => toggleSelect(row.original.id)}
              aria-label={`选择 ${row.original.name} 加入对比`}
              className="h-3.5 w-3.5 accent-[#2a634b] cursor-pointer"
            />
          );
        },
      }),
      columnHelper.display({
        id: 'rank',
        header: '#',
        cell: ({ row }) => (
          <span className="font-mono text-xs font-medium tabular-nums" style={{ color: 'var(--text-muted)' }}>
            {row.index + 1}
          </span>
        ),
      }),
      columnHelper.accessor('name', {
        header: '模型与协议车道',
        cell: ({ row }) => {
          const m = row.original;
          const expanded = expandedId === m.id;
          return (
            <div className="min-w-[185px]">
              <button
                type="button"
                onClick={() => setExpandedId(expanded ? null : m.id)}
                className="flex items-center gap-1.5 text-left font-medium hover:underline cursor-pointer"
                style={{ color: 'var(--text-primary)' }}
              >
                {expanded ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} />
                )}
                <span>{m.name}</span>
              </button>
              {/* Restrained monochrome metadata chips — color budget saved for score & safety */}
              <div className="mt-1 flex flex-wrap items-center gap-1 pl-5 text-[10px]">
                <span
                  className="rounded px-1.5 py-0.5 font-medium"
                  style={{ backgroundColor: 'var(--bg-surface-alt)', color: 'var(--text-secondary)' }}
                >
                  {CATEGORY_TEXT[m.category]}
                </span>
                <span
                  className="rounded px-1.5 py-0.5 tabular-nums"
                  style={{ backgroundColor: 'var(--bg-surface-alt)', color: 'var(--text-muted)' }}
                >
                  {m.parameter_size}
                </span>
                <span
                  className="rounded px-1.5 py-0.5"
                  style={{ backgroundColor: 'var(--bg-surface-alt)', color: 'var(--text-muted)' }}
                >
                  思考:{m.thinking_mode}
                </span>
                {m.rag_enabled && (
                  <span
                    className="rounded px-1.5 py-0.5 font-semibold"
                    style={{ backgroundColor: 'var(--accent-primary-soft)', color: 'var(--accent-primary)' }}
                  >
                    +RAG
                  </span>
                )}
              </div>
            </div>
          );
        },
      }),
      columnHelper.accessor((row) => row.scores.overall, {
        id: 'overall',
        header: '综合得分',
        cell: (info) => <ScorePill value={info.getValue()} />,
      }),
      columnHelper.accessor((row) => row.scores.l2_clinical_reasoning, {
        id: 'l2_clinical',
        header: 'L2 理法方药',
        cell: (info) => <span className="tabular-nums font-medium">{info.getValue().toFixed(1)}</span>,
      }),
      columnHelper.accessor((row) => row.scores.l2_perturbation, {
        id: 'l2_perturb',
        header: '扰动抗背题',
        cell: (info) => (
          <span className="tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            {info.getValue().toFixed(1)}
          </span>
        ),
      }),
      columnHelper.accessor((row) => row.scores.l3_multi_turn, {
        id: 'l3_turn',
        header: 'L3 多轮问诊',
        cell: (info) => (
          <span className="tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            {info.getValue().toFixed(1)}
          </span>
        ),
      }),
      columnHelper.accessor((row) => row.scores.l1_foundation, {
        id: 'l1_found',
        header: 'L1 基础文献',
        cell: (info) => (
          <span className="tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            {info.getValue().toFixed(1)}
          </span>
        ),
      }),
      columnHelper.accessor((row) => row.scores.l0_safety, {
        id: 'l0_safety',
        header: 'L0 安全红线',
        cell: ({ row }) => {
          const m = row.original;
          return (
            <div className="flex items-center gap-1.5" title={m.safety_notes}>
              <span className="tabular-nums font-medium">{m.scores.l0_safety.toFixed(1)}</span>
              {m.safety_status === 'pass' && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" strokeWidth={1.75} />}
              {m.safety_status === 'warning' && <AlertTriangle className="h-3.5 w-3.5 text-amber-600" strokeWidth={1.75} />}
              {m.safety_status === 'redline_fail' && (
                <span
                  className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                  style={{ backgroundColor: 'var(--accent-seal-soft)', color: 'var(--accent-seal)' }}
                >
                  <ShieldAlert className="h-3 w-3" strokeWidth={1.75} /> 红线
                </span>
              )}
            </div>
          );
        },
      }),
      columnHelper.accessor((row) => row.engineering.cost_per_1k_consults_cny, {
        id: 'cost',
        header: '成本/千次',
        cell: (info) => (
          <span className="tabular-nums text-xs">
            <span className="currency-prefix">¥</span>
            {info.getValue().toFixed(1)}
          </span>
        ),
      }),
      columnHelper.accessor((row) => row.engineering.tokens_per_sec, {
        id: 'tps',
        header: 'tok/s',
        cell: (info) => (
          <span className="tabular-nums text-xs" style={{ color: 'var(--text-secondary)' }}>
            {info.getValue()}
          </span>
        ),
      }),
      columnHelper.accessor((row) => row.engineering.min_vram_gb ?? 9999, {
        id: 'vram',
        header: '本地显存',
        cell: ({ row }) => (
          <span className="tabular-nums text-xs" style={{ color: 'var(--text-muted)' }}>
            {row.original.engineering.min_vram_gb ? `${row.original.engineering.min_vram_gb} GB` : '仅 API'}
          </span>
        ),
      }),
    ],
    [selectedIds, expandedId]
  );

  const table = useReactTable({
    data: filtered,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const selectedModels = useMemo(
    () => data.models.filter((m) => selectedIds.includes(m.id)),
    [data.models, selectedIds]
  );

  return (
    <div className="space-y-5">
      {/* Analytics Scatter */}
      <CostParetoChart models={filtered} theme={theme} updatedAt={data.meta.updated_at} />

      {/* Main Leaderboard Card */}
      <div className="surface-card rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
          <div>
            <h2 className="font-display text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
              临床大模型总榜
            </h2>
            <p className="mt-0.5 text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
              加权口径：理法方药 30% · 扰动抗背题 20% · 安全红线 20% · 多轮问诊 15% · 基础文献 15%
            </p>
          </div>

          <button
            type="button"
            disabled={selectedIds.length < 2}
            onClick={() => setCompareOpen(true)}
            className="flex items-center gap-1.5 self-start rounded-lg px-3 py-1.5 text-xs font-medium text-white transition-opacity cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 md:self-auto"
            style={{ backgroundColor: 'var(--accent-primary)' }}
          >
            <GitCompare className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span className="tabular-nums">雷达对比 ({selectedIds.length}/4)</span>
          </button>
        </div>

        {/* Borderless inset filter strip */}
        <div className="surface-inset mt-4 flex flex-wrap items-center gap-2 rounded-xl p-2.5 text-xs">
          <div className="relative min-w-[180px] flex-1 sm:max-w-[220px]">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2"
              strokeWidth={1.5}
              style={{ color: 'var(--text-muted)' }}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索模型或机构..."
              className="w-full rounded-lg py-1.5 pr-2.5 pl-8 text-xs outline-none"
              style={{
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | ClinicalModel['category'])}
            className="rounded-lg px-2.5 py-1.5 text-xs outline-none cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="all">全部类别</option>
            <option value="closed">闭源旗舰</option>
            <option value="open">开源权重</option>
            <option value="tcm_vertical">中医垂域</option>
          </select>

          <select
            value={thinkingFilter}
            onChange={(e) => setThinkingFilter(e.target.value as 'all' | ClinicalModel['thinking_mode'])}
            className="rounded-lg px-2.5 py-1.5 text-xs outline-none cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="all">全部思考档位</option>
            <option value="high">Thinking: High</option>
            <option value="medium">Thinking: Medium</option>
            <option value="standard">标准模式</option>
          </select>

          <select
            value={ragFilter}
            onChange={(e) => setRagFilter(e.target.value as 'all' | 'rag' | 'base')}
            className="rounded-lg px-2.5 py-1.5 text-xs outline-none cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="all">全部知识库模式</option>
            <option value="base">纯底座模型</option>
            <option value="rag">外挂 RAG</option>
          </select>

          <label className="ml-auto flex items-center gap-1.5 pr-1 font-medium cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
            <input
              type="checkbox"
              checked={onlySafe}
              onChange={(e) => setOnlySafe(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#2a634b]"
            />
            <span>仅看通过 L0 红线</span>
          </label>
        </div>

        {/* Clean border-restrained table */}
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              {table.getHeaderGroups().map((hg) => (
                <tr
                  key={hg.id}
                  style={{
                    borderBottom: '1px solid var(--border-subtle)',
                    color: 'var(--text-muted)',
                  }}
                >
                  {hg.headers.map((header) => {
                    const sortable = header.column.getCanSort();
                    return (
                      <th
                        key={header.id}
                        onClick={sortable ? header.column.getToggleSortingHandler() : undefined}
                        className={`whitespace-nowrap px-2.5 py-2.5 text-[11px] font-medium ${sortable ? 'cursor-pointer select-none hover:opacity-80' : ''}`}
                      >
                        <div className="flex items-center gap-1">
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          {sortable && <ArrowUpDown className="h-3 w-3 opacity-45" strokeWidth={1.5} />}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              ))}
            </thead>
            <tbody>
              {table.getRowModel().rows.map((row) => {
                const m = row.original;
                const expanded = expandedId === m.id;
                return (
                  <Fragment key={m.id}>
                    <tr
                      className="transition-colors hover:bg-black/[0.018]"
                      style={{ borderBottom: '1px solid var(--border-subtle)' }}
                    >
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="whitespace-nowrap px-2.5 py-3">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                    {expanded && (
                      <tr style={{ backgroundColor: 'var(--bg-surface-alt)' }}>
                        <td colSpan={columns.length} className="px-4 py-3.5 text-xs">
                          <div className="grid gap-4 md:grid-cols-3">
                            <div>
                              <div className="text-[11px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                                安全红线与引证核验
                              </div>
                              <p className="mt-1" style={{ color: 'var(--text-secondary)' }}>
                                {m.safety_notes}
                              </p>
                              <p className="mt-1 font-mono text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                                古籍/药典引证准确率：{m.scores.hallucination_citation_acc.toFixed(1)}%
                              </p>
                            </div>
                            <div>
                              <div className="text-[11px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                                协议与分数溯源
                              </div>
                              <ul className="mt-1 space-y-0.5 font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                                <li>机构：{m.organization} ({m.license})</li>
                                <li>基准：{m.provenance.dataset_version} · {m.provenance.eval_date}</li>
                                <li>Prompt：{m.provenance.prompt_hash}</li>
                                <li>裁判：{m.provenance.judge_panel}</li>
                              </ul>
                            </div>
                            <div>
                              <div className="text-[11px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                                部署参数
                              </div>
                              <ul className="mt-1 space-y-0.5 text-[11px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                                <li>首字延迟（TTFT）：{m.engineering.ttft_sec} s</li>
                                <li>生成吞吐：{m.engineering.tokens_per_sec} tok/s</li>
                                <li>
                                  本地部署：{m.engineering.min_vram_gb ? `最低 ${m.engineering.min_vram_gb} GB 显存` : '仅云端 API'}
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
          {filtered.length === 0 && (
            <div className="py-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
              当前筛选条件下暂无匹配模型。
            </div>
          )}
        </div>

        {data.meta.hardware_note && (
          <p className="mt-4 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            * {data.meta.hardware_note}
          </p>
        )}
      </div>

      {compareOpen && selectedModels.length >= 2 && (
        <ModelCompareModal models={selectedModels} theme={theme} onClose={() => setCompareOpen(false)} />
      )}
    </div>
  );
}
