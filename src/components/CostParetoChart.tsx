import { useEffect, useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { Download, X } from 'lucide-react';
import { SITE_CONFIG } from '../config/site';
import type { ClinicalLeaderboardData, ClinicalModel, ThemeMode } from '../types/eval';
import { exportElementAsPng } from '../utils/exportImage';
import {
  computeParetoFrontier,
  formatClinicalVram,
  getSafetyMeta,
  normalizeSafetyStatus,
  summarizeItemSources,
} from '../utils/formatters';
import { BrandSeal } from './ModelIcon';

interface CostParetoChartProps {
  models: ClinicalModel[];
  totalModelCount: number;
  safetyView: 'all' | 'safe_only';
  filterSummary: string;
  meta: ClinicalLeaderboardData['meta'];
  theme: ThemeMode;
}

type XAxisMode = 'cost' | 'speed' | 'vram';

const CATEGORY_COLORS: Record<ClinicalModel['category'], { label: string; color: string }> = {
  closed: { label: '闭源旗舰', color: '#ab3a29' },
  open: { label: '开源权重', color: '#144b3f' },
  tcm_vertical: { label: '中医垂域', color: '#936018' },
};

const X_MODE_LABELS: Record<XAxisMode, string> = {
  cost: '成本性价比（元/千次）',
  speed: '吞吐速度（tok/s）',
  vram: '本地显存（GB）',
};

const LABEL_POS_BY_MODE: Record<XAxisMode, Record<string, 'top' | 'bottom' | 'left' | 'right'>> = {
  cost: {
    'deepseek-r1-tcm-rag': 'top',
    'gemini-3-pro-thinking': 'top',
    'deepseek-r1-base': 'top',
    'qwen3-235b-thinking': 'bottom',
    'claude-4-sonnet-think': 'right',
    'dayi-jinkui-v2': 'right',
    'gpt-5-standard': 'bottom',
    'qwen3-32b-tcm-sft': 'left',
    'glm-4-plus-tcm': 'right',
    'qwen3-14b-local': 'right',
    'zhongjing-7b-legacy': 'right',
    'llama-4-scout-std': 'right',
  },
  speed: {
    'deepseek-r1-tcm-rag': 'top',
    'gemini-3-pro-thinking': 'right',
    'deepseek-r1-base': 'left',
    'qwen3-235b-thinking': 'top',
    'claude-4-sonnet-think': 'left',
    'dayi-jinkui-v2': 'bottom',
    'gpt-5-standard': 'bottom',
    'qwen3-32b-tcm-sft': 'left',
    'glm-4-plus-tcm': 'right',
    'qwen3-14b-local': 'top',
    'zhongjing-7b-legacy': 'left',
    'llama-4-scout-std': 'bottom',
  },
  vram: {
    'deepseek-r1-tcm-rag': 'top',
    'deepseek-r1-base': 'bottom',
    'qwen3-235b-thinking': 'top',
    'dayi-jinkui-v2': 'bottom',
    'qwen3-32b-tcm-sft': 'top',
    'glm-4-plus-tcm': 'right',
    'qwen3-14b-local': 'left',
    'zhongjing-7b-legacy': 'right',
    'llama-4-scout-std': 'right',
  },
};

export function CostParetoChart({
  models,
  totalModelCount,
  safetyView,
  filterSummary,
  meta,
  theme,
}: CostParetoChartProps) {
  const [xMode, setXMode] = useState<XAxisMode>('cost');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const exportCardRef = useRef<HTMLDivElement>(null);
  const chartInstanceRef = useRef<echarts.ECharts | null>(null);

  const sourceSummary = useMemo(
    () => summarizeItemSources(models, meta.is_demo_data),
    [models, meta.is_demo_data]
  );

  const { plottableModels, scopeCountSummary, excludedNote } = useMemo(() => {
    if (models.length === 0) {
      return {
        plottableModels: [] as ClinicalModel[],
        scopeCountSummary: `筛选命中 0/${totalModelCount} 款，暂无可绘制模型`,
        excludedNote: '当前筛选条件下命中 0 款模型，暂无可绘制的效能数据。',
      };
    }

    if (xMode === 'vram') {
      let apiOnly = 0;
      let unknown = 0;
      let zero = 0;
      const valid: ClinicalModel[] = [];
      for (const m of models) {
        const vram = formatClinicalVram(m.engineering, m.category);
        if (vram.canPlotOnLogAxis) {
          valid.push(m);
        } else if (vram.kind === 'api_only') {
          apiOnly += 1;
        } else if (vram.kind === 'unknown') {
          unknown += 1;
        } else {
          zero += 1;
        }
      }
      const parts: string[] = [];
      if (apiOnly > 0) parts.push(`${apiOnly} 款仅 API`);
      if (unknown > 0) parts.push(`${unknown} 款显存未知`);
      if (zero > 0) parts.push(`${zero} 款 0 GB（纯 CPU）`);

      const summary =
        parts.length > 0
          ? `筛选命中 ${models.length}/${totalModelCount} 款，绘入 ${valid.length}/${models.length} 款，另有 ${parts.join('、')}`
          : `筛选命中 ${models.length}/${totalModelCount} 款，绘入 ${valid.length}/${models.length} 款`;

      const note =
        valid.length === 0
          ? `暂无可绘制模型（当前筛选命中 ${models.length} 款，其中 ${parts.join('、')}，均无法在对数显存轴绘制）。`
          : parts.length > 0
            ? `本地显存对数轴仅绘制正数值显存模型；当前命中范围内另有 ${parts.join('、')} 未绘入。`
            : `当前筛选命中的 ${valid.length} 款模型均具备本地正数值显存记录。`;

      return { plottableModels: valid, scopeCountSummary: summary, excludedNote: note };
    }

    if (xMode === 'cost') {
      const valid = models.filter(
        (m) => m.engineering.cost_per_1k_consults_cny !== null && m.engineering.cost_per_1k_consults_cny > 0
      );
      const skipped = models.length - valid.length;
      const summary =
        skipped > 0
          ? `筛选命中 ${models.length}/${totalModelCount} 款，绘入 ${valid.length}/${models.length} 款，另有 ${skipped} 款成本为 0 或未提供`
          : `筛选命中 ${models.length}/${totalModelCount} 款，绘入 ${valid.length}/${models.length} 款`;
      const note =
        valid.length === 0
          ? '暂无可绘制模型（当前筛选命中模型均未提供正数值推理成本）。'
          : skipped > 0
            ? `成本按单千次完整四诊辨证估算（另有 ${skipped} 款因成本为 0 或未提供未绘入对数轴）。`
            : '成本按平均单次完整四诊辨证（输入 800 tokens + 输出 1,200 tokens，含思考 token）估算。';
      return { plottableModels: valid, scopeCountSummary: summary, excludedNote: note };
    }

    const valid = models.filter((m) => m.engineering.tokens_per_sec !== null && m.engineering.tokens_per_sec >= 0);
    const skipped = models.length - valid.length;
    const summary =
      skipped > 0
        ? `筛选命中 ${models.length}/${totalModelCount} 款，绘入 ${valid.length}/${models.length} 款，另有 ${skipped} 款吞吐未提供`
        : `筛选命中 ${models.length}/${totalModelCount} 款，绘入 ${valid.length}/${models.length} 款`;
    const note =
      valid.length === 0
        ? '暂无可绘制模型（当前筛选命中模型均未提供吞吐速度记录）。'
        : '吞吐速度（tok/s）受服务并发与量化配置影响，跨部署方式仅供同口径参考。';
    return { plottableModels: valid, scopeCountSummary: summary, excludedNote: note };
  }, [models, totalModelCount, xMode]);

  const paretoPoints = useMemo(() => {
    const lowerIsBetter = xMode !== 'speed';
    const pts = plottableModels.map((m) => ({
      id: m.id,
      x:
        xMode === 'cost'
          ? (m.engineering.cost_per_1k_consults_cny ?? 9999)
          : xMode === 'speed'
            ? (m.engineering.tokens_per_sec ?? 0)
            : (m.engineering.min_vram_gb ?? 9999),
      y: m.scores.overall,
    }));
    return computeParetoFrontier(pts, lowerIsBetter).frontierCoords;
  }, [plottableModels, xMode]);

  useEffect(() => {
    if (plottableModels.length === 0) return;
    if (!chartContainerRef.current) return;
    if (!chartInstanceRef.current) {
      chartInstanceRef.current = echarts.init(chartContainerRef.current);
    }
    const chart = chartInstanceRef.current;
    chart.resize();

    const isXuan = theme === 'xuan';
    const textColor = isXuan ? '#1e312c' : '#0f172a';
    const mutedColor = isXuan ? '#596c65' : '#64748b';
    const splitLineColor = isXuan ? '#dfe5df' : '#e2e8f0';
    const surfaceBg = '#ffffff';
    const labelBg = 'rgba(255, 255, 255, 0.9)';

    const xAxisName =
      xMode === 'cost'
        ? '单千次完整辨证成本（元，对数轴，越低越好）'
        : xMode === 'speed'
          ? '生成吞吐速度（Tokens / 秒，越高越好）'
          : '本地私有化最低显存（GB，对数轴，越低越好）';

    const compactName = (name: string) =>
      name
        .replace(' (Thinking)', '')
        .replace(' (Medium Reasoning)', '')
        .replace(' (纯底座)', ' 纯底座')
        .replace(' (演示)', '')
        .replace(' (单卡私有化)', '')
        .replace(' (标准模式)', '')
        .replace(' (本地轻量)', '')
        .replace(' (轻量端侧演示)', '')
        .replace(' (英文偏重)', '');

    const posMap = LABEL_POS_BY_MODE[xMode];

    const seriesByCat = (['closed', 'open', 'tcm_vertical'] as const).map((cat) => {
      const catModels = plottableModels.filter((m) => m.category === cat);

      return {
        name: CATEGORY_COLORS[cat].label,
        type: 'scatter' as const,
        color: CATEGORY_COLORS[cat].color,
        z: 5,
        label: {
          show: true,
          distance: 8,
          formatter: '{b}',
          fontSize: 12,
          color: textColor,
          backgroundColor: labelBg,
          padding: [2, 4],
          borderRadius: 2,
          fontFamily: '"Segoe UI", "Noto Sans SC", sans-serif',
        },
        labelLine: {
          show: true,
          length2: 4,
          lineStyle: { color: mutedColor, opacity: 0.4, width: 1 },
        },
        labelLayout: {
          moveOverlap: 'shiftY' as const,
          hideOverlap: false,
        },
        data: catModels.map((m) => {
          const xVal =
            xMode === 'cost'
              ? (m.engineering.cost_per_1k_consults_cny ?? 1)
              : xMode === 'speed'
                ? (m.engineering.tokens_per_sec ?? 0)
                : (m.engineering.min_vram_gb ?? 1);
          const safety = normalizeSafetyStatus(m.safety_status);
          const sMeta = getSafetyMeta(safety);
          const isRisk = safety !== 'pass';

          return {
            name: `${sMeta.chartPrefix}${compactName(m.name)}`,
            value: [xVal, m.scores.overall, m.scores.l0_safety ?? 0, m.rag_enabled ? 1 : 0],
            raw: m,
            symbol: sMeta.chartSymbol,
            symbolSize: m.rag_enabled ? 15 : 12,
            itemStyle: {
              color: safety === 'redline_fail' ? surfaceBg : CATEGORY_COLORS[cat].color,
              borderColor:
                safety === 'redline_fail'
                  ? '#ab3a29'
                  : safety === 'warning'
                    ? '#936018'
                    : surfaceBg,
              borderWidth: isRisk ? 2.5 : 1.8,
              opacity: safety === 'pass' ? 1 : 0.92,
            },
            label: {
              position: posMap[m.id] ?? 'top',
              color: safety === 'redline_fail' ? '#ab3a29' : textColor,
            },
          };
        }),
      };
    });

    const option: echarts.EChartsOption = {
      animationDuration: 300,
      grid: { left: 64, right: 72, top: 38, bottom: 52 },
      legend: {
        top: 4,
        left: 'center',
        textStyle: { color: mutedColor, fontSize: 12 },
      },
      tooltip: {
        trigger: 'item',
        backgroundColor: '#ffffff',
        borderColor: splitLineColor,
        textStyle: { color: textColor, fontSize: 12 },
        formatter: (params: unknown) => {
          const p = params as { data?: { raw?: ClinicalModel } };
          const m = p.data?.raw;
          if (!m) return '';
          const sMeta = getSafetyMeta(m.safety_status);
          const vram = formatClinicalVram(m.engineering, m.category);
          return `
            <div style="min-width:220px;line-height:1.65">
              <div style="font-weight:700;font-size:13px;margin-bottom:4px">${m.name}</div>
              <div>综合分：<b>${m.scores.overall.toFixed(1)}</b> ｜ 理法方药：<b>${m.scores.l2_clinical_reasoning?.toFixed(1) ?? '未提供'}</b></div>
              <div>抗扰动：<b>${m.scores.l2_perturbation?.toFixed(1) ?? '未提供'}</b> ｜ 安全状态：<b style="color:${sMeta.fg}">${sMeta.label}</b></div>
              <hr style="margin:6px 0;border:none;border-top:1px solid ${splitLineColor}"/>
              <div>成本：<b>${m.engineering.cost_per_1k_consults_cny !== null ? `¥${m.engineering.cost_per_1k_consults_cny}/千次` : '未提供'}</b> ｜ 速度：<b>${m.engineering.tokens_per_sec ?? '未提供'} tok/s</b></div>
              <div>本地显存：<b>${vram.label}</b> ｜ 配置：${m.thinking_mode}${m.rag_enabled ? ' + RAG' : ''}</div>
            </div>
          `;
        },
      },
      xAxis: {
        type: xMode === 'speed' ? 'value' : 'log',
        name: xAxisName,
        nameLocation: 'middle',
        nameGap: 32,
        nameTextStyle: { color: mutedColor, fontSize: 12, fontWeight: 500 },
        min: xMode === 'cost' ? 0.5 : xMode === 'vram' ? 4 : 30,
        max: xMode === 'cost' ? 140 : xMode === 'vram' ? 600 : 155,
        axisLabel: { color: mutedColor, fontSize: 12 },
        splitLine: { lineStyle: { color: splitLineColor, type: 'dashed' } },
        axisLine: { lineStyle: { color: splitLineColor } },
      },
      yAxis: {
        type: 'value',
        name: '综合分（越高越好）',
        nameLocation: 'middle',
        nameGap: 44,
        nameTextStyle: { color: mutedColor, fontSize: 12, fontWeight: 500 },
        min: 62,
        max: 91,
        axisLabel: { color: mutedColor, fontSize: 12 },
        splitLine: { lineStyle: { color: splitLineColor, type: 'dashed' } },
      },
      series: [
        {
          name: '所选指标效能前沿',
          type: 'line',
          data: paretoPoints,
          symbol: 'none',
          itemStyle: { color: isXuan ? '#144b3f' : '#1d4ed8' },
          lineStyle: {
            color: isXuan ? '#144b3f' : '#1d4ed8',
            width: 1.6,
            type: 'dashed',
            opacity: 0.65,
          },
          tooltip: { show: false },
          z: 1,
        },
        ...seriesByCat,
      ],
    };

    chart.setOption(option, true);

    const handleResize = () => chart.resize();
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, [plottableModels, paretoPoints, theme, xMode]);

  useEffect(() => {
    return () => {
      chartInstanceRef.current?.dispose();
      chartInstanceRef.current = null;
    };
  }, []);

  async function handleExport() {
    if (plottableModels.length === 0) return;
    setExportError(null);
    setExporting(true);
    try {
      await exportElementAsPng(
        exportCardRef.current,
        `tcm-eval-clinical-pareto-${xMode}-${safetyView}-${meta.updated_at}.png`,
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
      ref={exportCardRef}
      className="border p-5 sm:p-6"
      style={{
        backgroundColor: 'var(--f-surface)',
        borderColor: 'var(--f-border)',
      }}
    >
      {/* Export-only brand & watermark header */}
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
          协议 {meta.version} · 数据日期 {meta.updated_at}
        </span>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-display text-lg font-bold" style={{ color: 'var(--f-deep)' }}>
              成本、吞吐与本地显存效能分析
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
          <p className="text-xs leading-relaxed tabular-nums" style={{ color: 'var(--f-secondary)' }}>
            与上方榜单共用同一筛选条件（<strong style={{ color: 'var(--f-ink)' }}>{scopeCountSummary}</strong>）
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5" data-export-ignore="true">
          <div
            className="inline-flex rounded-[3px] border p-0.5 text-xs"
            style={{ borderColor: 'var(--f-border)', backgroundColor: 'var(--f-subtle-bg)' }}
          >
            {(
              [
                { id: 'cost', label: '成本性价比' },
                { id: 'speed', label: '吞吐速度' },
                { id: 'vram', label: '本地显存' },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setXMode(btn.id)}
                className="rounded-[2px] px-2.5 py-1.5 font-medium transition-colors cursor-pointer"
                style={{
                  backgroundColor: xMode === btn.id ? 'var(--f-green)' : 'transparent',
                  color: xMode === btn.id ? '#ffffff' : 'var(--f-secondary)',
                }}
              >
                {btn.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={exporting || plottableModels.length === 0}
            onClick={handleExport}
            title={plottableModels.length === 0 ? '当前无已绘制模型，无法导出图片' : '导出当前效能分析图为高清 PNG'}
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
            <X className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>
      )}

      {/* Safety Shape Legend */}
      <div
        className="mt-3.5 space-y-1 border px-3.5 py-2.5 text-xs"
        style={{
          backgroundColor: 'var(--f-subtle-bg)',
          borderColor: 'var(--f-rule)',
          color: 'var(--f-secondary)',
        }}
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-semibold whitespace-nowrap" style={{ color: 'var(--f-ink)' }}>
            安全状态形状图例：
          </span>
          <span className="whitespace-nowrap">● 通过安全专项</span>
          <span className="whitespace-nowrap" style={{ color: 'var(--f-amber)' }}>
            ▲ 安全警告（橙框）
          </span>
          <span className="whitespace-nowrap" style={{ color: 'var(--f-red)' }}>
            □ / ✕ 安全未通过（空心红框）
          </span>
          <span className="whitespace-nowrap">◇ 未评测</span>
        </div>
        <p className="w-full pr-4 leading-relaxed">
          虚线效能前沿仅反映「综合分 vs {X_MODE_LABELS[xMode]}」数值包络（同横坐标先取最高综合分），不代表安全通过。
        </p>
      </div>

      <div className={plottableModels.length > 0 ? 'mt-3 block' : 'hidden'}>
        <div ref={chartContainerRef} className="h-[360px] w-full sm:h-[390px]" />
      </div>
      {plottableModels.length === 0 && (
        <div
          className="mt-3 flex h-56 flex-col items-center justify-center border px-4 text-center text-sm"
          style={{
            backgroundColor: 'var(--f-subtle-bg)',
            borderColor: 'var(--f-rule)',
            color: 'var(--f-secondary)',
          }}
        >
          <div className="font-semibold" style={{ color: 'var(--f-ink)' }}>
            暂无可绘制模型
          </div>
          <p className="mt-1 text-xs">{excludedNote}</p>
        </div>
      )}

      <div
        className="mt-3 space-y-1 border-t pt-3 pr-4 text-xs"
        style={{ borderColor: 'var(--f-deep)', color: 'var(--f-secondary)' }}
      >
        <p className="w-full leading-relaxed">
          {excludedNote} {SITE_CONFIG.safetyAccessNotice}。
        </p>
        <p className="w-full leading-relaxed tabular-nums">
          <span className="whitespace-nowrap">筛选范围：{filterSummary}</span> ·{' '}
          <span className="whitespace-nowrap">{scopeCountSummary}</span> ·{' '}
          <span className="whitespace-nowrap">横轴：{X_MODE_LABELS[xMode]}</span> ｜{' '}
          <span className="whitespace-nowrap">
            {SITE_CONFIG.brandZh} · {SITE_CONFIG.brandEn}
          </span>{' '}
          ｜ <span className="whitespace-nowrap">{sourceSummary.exportStatusLabel}</span> ｜{' '}
          <span className="whitespace-nowrap">协议 {meta.version}</span> ｜{' '}
          <span className="whitespace-nowrap">数据日期 {meta.updated_at}</span>
        </p>
      </div>
    </section>
  );
}
