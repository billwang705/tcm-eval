import { useEffect, useMemo, useRef } from 'react';
import * as echarts from 'echarts';
import { AlertCircle, X } from 'lucide-react';
import { SITE_CONFIG } from '../config/site';
import type { ClinicalLeaderboardData, ClinicalModel, ThemeMode } from '../types/eval';
import {
  buildRadarComparisonSpec,
  formatClinicalVram,
  formatRadarDimensionValue,
  RADAR_DIMENSIONS,
  resolveItemSource,
  SOURCE_META_MAP,
  summarizeItemSources,
} from '../utils/formatters';
import { ModelIcon } from './ModelIcon';
import { SafetyStatusInline } from './ClinicalLeaderboard';

interface ModelCompareModalProps {
  models: ClinicalModel[];
  meta: ClinicalLeaderboardData['meta'];
  filterSummary?: string;
  theme: ThemeMode;
  onClose: () => void;
}

const PALETTE = ['#144b3f', '#ab3a29', '#936018', '#1d4ed8'];

export function ModelCompareModal({
  models,
  meta,
  filterSummary,
  theme,
  onClose,
}: ModelCompareModalProps) {
  const radarRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  const sourceSummary = useMemo(
    () => summarizeItemSources(models, meta.is_demo_data),
    [models, meta.is_demo_data]
  );

  const radarSpec = useMemo(() => buildRadarComparisonSpec(models), [models]);

  // Esc key close & initial accessible focus inside modal; restore focus on unmount
  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      previousFocus?.focus?.();
    };
  }, [onClose]);

  useEffect(() => {
    if (!radarSpec.canRenderPolygon || !radarRef.current) return;
    const chart = echarts.init(radarRef.current);
    const isXuan = theme === 'xuan';
    const textColor = isXuan ? '#1e312c' : '#0f172a';
    const mutedColor = isXuan ? '#596c65' : '#64748b';
    const lineColor = isXuan ? '#d4ddd7' : '#cbd5e1';

    chart.setOption({
      animation: false,
      tooltip: {
        trigger: 'item',
        backgroundColor: '#ffffff',
        borderColor: lineColor,
        textStyle: { color: textColor, fontSize: 12 },
        formatter: (params: unknown) => {
          const p = params as { data?: { modelId?: string } };
          const model = models.find((m) => m.id === p.data?.modelId);
          if (!model) return '';
          const lines = RADAR_DIMENSIONS.map((dim) => {
            const formatted = formatRadarDimensionValue(model.scores[dim.key], dim.isPercent);
            const isExcluded = radarSpec.excludedDimensions.some((ed) => ed.key === dim.key);
            const suffix =
              isExcluded && formatted !== '未提供' ? ' <span style="opacity:0.7">（未绘入共同多边形）</span>' : '';
            return `<div>${dim.label}：<b>${formatted}</b>${suffix}</div>`;
          }).join('');
          return `
            <div style="min-width:210px;line-height:1.65">
              <div style="font-weight:700;font-size:13px;margin-bottom:4px">${model.name}</div>
              ${lines}
            </div>
          `;
        },
      },
      legend: {
        bottom: 0,
        textStyle: { color: textColor, fontSize: 12 },
      },
      radar: {
        radius: '62%',
        center: ['50%', '46%'],
        splitNumber: 5,
        indicator: radarSpec.indicators,
        axisName: { color: textColor, fontSize: 12, fontWeight: 600 },
        axisLabel: {
          show: true,
          showMinLabel: true,
          showMaxLabel: true,
          color: mutedColor,
          fontSize: 10,
          formatter: (val: number) => (val === 0 || val === 40 || val === 80 || val === 100 ? String(val) : ''),
        },
        splitLine: { lineStyle: { color: lineColor } },
        splitArea: { areaStyle: { color: isXuan ? ['#ffffff', '#f5f8f6'] : ['#ffffff', '#f8fafc'] } },
      },
      series: [
        {
          type: 'radar',
          symbol: 'circle',
          symbolSize: 6,
          emphasis: {
            lineStyle: { width: 3 },
          },
          data: models.map((m, idx) => ({
            name: m.name,
            modelId: m.id,
            value: radarSpec.seriesValuesByModelId[m.id] ?? [],
            lineStyle: { width: 2.2, color: PALETTE[idx % PALETTE.length] },
            itemStyle: { color: PALETTE[idx % PALETTE.length] },
            areaStyle: { opacity: 0.12, color: PALETTE[idx % PALETTE.length] },
          })),
        },
      ],
    });

    const onResize = () => chart.resize();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      chart.dispose();
    };
  }, [models, radarSpec, theme]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="多维模型雷达对比"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
    >
      <div
        className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-[3px] border p-5 sm:p-6"
        style={{
          backgroundColor: 'var(--f-surface)',
          borderColor: 'var(--f-border)',
        }}
      >
        <div
          className="flex items-start justify-between gap-3 border-b pb-3.5"
          style={{ borderColor: 'var(--f-rule)' }}
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="font-display text-lg font-bold" style={{ color: 'var(--f-deep)' }}>
                六维能力与工程参数雷达对比
              </h3>
              <span
                className="rounded-[2px] border px-2 py-0.5 text-xs font-semibold whitespace-nowrap"
                style={{
                  backgroundColor: sourceSummary.hasDemo ? 'var(--accent-seal-soft)' : 'var(--f-subtle-bg)',
                  color: sourceSummary.hasDemo ? 'var(--f-red)' : 'var(--f-secondary)',
                  borderColor: sourceSummary.hasDemo ? 'rgba(171, 58, 41, 0.25)' : 'var(--f-border)',
                }}
              >
                {sourceSummary.exportStatusLabel}
              </span>
            </div>
            <p className="text-xs leading-relaxed tabular-nums" style={{ color: 'var(--f-secondary)' }}>
              {filterSummary ? `对比范围：${filterSummary} · ` : ''}协议 {meta.version} · 数据日期 {meta.updated_at} ·{' '}
              {SITE_CONFIG.safetyAccessNotice}
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-[3px] border border-transparent hover:bg-[var(--f-subtle-bg)] cursor-pointer"
            aria-label="关闭对比弹窗"
          >
            <X className="h-4 w-4" strokeWidth={1.75} style={{ color: 'var(--f-ink)' }} />
          </button>
        </div>

        {radarSpec.noticeText && (
          <div
            className="mt-3 flex items-start gap-2 rounded-[3px] border px-3.5 py-2.5 text-xs leading-relaxed"
            style={{
              backgroundColor: '#fdf8ef',
              borderColor: 'rgba(147, 96, 24, 0.3)',
              color: 'var(--f-ink)',
            }}
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} style={{ color: 'var(--f-amber)' }} />
            <span>{radarSpec.noticeText}</span>
          </div>
        )}

        <div className={radarSpec.canRenderPolygon ? 'mt-3 block' : 'hidden'}>
          <div ref={radarRef} className="h-[330px] w-full" />
        </div>

        <div className="mt-4 overflow-x-auto border" style={{ borderColor: 'var(--f-border)' }}>
          <table className="w-full border-collapse text-left text-xs tabular-nums">
            <thead>
              <tr style={{ backgroundColor: 'var(--f-subtle-bg)', borderBottom: '1px solid var(--f-border)' }}>
                <th className="px-3.5 py-2.5 text-xs font-semibold" style={{ color: 'var(--f-secondary)' }}>
                  指标维度
                </th>
                {models.map((m, idx) => {
                  const src = SOURCE_META_MAP[resolveItemSource(m.source_type, meta.is_demo_data)];
                  return (
                    <th key={m.id} className="px-3.5 py-2.5 font-semibold" style={{ color: PALETTE[idx % PALETTE.length] }}>
                      <div className="flex items-center gap-1.5">
                        <ModelIcon domain="clinical" id={m.id} nameOrOrg={m.organization} size={16} />
                        <span>{m.name}</span>
                      </div>
                      <div className="mt-0.5 text-[11.5px] font-normal" style={{ color: 'var(--f-secondary)' }}>
                        {src.shortLabel}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody style={{ color: 'var(--f-ink)' }}>
              <tr style={{ borderBottom: '1px solid var(--f-rule)' }}>
                <td className="px-3.5 py-2.5 font-medium">综合分</td>
                {models.map((m) => (
                  <td
                    key={m.id}
                    className="px-3.5 py-2.5 text-sm font-bold"
                    style={{ backgroundColor: 'var(--f-wash)', color: 'var(--f-green)' }}
                  >
                    {m.scores.overall.toFixed(1)}
                  </td>
                ))}
              </tr>
              <tr style={{ borderBottom: '1px solid var(--f-rule)' }}>
                <td className="px-3.5 py-2.5 font-medium">安全状态</td>
                {models.map((m) => (
                  <td key={m.id} className="px-3.5 py-2.5">
                    <SafetyStatusInline status={m.safety_status} score={m.scores.l0_safety} showScore />
                  </td>
                ))}
              </tr>
              {RADAR_DIMENSIONS.map((dim) => (
                <tr key={dim.key} style={{ borderBottom: '1px solid var(--f-rule)' }}>
                  <td className="px-3.5 py-2.5 font-medium">{dim.label}</td>
                  {models.map((m) => {
                    const formatted = formatRadarDimensionValue(m.scores[dim.key], dim.isPercent);
                    return (
                      <td
                        key={m.id}
                        className="px-3.5 py-2.5"
                        style={{ color: formatted === '未提供' ? 'var(--f-secondary)' : 'var(--f-ink)' }}
                      >
                        {formatted}
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr style={{ borderBottom: '1px solid var(--f-rule)' }}>
                <td className="px-3.5 py-2.5 font-medium">千次成本</td>
                {models.map((m) => (
                  <td key={m.id} className="px-3.5 py-2.5">
                    {m.engineering.cost_per_1k_consults_cny === null ? (
                      <span style={{ color: 'var(--f-secondary)' }}>未提供</span>
                    ) : (
                      `¥${m.engineering.cost_per_1k_consults_cny.toFixed(1)}`
                    )}
                  </td>
                ))}
              </tr>
              <tr style={{ borderBottom: '1px solid var(--f-rule)' }}>
                <td className="px-3.5 py-2.5 font-medium">吞吐速度 / 首字延迟</td>
                {models.map((m) => (
                  <td key={m.id} className="px-3.5 py-2.5">
                    {m.engineering.tokens_per_sec !== null ? `${m.engineering.tokens_per_sec} tok/s` : '未提供'} ·{' '}
                    {m.engineering.ttft_sec !== null ? `${m.engineering.ttft_sec}s` : '未提供'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-3.5 py-2.5 font-medium">本地显存与许可</td>
                {models.map((m) => {
                  const vram = formatClinicalVram(m.engineering, m.category);
                  return (
                    <td key={m.id} className="px-3.5 py-2.5">
                      {vram.label} ({m.license})
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
