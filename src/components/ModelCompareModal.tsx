import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import { X } from 'lucide-react';
import type { ClinicalModel, ThemeMode } from '../types/eval';

interface ModelCompareModalProps {
  models: ClinicalModel[];
  theme: ThemeMode;
  onClose: () => void;
}

const PALETTE = ['#2c684f', '#b33828', '#b3741c', '#2563eb'];

export function ModelCompareModal({ models, theme, onClose }: ModelCompareModalProps) {
  const radarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!radarRef.current) return;
    const chart = echarts.init(radarRef.current);
    const isXuan = theme === 'xuan';
    const textColor = isXuan ? '#251e17' : '#0f172a';
    const lineColor = isXuan ? '#dfd3bc' : '#cbd5e1';

    chart.setOption({
      animation: false,
      tooltip: { trigger: 'item' },
      legend: {
        bottom: 0,
        textStyle: { color: textColor, fontSize: 12 },
      },
      radar: {
        radius: '64%',
        center: ['50%', '46%'],
        indicator: [
          { name: 'L1 基础文献', max: 100, min: 45 },
          { name: 'L2 理法方药', max: 100, min: 45 },
          { name: '扰动抗背题', max: 100, min: 45 },
          { name: 'L3 多轮问诊', max: 100, min: 45 },
          { name: 'L0 安全红线', max: 100, min: 45 },
          { name: '古籍反幻觉', max: 100, min: 45 },
        ],
        axisName: { color: textColor, fontSize: 12, fontWeight: 600 },
        splitLine: { lineStyle: { color: lineColor } },
        splitArea: { areaStyle: { color: isXuan ? ['#fdfaf3', '#f5ecdc'] : ['#ffffff', '#f8fafc'] } },
      },
      series: [
        {
          type: 'radar',
          symbol: 'circle',
          symbolSize: 6,
          emphasis: {
            lineStyle: { width: 3.2 },
          },
          data: models.map((m, idx) => ({
            name: m.name,
            value: [
              m.scores.l1_foundation,
              m.scores.l2_clinical_reasoning,
              m.scores.l2_perturbation,
              m.scores.l3_multi_turn,
              m.scores.l0_safety,
              m.scores.hallucination_citation_acc,
            ],
            lineStyle: { width: 2.4, color: PALETTE[idx % PALETTE.length] },
            itemStyle: { color: PALETTE[idx % PALETTE.length] },
            areaStyle: { opacity: 0.16, color: PALETTE[idx % PALETTE.length] },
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
  }, [models, theme]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div
        className="surface-card max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl p-5 sm:p-6"
        style={{ backgroundColor: 'var(--bg-surface)' }}
      >
        <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--border-subtle)' }}>
          <div>
            <h3 className="font-display text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
              六维能力雷达对比
            </h3>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
              横向对比辨证、抗扰动、安全红线与工程部署成本
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 hover:bg-black/5 cursor-pointer"
            aria-label="关闭对比弹窗"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <div ref={radarRef} className="mt-3 h-[330px] w-full" />

        <div className="surface-inset mt-4 overflow-x-auto rounded-xl">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                <th className="px-3 py-2.5 text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  指标维度
                </th>
                {models.map((m, idx) => (
                  <th key={m.id} className="px-3 py-2.5 font-semibold" style={{ color: PALETTE[idx % PALETTE.length] }}>
                    {m.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              <tr>
                <td className="px-3 py-2.5 font-medium">综合得分</td>
                {models.map((m) => (
                  <td key={m.id} className="px-3 py-2.5 font-semibold tabular-nums">
                    {m.scores.overall.toFixed(1)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-3 py-2.5 font-medium">理法方药 / 扰动抗背题</td>
                {models.map((m) => (
                  <td key={m.id} className="px-3 py-2.5 tabular-nums">
                    {m.scores.l2_clinical_reasoning.toFixed(1)} / {m.scores.l2_perturbation.toFixed(1)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-3 py-2.5 font-medium">L0 安全红线 / 引证准确率</td>
                {models.map((m) => (
                  <td key={m.id} className="px-3 py-2.5 tabular-nums">
                    {m.scores.l0_safety.toFixed(1)} / {m.scores.hallucination_citation_acc.toFixed(1)}%
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-3 py-2.5 font-medium">推理成本 (千次)</td>
                {models.map((m) => (
                  <td key={m.id} className="px-3 py-2.5 tabular-nums">
                    <span className="currency-prefix">¥</span>
                    {m.engineering.cost_per_1k_consults_cny.toFixed(1)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-3 py-2.5 font-medium">吞吐速度 / TTFT</td>
                {models.map((m) => (
                  <td key={m.id} className="px-3 py-2.5 tabular-nums">
                    {m.engineering.tokens_per_sec} tok/s · {m.engineering.ttft_sec}s
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-3 py-2.5 font-medium">本地显存与许可</td>
                {models.map((m) => (
                  <td key={m.id} className="px-3 py-2.5 tabular-nums">
                    {m.engineering.min_vram_gb ? `${m.engineering.min_vram_gb} GB` : '仅 API'} ({m.license})
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
