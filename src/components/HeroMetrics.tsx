import type { CSSProperties } from 'react';
import { SITE_CONFIG } from '../config/site';
import type { EvalBundle } from '../hooks/useEvalData';
import type { NavTab } from '../types/eval';
import {
  SOURCE_META_MAP,
  summarizeBenchmarkDirectory,
  summarizeItemSources,
} from '../utils/formatters';

interface HeroMetricsProps {
  data: EvalBundle;
  activeTab: NavTab;
}

const HERB_ASSET_BY_TAB: Record<NavTab, string> = {
  clinical: 'f/herbs/peony@2x.png',
  ocr: 'f/herbs/ginkgo@2x.png',
  benchmarks: 'f/herbs/goji@2x.png',
  cases: 'f/herbs/apricot@2x.png',
};

function getBaseUrl(): string {
  try {
    const envBase = (import.meta as unknown as { env?: { BASE_URL?: string } })?.env?.BASE_URL;
    if (envBase) return envBase.endsWith('/') ? envBase : `${envBase}/`;
  } catch {
    // Fallback for Node SSR test runner
  }
  return '/tcm-eval/';
}

export function HeroMetrics({ data, activeTab }: HeroMetricsProps) {
  const baseUrl = getBaseUrl();
  const artStyle = {
    '--f-art': `url("${baseUrl}${HERB_ASSET_BY_TAB[activeTab]}")`,
  } as CSSProperties;

  if (activeTab === 'clinical') {
    const w = data.clinical.meta.weights;
    const summary = summarizeItemSources(data.clinical.models, data.clinical.meta.is_demo_data);
    const statusText = summary.allDemo
      ? '演示数据'
      : summary.isMixed
        ? `混合来源（${summary.sources.map((s) => `${SOURCE_META_MAP[s].shortLabel} ${summary.counts[s]}`).join('/')}）`
        : SOURCE_META_MAP[summary.sources[0]].shortLabel;
    const statusColor = summary.hasDemo ? 'var(--f-red)' : 'var(--f-green)';

    return (
      <section aria-label="临床大模型排行榜页眉" className="f-hero" data-page="clinical" style={artStyle}>
        <div className="f-wrap">
          <h1 className="f-title">临床大模型排行榜</h1>
          <p className="text-[14.5px] tabular-nums" style={{ color: 'var(--f-ink)' }}>
            <span>理法方药 {Math.round(w.l2_clinical_reasoning * 100)}%</span>
            <span className="mx-2.5" style={{ color: 'var(--f-secondary)' }}>·</span>
            <span>抗扰动 {Math.round(w.l2_perturbation * 100)}%</span>
            <span className="mx-2.5" style={{ color: 'var(--f-secondary)' }}>·</span>
            <span>多轮问诊 {Math.round(w.l3_multi_turn * 100)}%</span>
            <span className="mx-2.5" style={{ color: 'var(--f-secondary)' }}>·</span>
            <span>基础文献 {Math.round(w.l1_foundation * 100)}%</span>
            <span className="mx-2.5" style={{ color: 'var(--f-secondary)' }}>·</span>
            <span>安全专项 {Math.round(w.l0_safety * 100)}%</span>
          </p>
          <div className="flex flex-wrap items-center gap-y-1 text-[13.5px] tabular-nums" style={{ color: 'var(--f-secondary)' }}>
            <span className="font-semibold" style={{ color: statusColor }}>
              {statusText}
            </span>
            <span aria-hidden="true" className="mx-3 inline-block h-3.5 w-px" style={{ backgroundColor: 'var(--f-border)' }} />
            <span>协议 {data.clinical.meta.version}</span>
            <span aria-hidden="true" className="mx-3 inline-block h-3.5 w-px" style={{ backgroundColor: 'var(--f-border)' }} />
            <span>数据日期 {data.clinical.meta.updated_at}</span>
          </div>
        </div>
      </section>
    );
  }

  if (activeTab === 'ocr') {
    const summary = summarizeItemSources(data.ocr.models, data.ocr.meta.is_demo_data);
    const statusText = summary.allDemo
      ? '演示数据'
      : summary.isMixed
        ? `混合来源（${summary.sources.map((s) => `${SOURCE_META_MAP[s].shortLabel} ${summary.counts[s]}`).join('/')}）`
        : SOURCE_META_MAP[summary.sources[0]].shortLabel;
    const statusColor = summary.hasDemo ? 'var(--f-red)' : 'var(--f-green)';

    const allLocal = data.ocr.models.every((m) => (m.deployment_mode ?? 'local') === 'local');
    const totalPages = data.ocr.categories.reduce((acc, c) => acc + (c.sample_pages || 0), 0);
    const entityMatch = /([\d,]+)\s*处药名/.exec(data.ocr.meta.sample_summary ?? '');
    const entityPhrase = entityMatch
      ? `预计标注 ${entityMatch[1]} 处药名、炮制与剂量`
      : '涵盖古籍刻本与手写临床处方分型';

    return (
      <section aria-label="古籍与处方 OCR 评测页眉" className="f-hero" data-page="ocr" style={artStyle}>
        <div className="f-wrap">
          <h1 className="f-title">古籍与处方 OCR 评测</h1>
          <p className="text-[14.5px] tabular-nums" style={{ color: 'var(--f-ink)' }}>
            <span>
              {data.ocr.models.length} 款{allLocal ? '本地' : ''}模型
            </span>
            <span className="mx-2.5" style={{ color: 'var(--f-secondary)' }}>·</span>
            <span>{data.ocr.categories.length} 类版面</span>
            <span className="mx-2.5" style={{ color: 'var(--f-secondary)' }}>·</span>
            <span>规划收录 {totalPages.toLocaleString()} 页</span>
            <span className="mx-2.5" style={{ color: 'var(--f-secondary)' }}>·</span>
            <span>{entityPhrase}</span>
          </p>
          <div className="flex flex-wrap items-center gap-y-1 text-[13.5px] tabular-nums" style={{ color: 'var(--f-secondary)' }}>
            <span className="font-semibold" style={{ color: statusColor }}>
              {statusText}
            </span>
            <span aria-hidden="true" className="mx-3 inline-block h-3.5 w-px" style={{ backgroundColor: 'var(--f-border)' }} />
            <span>协议 {data.ocr.meta.version}</span>
            <span aria-hidden="true" className="mx-3 inline-block h-3.5 w-px" style={{ backgroundColor: 'var(--f-border)' }} />
            <span>数据日期 {data.ocr.meta.updated_at}</span>
          </div>
        </div>
      </section>
    );
  }

  if (activeTab === 'benchmarks') {
    const dirSummary = summarizeBenchmarkDirectory(
      data.benchmarks.benchmarks,
      SITE_CONFIG.demoNoticeTitle
    );
    const selfBuiltCount = data.benchmarks.benchmarks.filter(
      (b) => b.scale_nature === 'planned_catalog' || b.scale_nature === 'measured_active'
    ).length;
    const externalCount = data.benchmarks.benchmarks.length - selfBuiltCount;

    const testableCount = data.benchmarks.benchmarks.length - dirSummary.notApplicableEntries.length;
    const allTestableMeasured = testableCount > 0 && dirSummary.positiveEntries.length === testableCount;

    let statusLabel = '规划目录';
    if (dirSummary.hasAnyMeasured) {
      statusLabel = allTestableMeasured ? '已开展实测' : '部分已实测';
    } else if (dirSummary.unprovidedEntries.length > 0) {
      statusLabel = '规划目录（含实测数未提供项）';
    }

    const statusColor = dirSummary.hasAnyMeasured ? 'var(--f-green)' : 'var(--f-red)';
    const measuredBrief =
      dirSummary.positiveEntries.length > 0
        ? `已实测 ${dirSummary.positiveEntries
            .map((e) => `${e.short_name} ${e.evaluated_samples?.toLocaleString()} ${e.sample_unit ?? '项'}`)
            .join('、')}`
        : null;

    return (
      <section aria-label="评测基准目录页眉" className="f-hero" data-page="benchmarks" style={artStyle}>
        <div className="f-wrap">
          <h1 className="f-title">评测基准目录</h1>
          <p className="text-[14.5px] tabular-nums" style={{ color: 'var(--f-ink)' }}>
            <span>
              {selfBuiltCount} 项{dirSummary.hasAnyMeasured ? '自建基准' : '自建规划'}
            </span>
            <span className="mx-2.5" style={{ color: 'var(--f-secondary)' }}>·</span>
            <span>{externalCount} 项外部参考</span>
            <span className="mx-2.5" style={{ color: 'var(--f-secondary)' }}>·</span>
            <span>涵盖临床辨证、用药安全、古籍识别与中医药检索</span>
          </p>
          <div className="flex flex-wrap items-center gap-y-1 text-[13.5px] tabular-nums" style={{ color: 'var(--f-secondary)' }}>
            <span className="font-semibold" style={{ color: statusColor }}>
              {statusLabel}
            </span>
            <span aria-hidden="true" className="mx-3 inline-block h-3.5 w-px" style={{ backgroundColor: 'var(--f-border)' }} />
            <span>版本 {data.benchmarks.meta.version}</span>
            <span aria-hidden="true" className="mx-3 inline-block h-3.5 w-px" style={{ backgroundColor: 'var(--f-border)' }} />
            <span>数据日期 {data.benchmarks.meta.updated_at}</span>
            {measuredBrief && (
              <>
                <span aria-hidden="true" className="mx-3 inline-block h-3.5 w-px" style={{ backgroundColor: 'var(--f-border)' }} />
                <span style={{ color: 'var(--f-green)' }}>{measuredBrief}</span>
              </>
            )}
            {!dirSummary.hasAnyMeasured && dirSummary.unprovidedEntries.length > 0 && (
              <>
                <span aria-hidden="true" className="mx-3 inline-block h-3.5 w-px" style={{ backgroundColor: 'var(--f-border)' }} />
                <span>实测数量未提供 {dirSummary.unprovidedEntries.length} 项</span>
              </>
            )}
          </div>
          {/* Complete structured summary for screen readers & deterministic four-state audit */}
          <span className="sr-only">
            {dirSummary.bannerBadgeText}：{dirSummary.bannerSummaryText}
          </span>
        </div>
      </section>
    );
  }

  // activeTab === 'cases'
  const summary = summarizeItemSources(
    [...data.badCases.clinical_cases, ...data.badCases.ocr_cases],
    data.badCases.meta.is_demo_data
  );
  const statusText = summary.allDemo
    ? '模拟样例'
    : summary.isMixed
      ? '混合来源'
      : SOURCE_META_MAP[summary.sources[0]].shortLabel;
  const statusColor = summary.hasDemo ? 'var(--f-red)' : 'var(--f-green)';

  return (
    <section aria-label="典型错例对照页眉" className="f-hero" data-page="cases" style={artStyle}>
      <div className="f-wrap">
        <h1 className="f-title">典型错例对照</h1>
        <p className="text-[14.5px] tabular-nums" style={{ color: 'var(--f-ink)' }}>
          <span>{data.badCases.clinical_cases.length} 例临床辨证</span>
          <span className="mx-2.5" style={{ color: 'var(--f-secondary)' }}>·</span>
          <span>{data.badCases.ocr_cases.length} 例古籍与处方 OCR</span>
          <span className="mx-2.5" style={{ color: 'var(--f-secondary)' }}>·</span>
          <span>对照参考答案，查看模型漏识、错行与误判的具体位置</span>
        </p>
        <div className="flex flex-wrap items-center gap-y-1 text-[13.5px] tabular-nums" style={{ color: 'var(--f-secondary)' }}>
          <span className="font-semibold" style={{ color: statusColor }}>
            {statusText}
          </span>
          <span aria-hidden="true" className="mx-3 inline-block h-3.5 w-px" style={{ backgroundColor: 'var(--f-border)' }} />
          <span>协议 {data.badCases.meta.version}</span>
          <span aria-hidden="true" className="mx-3 inline-block h-3.5 w-px" style={{ backgroundColor: 'var(--f-border)' }} />
          <span>数据日期 {data.badCases.meta.updated_at}</span>
        </div>
      </div>
    </section>
  );
}
