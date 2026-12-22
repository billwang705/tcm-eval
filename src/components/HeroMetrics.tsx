import { Cpu, Database, Info, Layers, ShieldCheck } from 'lucide-react';
import type { EvalBundle } from '../hooks/useEvalData';

interface HeroMetricsProps {
  data: EvalBundle;
}

export function HeroMetrics({ data }: HeroMetricsProps) {
  const isDemo = data.clinical.meta.is_demo_data || data.ocr.meta.is_demo_data;
  const totalSamples = data.benchmarks.benchmarks.reduce((sum, b) => sum + b.total_samples, 0);
  const redlinePassCount = data.clinical.models.filter((m) => m.safety_status === 'pass').length;

  const stats = [
    {
      label: '纳评临床模型',
      value: `${data.clinical.models.length}`,
      sub: `${redlinePassCount} 款通过 L0 安全红线`,
      icon: ShieldCheck,
    },
    {
      label: '本地 OCR 模型',
      value: `${data.ocr.models.length}`,
      sub: `${data.ocr.categories.length} 类中医古籍与处方分型`,
      icon: Cpu,
    },
    {
      label: '基准集与锚点',
      value: `${data.benchmarks.benchmarks.length}`,
      sub: `${totalSamples.toLocaleString()} 条标准样本`,
      icon: Database,
    },
    {
      label: '闭源防污染比例',
      value: '70%',
      sub: '动态轮换 + 反事实扰动',
      icon: Layers,
    },
  ];

  return (
    <section className="space-y-4">
      {isDemo && (
        <div
          className="surface-inset flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-2 text-xs"
          style={{ color: 'var(--text-secondary)' }}
        >
          <div className="flex items-center gap-2">
            <Info className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} style={{ color: 'var(--accent-amber)' }} />
            <span>
              当前为演示基线数据（Demo Baseline），替换{' '}
              <code className="rounded bg-black/[0.05] px-1.5 py-0.5 font-mono text-[11px]">public/data/*.json</code>{' '}
              并将 <code className="rounded bg-black/[0.05] px-1.5 py-0.5 font-mono text-[11px]">is_demo_data</code> 设为{' '}
              <code className="rounded bg-black/[0.05] px-1.5 py-0.5 font-mono text-[11px]">false</code> 即切换实测榜单。
            </span>
          </div>
          <span className="font-mono text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
            {data.clinical.meta.updated_at}
          </span>
        </div>
      )}

      <div className="surface-card rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <h1 className="font-display text-xl font-bold sm:text-2xl" style={{ color: 'var(--text-primary)' }}>
              评测概览
            </h1>
            <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
              {data.clinical.meta.eval_protocol}
            </p>
          </div>
          <span className="font-mono text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
            Protocol {data.clinical.meta.version} · {data.clinical.meta.updated_at}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {stats.map((stat) => {
            const Icon = stat.icon;
            return (
              <div key={stat.label} className="surface-inset rounded-xl p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                    {stat.label}
                  </span>
                  <Icon className="h-4 w-4" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} />
                </div>
                <div
                  className="mt-2 font-display text-2xl font-semibold tabular-nums sm:text-[28px] sm:leading-none"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {stat.value}
                </div>
                <div className="mt-1.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  {stat.sub}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
