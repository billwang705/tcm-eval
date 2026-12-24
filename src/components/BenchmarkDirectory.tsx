import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { SITE_CONFIG } from '../config/site';
import type { BenchmarkDirectoryData, BenchmarkEntry } from '../types/eval';
import {
  formatBenchmarkEvalStatus,
  sanitizeBenchmarkAdaptiveCopy,
  sanitizeBenchmarkFactualNote,
} from '../utils/formatters';
import { FSelect } from './FSelect';

interface BenchmarkDirectoryProps {
  data: BenchmarkDirectoryData;
}

type ScopeView = 'all' | 'self_built' | 'external';
type TrackFilter = 'all' | BenchmarkEntry['track'];

const TRACK_LABELS: Record<BenchmarkEntry['track'], string> = {
  clinical_llm: '临床推理',
  safety: '安全专项',
  ocr_vision: '古籍/处方 OCR',
  rag_retrieval: 'RAG 检索',
  open_anchor: '外部基准/框架',
};

function isSelfBuiltBenchmark(b: BenchmarkEntry): boolean {
  return b.scale_nature === 'planned_catalog' || b.scale_nature === 'measured_active';
}

/**
 * Extracts a clean Chinese title and secondary identifier from `BenchmarkEntry`
 * dynamically without hardcoding entry IDs or counts.
 */
function parseBenchmarkTitles(b: BenchmarkEntry): {
  listTitle: string;
  listSub: string;
  detailTitle: string;
} {
  // Pattern 1: "TCM-Clinical-Rubric（理法方药临床闭环基准）"
  const parenMatch = /^([A-Za-z0-9./\s_-]+)（(.+?)）$/.exec(b.name.trim());
  if (parenMatch) {
    const code = parenMatch[1].trim();
    const cnFull = parenMatch[2].trim();
    const cnList = cnFull
      .replace(/^开源中医基准外部参考$/, '中医基础认知任务')
      .replace(/外部参考$/, '')
      .replace(/基准$/, '')
      .replace(/抗背题集$/, '')
      .replace(/^临床四诊/, '四诊')
      .replace(/^中医古籍/, '古籍')
      .replace(/分型OCR$/i, '识别');
    return {
      listTitle: cnList || cnFull,
      listSub: code,
      detailTitle: cnFull,
    };
  }

  // Pattern 2: "行业评估维度参考：《中医药大模型评估方法》能力域框架映射"
  const bookMatch = /《(.+?)》/.exec(b.name);
  if (bookMatch) {
    return {
      listTitle: bookMatch[1].trim(),
      listSub: b.short_name || b.origin,
      detailTitle: b.name,
    };
  }

  return {
    listTitle: b.name,
    listSub: b.short_name || b.id,
    detailTitle: b.name,
  };
}

function formatCompactSourceLabel(b: BenchmarkEntry): { label: string; tooltip: string } {
  const raw = b.source_label ?? '查看核验来源';
  const pathMatch = /[（(](datasets\/[^）)]+)[）)]/.exec(b.evaluated_note ?? '');
  const sampleCountMatch = /公开.*?(\d+\s*[例份条组])/.exec(b.evaluated_note ?? '') || /\((\d+\s*例)\)/.exec(raw);
  const label = sampleCountMatch && raw.includes('公开') ? `公开样例 ${sampleCountMatch[1]}` : raw;
  const tooltip = pathMatch ? `${raw} · 仓库路径：${pathMatch[1]}` : raw;
  return { label, tooltip };
}

function buildCompactVisibleBenchmarkNote(b: BenchmarkEntry): string {
  const factual = sanitizeBenchmarkFactualNote(b.evaluated_note);
  // Strip raw parenthetical repository file paths when already carried by the top-right source link
  const cleanedFactual = b.source_url
    ? factual.replace(/\s*[（(]datasets\/[^）)]+[）)]/g, '').trim()
    : factual.trim();
  const parts = [cleanedFactual, b.secondary_scale?.trim() ?? ''].filter(Boolean);
  return parts.join('；');
}

