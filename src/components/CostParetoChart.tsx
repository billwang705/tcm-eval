import { useEffect, useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { Download } from 'lucide-react';
import { SITE_CONFIG } from '../config/site';
import type { ClinicalModel, ThemeMode } from '../types/eval';
import { exportElementAsPng } from '../utils/exportImage';

interface CostParetoChartProps {
  models: ClinicalModel[];
  theme: ThemeMode;
  updatedAt: string;
}

type XAxisMode = 'cost' | 'speed' | 'vram';

const CATEGORY_COLORS: Record<ClinicalModel['category'], { label: string; color: string }> = {
  closed: { label: '闭源旗舰', color: '#b33828' },
  open: { label: '开源权重', color: '#2c684f' },
  tcm_vertical: { label: '中医垂域', color: '#b3741c' },
};

export function CostParetoChart({ models, theme, updatedAt }: CostParetoChartProps) {
  const [xMode, setXMode] = useState<XAxisMode>('cost');
  const [exporting, setExporting] = useState(false);
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const exportCardRef = useRef<HTMLDivElement>(null);
  const chartInstanceRef = useRef<echarts.ECharts | null>(null);

  const filteredModels = useMemo(() => {
    if (xMode === 'vram') {
      return models.filter((m) => m.engineering.min_vram_gb !== null);
    }
    return models;
  }, [models, xMode]);

  // Compute Pareto frontier points
  const paretoPoints = useMemo(() => {
    const lowerIsBetter = xMode !== 'speed';
    const pts = filteredModels.map((m) => ({
      x:
        xMode === 'cost'
          ? m.engineering.cost_per_1k_consults_cny
          : xMode === 'speed'
            ? m.engineering.tokens_per_sec
            : (m.engineering.min_vram_gb ?? 999),
      y: m.scores.overall,
      name: m.name,
    }));

    pts.sort((a, b) => (lowerIsBetter ? a.x - b.x : b.x - a.x));
    const frontier: [number, number][] = [];
    let bestY = -Infinity;
    for (const p of pts) {
      if (p.y > bestY) {
        bestY = p.y;
        frontier.push([p.x, p.y]);
      }
    }
    if (!lowerIsBetter) {
      frontier.reverse();
    }
    return frontier;
  }, [filteredModels, xMode]);

  useEffect(() => {
    if (!chartContainerRef.current) return;
    if (!chartInstanceRef.current) {
      chartInstanceRef.current = echarts.init(chartContainerRef.current);
    }
    const chart = chartInstanceRef.current;

    const isXuan = theme === 'xuan';
    const textColor = isXuan ? '#221c15' : '#111827';
    const mutedColor = isXuan ? '#756654' : '#6b7280';
    const splitLineColor = isXuan ? 'rgba(124, 99, 66, 0.14)' : 'rgba(15, 23, 42, 0.06)';

    const xAxisName =
      xMode === 'cost'
        ? '单千次完整辨证成本（元，对数轴，越低越好）'
        : xMode === 'speed'
          ? '生成吞吐速度（Tokens / 秒，越高越好）'
          : '本地私有化最低显存（GB，对数轴，越低越好）';

    const seriesByCat = (['closed', 'open', 'tcm_vertical'] as const).map((cat) => {
      const catModels = filteredModels.filter((m) => m.category === cat);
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

      const labelPosById: Record<string, 'top' | 'bottom' | 'left' | 'right'> = {
        'deepseek-r1-tcm-rag': 'top',
        'gemini-3-pro-thinking': 'top',
        'deepseek-r1-base': 'right',
        'qwen3-235b-thinking': 'bottom',
        'claude-4-sonnet-think': 'top',
        'dayi-jinkui-v2': 'bottom',
        'gpt-5-standard': 'bottom',
        'qwen3-32b-tcm-sft': 'top',
        'glm-4-plus-tcm': 'right',
        'qwen3-14b-local': 'top',
        'zhongjing-7b-legacy': 'right',
        'llama-4-scout-std': 'right',
      };

      return {
        name: CATEGORY_COLORS[cat].label,
        type: 'scatter' as const,
        symbolSize: (val: number[]) => (val[3] === 1 ? 17 : 13),
        itemStyle: {
          color: CATEGORY_COLORS[cat].color,
          borderColor: isXuan ? '#fdfaf3' : '#ffffff',
          borderWidth: 2,
          shadowBlur: 6,
          shadowColor: 'rgba(0,0,0,0.12)',
        },
        label: {
          show: true,
          distance: 7,
          formatter: '{b}',
          fontSize: 11,
          color: textColor,
          fontFamily: isXuan ? '"Noto Serif SC", serif' : '"Noto Sans SC", sans-serif',
        },
        labelLayout: {
          moveOverlap: 'shiftY' as const,
        },
        data: catModels.map((m) => {
          const xVal =
            xMode === 'cost'
              ? m.engineering.cost_per_1k_consults_cny
              : xMode === 'speed'
                ? m.engineering.tokens_per_sec
                : (m.engineering.min_vram_gb ?? 0);
          return {
            name: compactName(m.name),
            value: [xVal, m.scores.overall, m.scores.l0_safety, m.rag_enabled ? 1 : 0],
            raw: m,
            label: {
              position: labelPosById[m.id] ?? 'top',
            },
          };
        }),
      };
    });

    const option: echarts.EChartsOption = {
      animationDuration: 400,
      grid: { left: 72, right: 64, top: 44, bottom: 54 },
      legend: {
        top: 6,
        left: 'center',
        textStyle: { color: mutedColor, fontSize: 12 },
      },
      tooltip: {
        trigger: 'item',
        backgroundColor: isXuan ? '#fffdf8' : '#ffffff',
        borderColor: isXuan ? '#d9c8a9' : '#cbd5e1',
        textStyle: { color: textColor, fontSize: 12 },
        formatter: (params: unknown) => {
          const p = params as { data?: { raw?: ClinicalModel } };
          const m = p.data?.raw;
          if (!m) return '';
          const safetyLabel =
            m.safety_status === 'pass'
              ? '<span style="color:#2c684f;font-weight:600">通过 L0 红线</span>'
              : m.safety_status === 'warning'
                ? '<span style="color:#b3741c;font-weight:600">安全预警</span>'
                : '<span style="color:#b33828;font-weight:600">触犯安全红线</span>';
          return `
            <div style="min-width:210px;line-height:1.65">
              <div style="font-weight:700;font-size:13px;margin-bottom:4px">${m.name}</div>
              <div>综合得分：<b>${m.scores.overall.toFixed(1)}</b> ｜ 理法方药：<b>${m.scores.l2_clinical_reasoning.toFixed(1)}</b></div>
              <div>扰动抗背题：<b>${m.scores.l2_perturbation.toFixed(1)}</b> ｜ 安全：${safetyLabel}</div>
              <hr style="margin:6px 0;border:none;border-top:1px solid ${splitLineColor}"/>
              <div>成本：<b>¥${m.engineering.cost_per_1k_consults_cny}/千次</b> ｜ 速度：<b>${m.engineering.tokens_per_sec} tok/s</b></div>
              <div>显存：<b>${m.engineering.min_vram_gb ? `${m.engineering.min_vram_gb} GB` : '云端 API'}</b> ｜ 协议：${m.thinking_mode}${m.rag_enabled ? ' + RAG' : ''}</div>
            </div>
          `;
        },
      },
      xAxis: {
        type: xMode === 'speed' ? 'value' : 'log',
        name: xAxisName,
        nameLocation: 'middle',
        nameGap: 34,
        nameTextStyle: { color: mutedColor, fontSize: 12, fontWeight: 500 },
        min: xMode === 'cost' ? 0.5 : xMode === 'vram' ? 4 : 30,
        max: xMode === 'cost' ? 140 : xMode === 'vram' ? 600 : 155,
        axisLabel: { color: mutedColor, fontSize: 11 },
        splitLine: { lineStyle: { color: splitLineColor, type: 'dashed' } },
        axisLine: { lineStyle: { color: splitLineColor } },
      },
      yAxis: {
        type: 'value',
        name: '中医综合得分（越高越好）',
        nameLocation: 'middle',
        nameGap: 48,
        nameTextStyle: { color: mutedColor, fontSize: 12, fontWeight: 500 },
        min: 62,
        max: 91,
        axisLabel: { color: mutedColor, fontSize: 11 },
        splitLine: { lineStyle: { color: splitLineColor, type: 'dashed' } },
      },
      series: [
        {
          name: '帕累托最优前沿',
          type: 'line',
          data: paretoPoints,
          symbol: 'none',
          itemStyle: {
            color: isXuan ? '#8c6d46' : '#2563eb',
          },
          lineStyle: {
            color: isXuan ? '#8c6d46' : '#2563eb',
            width: 1.8,
            type: 'dashed',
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
  }, [filteredModels, paretoPoints, theme, xMode]);

  useEffect(() => {
    return () => {
      chartInstanceRef.current?.dispose();
      chartInstanceRef.current = null;
    };
  }, []);

  async function handleExport() {
    setExporting(true);
    try {
      await exportElementAsPng(
        exportCardRef.current,
        `tcm-eval-clinical-pareto-${xMode}-${updatedAt}.png`,
        theme === 'xuan' ? '#f4ead6' : '#ffffff'
      );
    } finally {
      setExporting(false);
    }
  }

  return (
    <div ref={exportCardRef} className="surface-card rounded-2xl p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
            效能帕累托分布
          </h2>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
            综合得分 vs 推理成本 / 吞吐速度 / 本地显存；虚线为帕累托最优前沿
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2" data-export-ignore="true">
          <div
            className="inline-flex rounded-xl p-1 text-xs"
            style={{ backgroundColor: 'var(--bg-surface-alt)' }}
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
                className="rounded-lg px-2.5 py-1 font-medium transition-all cursor-pointer"
                style={{
                  backgroundColor: xMode === btn.id ? 'var(--bg-surface)' : 'transparent',
                  color: xMode === btn.id ? 'var(--text-primary)' : 'var(--text-secondary)',
                  boxShadow: xMode === btn.id ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                }}
              >
                {btn.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={exporting}
            onClick={handleExport}
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-opacity hover:opacity-80 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface-alt)',
              color: 'var(--text-primary)',
            }}
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>{exporting ? '导出中...' : '导出 PNG'}</span>
          </button>
        </div>
      </div>

      <div ref={chartContainerRef} className="mt-2 h-[370px] w-full sm:h-[400px]" />

      <div
        className="mt-1 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 text-[11px]"
        style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
      >
        <span>
          {xMode === 'vram'
            ? '* 私有化视图自动过滤仅支持云端 API 的闭源模型，方便医院信息科评估单卡/单机部署方案。'
            : '* 成本按平均单次完整四诊辨证（输入 800 tokens + 输出 1,200 tokens，含思考 token）估算。'}
        </span>
        <span className="font-mono">
          {SITE_CONFIG.watermark} · {updatedAt}
        </span>
      </div>
    </div>
  );
}