export function BenchmarkDirectory({ data }: BenchmarkDirectoryProps) {
  const [scopeView, setScopeView] = useState<ScopeView>('all');
  const [trackFilter, setTrackFilter] = useState<TrackFilter>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>(data.benchmarks[0]?.id ?? '');
  const [showProtocolDetail, setShowProtocolDetail] = useState(false);
  const [protocolModalOpen, setProtocolModalOpen] = useState(false);
  const directoryListRef = useRef<HTMLDivElement>(null);
  const detailPaneRef = useRef<HTMLDivElement>(null);

  // Close protocol index modal on Esc
  useEffect(() => {
    if (!protocolModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProtocolModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [protocolModalOpen]);

  // Base entries matching track + search (drives dynamic counts on the 3 left scope tabs)
  const baseMatching = useMemo(() => {
    return data.benchmarks.filter((b) => {
      if (trackFilter !== 'all' && b.track !== trackFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hit =
          b.name.toLowerCase().includes(q) ||
          b.short_name.toLowerCase().includes(q) ||
          b.id.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [data.benchmarks, trackFilter, search]);

  const selfBuiltInBase = useMemo(
    () => baseMatching.filter((b) => isSelfBuiltBenchmark(b)),
    [baseMatching]
  );
  const externalInBase = useMemo(
    () => baseMatching.filter((b) => !isSelfBuiltBenchmark(b)),
    [baseMatching]
  );

  const hasAnySelfMeasured = useMemo(
    () => data.benchmarks.some((b) => isSelfBuiltBenchmark(b) && formatBenchmarkEvalStatus(b).isMeasured),
    [data.benchmarks]
  );

  const filtered = useMemo(() => {
    if (scopeView === 'self_built') return selfBuiltInBase;
    if (scopeView === 'external') return externalInBase;
    return baseMatching;
  }, [baseMatching, selfBuiltInBase, externalInBase, scopeView]);

  const filteredSelfBuilt = useMemo(
    () => filtered.filter((b) => isSelfBuiltBenchmark(b)),
    [filtered]
  );
  const filteredExternal = useMemo(
    () => filtered.filter((b) => !isSelfBuiltBenchmark(b)),
    [filtered]
  );

  // If current selection is filtered out, switch to first visible entry; if 0 results, clear detail
  const selected = useMemo(() => {
    if (filtered.length === 0) return null;
    return filtered.find((b) => b.id === selectedId) ?? filtered[0];
  }, [filtered, selectedId]);

  useEffect(() => {
    if (selected && selected.id !== selectedId) {
      setSelectedId(selected.id);
    }
  }, [selected, selectedId]);

  const selectedEvalStatus = selected ? formatBenchmarkEvalStatus(selected) : null;
  const selectedTitles = selected ? parseBenchmarkTitles(selected) : null;

  const hasActiveFilters = scopeView !== 'all' || trackFilter !== 'all' || search.trim().length > 0;

  const handleReset = () => {
    setScopeView('all');
    setTrackFilter('all');
    setSearch('');
  };

  // Real JSON export of currently filtered benchmarks
  const handleExportDirectory = () => {
    if (filtered.length === 0) return;
    const payload = {
      exported_from: `${SITE_CONFIG.brandZh} · ${SITE_CONFIG.brandEn}`,
      scope_view: scopeView,
      track_filter: trackFilter,
      search_query: search.trim() || null,
      meta: data.meta,
      count: filtered.length,
      benchmarks: filtered,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tcm-eval-benchmarks-${scopeView}-${data.meta.updated_at}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Check whether subtasks share a comparable numeric total in the same unit
  const subtaskComparison = useMemo(() => {
    if (!selected || selected.subtasks.length === 0) {
      return { canShowBar: false, sum: 0 };
    }
    const allNumeric = selected.subtasks.every(
      (st) => typeof st.count === 'number' && Number.isFinite(st.count) && st.count >= 0
    );
    if (!allNumeric) return { canShowBar: false, sum: 0 };
    const sum = selected.subtasks.reduce((acc, st) => acc + (st.count ?? 0), 0);
    const canShowBar = sum > 0 && Math.abs(sum - selected.total_samples) < 1e-6;
    return { canShowBar, sum };
  }, [selected]);

  const renderDirectoryRow = (b: BenchmarkEntry) => {
    const active = selected?.id === b.id;
    const evalSt = formatBenchmarkEvalStatus(b);
    const titles = parseBenchmarkTitles(b);

    return (
      <button
        key={b.id}
        type="button"
        onClick={() => {
          setSelectedId(b.id);
          if (typeof window !== 'undefined' && window.innerWidth < 1024) {
            window.requestAnimationFrame(() => {
              detailPaneRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            });
          }
        }}
        aria-current={active ? 'true' : undefined}
        className="relative flex w-full items-center justify-between gap-3 border-0 border-b px-5 py-3.5 text-left transition-colors cursor-pointer"
        style={{
          backgroundColor: active ? 'var(--f-wash-active)' : 'var(--f-surface)',
          borderBottomColor: 'var(--f-rule)',
        }}
      >
        {active && (
          <span
            aria-hidden="true"
            className="absolute top-0 bottom-0 left-0 w-[3px]"
            style={{ backgroundColor: 'var(--f-green)' }}
          />
        )}
        <div className="min-w-0 flex-1">
          <div
            className="truncate text-[15.5px] leading-snug"
            style={{
              color: active ? 'var(--f-deep)' : 'var(--f-ink)',
              fontWeight: active ? 700 : 600,
            }}
          >
            {titles.listTitle}
          </div>
          <div className="mt-0.5 truncate text-[12.5px]" style={{ color: 'var(--f-secondary)' }}>
            {titles.listSub}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 text-right tabular-nums">
          <div>
            <div
              className="text-[13.5px]"
              style={{
                color: active ? 'var(--f-deep)' : 'var(--f-ink)',
                fontWeight: active ? 700 : 500,
              }}
            >
              {b.total_samples.toLocaleString()} {evalSt.unit}
            </div>
            {evalSt.kind !== 'zero' ? (
              <div
                className="mt-0.5 text-[11.5px]"
                style={{
                  color: evalSt.kind === 'positive' ? 'var(--f-green)' : 'var(--f-secondary)',
                  fontWeight: evalSt.kind === 'positive' ? 600 : 400,
                }}
              >
                {evalSt.listBadgeText}
              </div>
            ) : (
              <span className="sr-only">{evalSt.listBadgeText}</span>
            )}
          </div>
          {active && (
            <ChevronRight className="h-4 w-4 shrink-0" strokeWidth={1.85} style={{ color: 'var(--f-green)' }} />
          )}
        </div>
      </button>
    );
  };

  return (
    <div>
      {/* Toolbar (y = 252..325 on 1440px desktop) */}
      <div className="f-toolbar">
        {/* Left Scope View Tabs */}
        <div role="tablist" aria-label="基准来源分类视图" className="flex flex-wrap items-center gap-7">
          <button
            type="button"
            role="tab"
            aria-selected={scopeView === 'all'}
            data-active={scopeView === 'all'}
            onClick={() => setScopeView('all')}
            className="f-view-tab tabular-nums"
          >
            <span>全部基准</span>
            <span className="text-[14px] font-normal" style={{ color: 'var(--f-secondary)' }}>
              {baseMatching.length}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scopeView === 'self_built'}
            data-active={scopeView === 'self_built'}
            onClick={() => setScopeView('self_built')}
            className="f-view-tab tabular-nums"
          >
            <span>{hasAnySelfMeasured ? '自建基准' : '自建规划'}</span>
            <span className="text-[14px] font-normal" style={{ color: 'var(--f-secondary)' }}>
              {selfBuiltInBase.length}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scopeView === 'external'}
            data-active={scopeView === 'external'}
            onClick={() => setScopeView('external')}
            className="f-view-tab tabular-nums"
          >
            <span>外部参考</span>
            <span className="text-[14px] font-normal" style={{ color: 'var(--f-secondary)' }}>
              {externalInBase.length}
            </span>
          </button>
        </div>

        {/* Middle Search & Track Select + Right Protocol Index & Export */}
        <div className="flex w-full flex-wrap items-center justify-start gap-x-3 gap-y-2 md:w-auto md:flex-1 md:justify-end md:gap-x-4 md:gap-y-2.5">
          <div
            className="relative flex min-h-[44px] w-full items-center border-b pb-1 sm:w-[196px] md:min-h-0"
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
              placeholder="搜索基准名称或编号"
              aria-label="搜索基准名称、简称或编号"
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
            value={trackFilter}
            onChange={(e) => setTrackFilter(e.target.value as TrackFilter)}
            ariaLabel="按评测方向筛选"
            active={trackFilter !== 'all'}
            options={[
              { value: 'all', label: '评测方向' },
              { value: 'clinical_llm', label: '临床推理' },
              { value: 'safety', label: '安全专项' },
              { value: 'ocr_vision', label: '古籍/处方 OCR' },
              { value: 'rag_retrieval', label: 'RAG 检索' },
              { value: 'open_anchor', label: '外部基准/框架' },
            ]}
          />

          {hasActiveFilters && (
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

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={filtered.length === 0}
              onClick={() => setProtocolModalOpen(true)}
              className="f-btn-primary"
            >
              <BookOpen className="h-4 w-4" strokeWidth={1.75} />
              <span>协议索引</span>
            </button>

            <button
              type="button"
              disabled={filtered.length === 0}
              onClick={handleExportDirectory}
              title={filtered.length === 0 ? '当前筛选无匹配基准，无法导出' : '导出当前筛选范围内的基准目录 JSON'}
              className="f-btn-outline"
            >
              <Download className="h-4 w-4" strokeWidth={1.75} />
              <span>导出目录</span>
            </button>
          </div>
        </div>
      </div>

      {/* Master-Detail Split Frame (left 428px, divider at x=492 on 1440px desktop) */}
      <div style={{ backgroundColor: 'var(--f-surface)' }}>
        {/* Shared 46px Dark Green Header Bar */}
        <div
          className="grid min-h-[46px] items-center text-[13.5px] font-semibold text-white lg:grid-cols-[428px_1fr]"
          style={{ backgroundColor: 'var(--f-green)' }}
        >
          <div
            className="flex h-full items-center justify-between px-5 py-2.5 lg:border-r"
            style={{ borderColor: 'rgba(255, 255, 255, 0.22)' }}
          >
            <span>基准名称</span>
            <span>规模</span>
          </div>
          <div className="hidden h-full items-center justify-between px-7 py-2.5 lg:flex">
            <span>基准详情</span>
            {selected && (
              <span className="font-normal opacity-90 tabular-nums">
                版本 {selected.version}
              </span>
            )}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div
            className="flex flex-col items-center justify-center border-x border-b py-16 text-center"
            style={{ borderColor: 'var(--f-rule)', color: 'var(--f-secondary)' }}
          >
            <p className="text-sm font-medium" style={{ color: 'var(--f-ink)' }}>
              当前筛选条件下未找到匹配的评测基准
            </p>
            <p className="mt-1 text-xs">已清空详情面板，请重置筛选或更换关键词</p>
            <button type="button" onClick={handleReset} className="f-btn-outline mt-3">
              <RotateCcw className="h-3.5 w-3.5" />
              <span>重置筛选条件</span>
            </button>
          </div>
        ) : (
          <div className="grid lg:grid-cols-[428px_1fr]">
            {/* Left Directory List */}
            <div
              ref={directoryListRef}
              className="lg:border-r"
              style={{ borderColor: 'var(--f-border)' }}
            >
              {filteredSelfBuilt.map((b) => renderDirectoryRow(b))}

              {filteredExternal.length > 0 && (
                <>
                  <div
                    className="border-b px-5 py-2 text-[12.5px] font-semibold"
                    style={{
                      backgroundColor: 'var(--f-subtle-bg)',
                      borderBottomColor: 'var(--f-rule)',
                      color: 'var(--f-secondary)',
                    }}
                  >
                    外部参考
                  </div>
                  {filteredExternal.map((b) => renderDirectoryRow(b))}
                </>
              )}
            </div>

            {/* Right Selected Benchmark Detail */}
            {selected && selectedEvalStatus && selectedTitles && (
              <div ref={detailPaneRef} className="scroll-mt-3 px-5 py-5 sm:px-7 sm:py-6">
                {/* Mobile / Tablet Stacked Back-to-List Bar */}
                <div
                  className="mb-3 flex items-center justify-between border-b pb-2.5 text-xs lg:hidden"
                  style={{ borderColor: 'var(--f-rule)', color: 'var(--f-secondary)' }}
                >
                  <span>
                    基准详情（{filtered.findIndex((b) => b.id === selected.id) + 1} / {filtered.length}） · 版本 {selected.version}
                  </span>
                  <button
                    type="button"
                    onClick={() => directoryListRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                    className="inline-flex min-h-[36px] items-center gap-1 border-0 bg-transparent px-1.5 font-semibold cursor-pointer"
                    style={{ color: 'var(--f-green)' }}
                  >
                    <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.85} />
                    <span>返回目录列表</span>
                  </button>
                </div>

                {/* Title + Verified Sample / Source Link (carries file path in link & tooltip) */}
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <h2
                    className="font-display text-[22px] font-extrabold tracking-wide sm:text-[24px]"
                    style={{ color: 'var(--f-deep)' }}
                  >
                    {selectedTitles.detailTitle}
                  </h2>

                  {selected.source_url && selected.source_verified !== false ? (
                    (() => {
                      const srcInfo = formatCompactSourceLabel(selected);
                      return (
                        <a
                          href={selected.source_url}
                          target="_blank"
                          rel="noreferrer"
                          title={srcInfo.tooltip}
                          className="inline-flex items-center gap-1.5 text-[13.5px] font-medium no-underline hover:underline"
                          style={{ color: 'var(--f-ink)' }}
                        >
                          <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} style={{ color: 'var(--f-green)' }} />
                          <span>{srcInfo.label}</span>
                        </a>
                      );
                    })()
                  ) : (
                    <span className="text-[12.5px]" style={{ color: 'var(--f-secondary)' }}>
                      {selected.source_label ?? '公开原文链接待核验（暂不提供外链）'}
                    </span>
                  )}
                </div>

                {/* Summary */}
                <p className="mt-2 text-[14.5px] leading-relaxed" style={{ color: 'var(--f-ink)' }}>
                  {selected.summary}
                </p>

                {/* Single Unified Scale, Four-State Evaluated Status, Split, Origin, License & Date Bar */}
                <div
                  className="mt-3.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-[13px] tabular-nums"
                  style={{ color: 'var(--f-secondary)' }}
                >
                  <div className="flex flex-wrap items-center gap-y-1">
                    <span className="font-semibold" style={{ color: 'var(--f-ink)' }}>
                      {selected.scale_nature === 'planned_catalog' && !selectedEvalStatus.isMeasured
                        ? '规划'
                        : '目录规模'}{' '}
                      {selected.total_samples.toLocaleString()} {selectedEvalStatus.unit}
                    </span>

                    <span
                      aria-hidden="true"
                      className="mx-2.5 inline-block h-3.5 w-px"
                      style={{ backgroundColor: 'var(--f-border)' }}
                    />

                    {selectedEvalStatus.kind === 'positive' && (
                      <span className="font-semibold" style={{ color: 'var(--f-green)' }}>
                        已实测 {selectedEvalStatus.detailValueText}
                      </span>
                    )}
                    {selectedEvalStatus.kind === 'zero' && (
                      <span className="font-semibold" style={{ color: 'var(--f-red)' }}>
                        已实测 {selectedEvalStatus.detailValueText}
                      </span>
                    )}
                    {selectedEvalStatus.kind === 'unprovided' && (
                      <span className="font-semibold" style={{ color: 'var(--f-secondary)' }}>
                        本轮实测：{selectedEvalStatus.detailValueText}
                      </span>
                    )}
                    {selectedEvalStatus.kind === 'not_applicable' && (
                      <span className="font-semibold" style={{ color: 'var(--f-secondary)' }}>
                        实测计数：{selectedEvalStatus.detailValueText}
                      </span>
                    )}

                    <span
                      aria-hidden="true"
                      className="mx-2.5 inline-block h-3.5 w-px"
                      style={{ backgroundColor: 'var(--f-border)' }}
                    />

                    {selected.split_applicable === false ? (
                      <span>题量切分：不适用</span>
                    ) : (
                      <span>
                        {selectedEvalStatus.isMeasured || selected.scale_nature === 'external_anchor'
                          ? '公开'
                          : '拟公开'}{' '}
                        {selected.public_ratio}% · 隐藏 {selected.private_ratio}%
                      </span>
                    )}

                    <span
                      aria-hidden="true"
                      className="mx-2.5 inline-block h-3.5 w-px"
                      style={{ backgroundColor: 'var(--f-border)' }}
                    />

                    <span>
                      {selectedEvalStatus.originDisplayText}
                      {selected.license ? ` · ${selected.license}` : ''}
                    </span>
                  </div>

                  <span className="text-[12.5px]">
                    更新于 {selected.updated_at}
                  </span>
                </div>

                {/* Screen-reader full status sentence (preserves complete self-contained 4-state audit copy without visual duplication) */}
                <span className="sr-only">{selectedEvalStatus.resolvedNoteText}</span>

                {/* Non-redundant factual / secondary-scale note (no repeated sample counts or raw repo file paths) */}
                {(() => {
                  const compactNote = buildCompactVisibleBenchmarkNote(selected);
                  return compactNote ? (
                    <p className="mt-1.5 text-[12.5px] leading-relaxed tabular-nums" style={{ color: 'var(--f-secondary)' }}>
                      补充说明：{compactNote}
                    </p>
                  ) : null;
                })()}

                {/* Subtasks Composition Table with Proportional Bar (only drawn when comparable numeric sum exists) */}
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full border-collapse text-left text-[13px] sm:text-[13.5px] tabular-nums">
                    <thead>
                      <tr
                        className="h-[36px] text-[12px] sm:text-[12.5px]"
                        style={{
                          backgroundColor: 'var(--f-subtle-bg)',
                          color: 'var(--f-secondary)',
                          borderBottom: '1px solid var(--f-rule)',
                        }}
                      >
                        <th className="px-2 sm:px-3.5 font-medium">子任务</th>
                        <th className="whitespace-nowrap px-2 sm:px-3.5 text-center font-medium">
                          {subtaskComparison.canShowBar ? (
                            <>
                              <span className="hidden sm:inline">
                                {selectedEvalStatus.isMeasured
                                  ? `目录数量（${selectedEvalStatus.unit}）`
                                  : `规划数量（${selectedEvalStatus.unit}）`}
                              </span>
                              <span className="sm:hidden">数量</span>
                            </>
                          ) : (
                            '数量 / 口径'
                          )}
                        </th>
                        {subtaskComparison.canShowBar && (
                          <th className="whitespace-nowrap px-2 sm:px-3.5 font-medium">
                            <span className="hidden sm:inline">题量占比</span>
                            <span className="sm:hidden">占比</span>
                          </th>
                        )}
                        <th className="px-2 sm:px-3.5 font-medium">评分方式</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selected.subtasks.map((st) => {
                        const pct =
                          subtaskComparison.canShowBar && typeof st.count === 'number'
                            ? Math.round((st.count / subtaskComparison.sum) * 100)
                            : null;
                        return (
                          <tr
                            key={st.name}
                            className="min-h-[44px]"
                            style={{ borderBottom: '1px solid var(--f-rule)' }}
                          >
                            <td className="px-2 py-2.5 sm:px-3.5 font-medium leading-snug" style={{ color: 'var(--f-ink)' }}>
                              {sanitizeBenchmarkAdaptiveCopy(st.name, selectedEvalStatus.isMeasured)}
                            </td>
                            <td className="whitespace-nowrap px-2 py-2.5 sm:px-3.5 text-center" style={{ color: 'var(--f-ink)' }}>
                              {subtaskComparison.canShowBar && typeof st.count === 'number'
                                ? st.count.toLocaleString()
                                : st.count !== null && st.count !== undefined
                                  ? `${st.count.toLocaleString()} ${st.count_note ?? ''}`
                                  : (st.count_note ?? '未提供')}
                            </td>
                            {subtaskComparison.canShowBar && pct !== null && (
                              <td className="whitespace-nowrap px-2 py-2.5 sm:px-3.5">
                                <div className="flex items-center gap-2.5 sm:gap-3">
                                  <div
                                    className="hidden h-[6px] w-[72px] overflow-hidden rounded-[2px] sm:block"
                                    style={{ backgroundColor: '#e9efec' }}
                                  >
                                    <div
                                      className="h-full rounded-[2px]"
                                      style={{
                                        width: `${Math.max(0, Math.min(100, pct))}%`,
                                        backgroundColor: '#3d7a68',
                                      }}
                                    />
                                  </div>
                                  <span className="text-[12.5px] sm:w-9 sm:text-[13px]" style={{ color: 'var(--f-ink)' }}>
                                    {pct}%
                                  </span>
                                </div>
                              </td>
                            )}
                            <td className="px-2 py-2.5 sm:px-3.5 leading-snug" style={{ color: 'var(--f-ink)' }}>
                              {st.metric}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Scoring & Calibration Block (keeps task share, leaderboard weight, and public split independent) */}
                <div className="mt-5">
                  <div className="flex items-center justify-between gap-2">
                    <h3
                      className="font-display text-[16px] font-bold"
                      style={{ color: 'var(--f-deep)' }}
                    >
                      评分与校准
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowProtocolDetail((v) => !v)}
                      aria-expanded={showProtocolDetail}
                      className="inline-flex items-center gap-1 border-0 bg-transparent p-0 text-[13px] font-medium hover:underline cursor-pointer"
                      style={{ color: 'var(--f-ink)' }}
                    >
                      <FileText className="h-3.5 w-3.5" strokeWidth={1.75} style={{ color: 'var(--f-green)' }} />
                      <span>{showProtocolDetail ? '收起协议' : '查看协议'}</span>
                      <ChevronRight
                        className={`h-3.5 w-3.5 transition-transform ${showProtocolDetail ? 'rotate-90' : ''}`}
                        strokeWidth={1.75}
                      />
                    </button>
                  </div>

                  <dl className="mt-3 space-y-2.5 text-[13.5px] leading-relaxed">
                    <div className="grid gap-1 sm:grid-cols-[96px_1fr] sm:gap-3">
                      <dt style={{ color: 'var(--f-secondary)' }}>总榜权重</dt>
                      <dd className="m-0" style={{ color: 'var(--f-ink)' }}>
                        {sanitizeBenchmarkAdaptiveCopy(
                          selected.scoring_weight_note ?? '不直接参与临床总榜加权计分',
                          selectedEvalStatus.isMeasured
                        )}
                      </dd>
                    </div>
                    <div className="grid gap-1 sm:grid-cols-[96px_1fr] sm:gap-3">
                      <dt style={{ color: 'var(--f-secondary)' }}>评审方法</dt>
                      <dd className="m-0" style={{ color: 'var(--f-ink)' }}>
                        {sanitizeBenchmarkAdaptiveCopy(selected.evaluation_method, selectedEvalStatus.isMeasured)}
                      </dd>
                    </div>
                    <div className="grid gap-1 sm:grid-cols-[96px_1fr] sm:gap-3">
                      <dt style={{ color: 'var(--f-secondary)' }}>一致性目标</dt>
                      <dd className="m-0" style={{ color: 'var(--f-ink)' }}>
                        {sanitizeBenchmarkAdaptiveCopy(
                          selected.judge_agreement ?? '待补充校准目标',
                          selectedEvalStatus.isMeasured
                        )}
                        <span style={{ color: 'var(--f-secondary)' }}>
                          {' '}
                          （实测一致性：
                          {selectedEvalStatus.kind === 'not_applicable'
                            ? '不适用'
                            : (selected.measured_agreement ?? '尚待验证，未提供')}
                          ）
                        </span>
                      </dd>
                    </div>
                    <div className="grid gap-1 sm:grid-cols-[96px_1fr] sm:gap-3">
                      <dt style={{ color: 'var(--f-secondary)' }}>防泄漏措施</dt>
                      <dd className="m-0" style={{ color: 'var(--f-ink)' }}>
                        {selected.anti_contamination}
                      </dd>
                    </div>
                  </dl>

                  {/* Expanded Protocol, Contamination Risk, Modalities & License */}
                  {showProtocolDetail && (
                    <div
                      id="page-methodology"
                      className="mt-4 space-y-2.5 border p-4 text-xs"
                      style={{
                        backgroundColor: 'var(--f-subtle-bg)',
                        borderColor: 'var(--f-border)',
                        color: 'var(--f-ink)',
                      }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <strong style={{ color: 'var(--f-deep)' }}>
                          {selectedEvalStatus.protocolHeading}（{selected.id} · {TRACK_LABELS[selected.track]}）
                        </strong>
                        <span style={{ color: 'var(--f-secondary)' }}>
                          许可：{selected.license ?? '待公示'}
                        </span>
                      </div>
                      <pre
                        className="m-0 overflow-x-auto border bg-white p-3 whitespace-pre-wrap text-xs leading-relaxed"
                        style={{
                          borderColor: 'var(--f-rule)',
                          fontFamily: 'var(--f-mono)',
                          color: 'var(--f-ink)',
                        }}
                      >
                        {selected.prompt_protocol}
                      </pre>
                      {selected.contamination_risk && (
                        <p className="m-0 leading-relaxed" style={{ color: 'var(--f-secondary)' }}>
                          <strong style={{ color: 'var(--f-ink)' }}>数据污染风险：</strong>
                          {selected.contamination_risk}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span style={{ color: 'var(--f-secondary)' }}>语言与模态：</span>
                        {selected.languages_modalities.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-[2px] border bg-white px-2 py-0.5 text-[11.5px]"
                            style={{ borderColor: 'var(--f-border)', color: 'var(--f-secondary)' }}
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Immediate 1px Deep-Green Bottom Rule & Provenance Footer */}
        <div
          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t pt-3.5 text-[13px]"
          style={{ borderColor: 'var(--f-deep)', color: 'var(--f-secondary)' }}
        >
          <span>
            自建基准所列规模为计划收录量（已开展实测项按实际参评数单列）。外部参考仅供方法对照，不计入总榜自建规模。
          </span>

          <a
            href={SITE_CONFIG.datasetRepoUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-semibold no-underline hover:underline"
            style={{ color: 'var(--f-deep)' }}
          >
            <span>查看数据来源</span>
            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.85} />
          </a>
        </div>
      </div>

      {/* Protocol Index Modal (triggered by top-right `协议索引` button) */}
      {protocolModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="基准评测协议索引"
          onClick={(e) => {
            if (e.target === e.currentTarget) setProtocolModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div
            className="max-h-[88vh] w-full max-w-3xl overflow-y-auto rounded-[3px] border p-5 sm:p-6"
            style={{
              backgroundColor: 'var(--f-surface)',
              borderColor: 'var(--f-border)',
            }}
          >
            <div
              className="flex items-center justify-between border-b pb-3"
              style={{ borderColor: 'var(--f-rule)' }}
            >
              <div>
                <h3 className="font-display text-lg font-bold" style={{ color: 'var(--f-deep)' }}>
                  基准协议与数据许可索引（当前范围 {filtered.length} 项）
                </h3>
                <p className="mt-0.5 text-xs" style={{ color: 'var(--f-secondary)' }}>
                  点击任意条目可切换至该基准详情视图
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProtocolModalOpen(false)}
                aria-label="关闭协议索引弹窗"
                className="inline-flex h-8 w-8 items-center justify-center rounded-[3px] hover:bg-[var(--f-subtle-bg)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              {filtered.map((b) => {
                const st = formatBenchmarkEvalStatus(b);
                return (
                  <div
                    key={b.id}
                    className="border p-3.5 text-xs"
                    style={{ borderColor: 'var(--f-rule)', backgroundColor: 'var(--f-subtle-bg)' }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(b.id);
                          setShowProtocolDetail(true);
                          setProtocolModalOpen(false);
                        }}
                        className="border-0 bg-transparent p-0 text-left text-sm font-bold hover:underline cursor-pointer"
                        style={{ color: 'var(--f-deep)' }}
                      >
                        {b.name}
                      </button>
                      <span className="tabular-nums" style={{ color: 'var(--f-secondary)' }}>
                        {b.id} · {b.version} · {st.listBadgeText}
                      </span>
                    </div>
                    <pre
                      className="mt-2 mb-0 overflow-x-auto border bg-white p-2.5 whitespace-pre-wrap text-xs leading-relaxed"
                      style={{
                        borderColor: 'var(--f-rule)',
                        fontFamily: 'var(--f-mono)',
                        color: 'var(--f-ink)',
                      }}
                    >
                      {b.prompt_protocol}
                    </pre>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2" style={{ color: 'var(--f-secondary)' }}>
                      <span>许可：{b.license ?? '待公示'}</span>
                      <span>模态：{b.languages_modalities.join(' · ')}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
