import { useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, Lock, Shield, Terminal, Unlock } from 'lucide-react';
import type { BenchmarkDirectoryData, BenchmarkEntry } from '../types/eval';

interface BenchmarkDirectoryProps {
  data: BenchmarkDirectoryData;
}

const TRACK_LABELS: Record<BenchmarkEntry['track'], { label: string; dot: string }> = {
  clinical_llm: { label: '临床推理', dot: '#2a634b' },
  safety: { label: '安全红线', dot: '#b03626' },
  ocr_vision: { label: '古籍/处方 OCR', dot: '#a86b18' },
  rag_retrieval: { label: 'RAG 检索', dot: '#2563eb' },
  open_anchor: { label: '开源/行标锚点', dot: '#6b7280' },
};

export function BenchmarkDirectory({ data }: BenchmarkDirectoryProps) {
  const [trackFilter, setTrackFilter] = useState<'all' | BenchmarkEntry['track']>('all');
  const [selected, setSelected] = useState<BenchmarkEntry>(data.benchmarks[0]);

  const filtered = useMemo(() => {
    if (trackFilter === 'all') return data.benchmarks;
    return data.benchmarks.filter((b) => b.track === trackFilter);
  }, [data.benchmarks, trackFilter]);

  return (
    <div className="space-y-5">
      <div className="surface-card rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
          <div>
            <h2 className="font-display text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
              基准目录与协议溯源
            </h2>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
              样本规模、公开/闭源防污染比例、Prompt 协议与裁判一致率
            </p>
          </div>

          <div
            className="flex flex-wrap gap-1 rounded-xl p-1 text-xs"
            style={{ backgroundColor: 'var(--bg-surface-alt)' }}
          >
            {(['all', 'clinical_llm', 'safety', 'ocr_vision', 'rag_retrieval', 'open_anchor'] as const).map((t) => {
              const active = trackFilter === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTrackFilter(t)}
                  className="rounded-lg px-2.5 py-1 font-medium transition-all cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    boxShadow: active ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                  }}
                >
                  {t === 'all' ? '全部' : TRACK_LABELS[t].label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left: Benchmark Cards List */}
        <div className="space-y-3 lg:col-span-5">
          {filtered.map((b) => {
            const active = selected?.id === b.id;
            const meta = TRACK_LABELS[b.track];
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => setSelected(b)}
                className="surface-card block w-full rounded-2xl p-4 text-left transition-all cursor-pointer"
                style={{
                  borderColor: active ? 'var(--accent-primary)' : 'var(--border-subtle)',
                  boxShadow: active ? '0 0 0 1px var(--accent-primary)' : undefined,
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 font-medium" style={{ color: 'var(--text-secondary)' }}>
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: meta.dot }} />
                      {meta.label}
                    </span>
                    <span style={{ color: 'var(--text-muted)' }}>·</span>
                    <span style={{ color: 'var(--text-muted)' }}>{b.origin}</span>
                    <span className="font-mono text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      {b.version}
                    </span>
                  </div>
                  <span className="font-mono text-xs font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                    {b.total_samples.toLocaleString()}
                  </span>
                </div>

                <h3 className="mt-2 font-display text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                  {b.name}
                </h3>
                <p className="mt-1 line-clamp-2 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {b.summary}
                </p>

                {/* Anti-contamination public/private bar */}
                <div className="mt-3">
                  <div className="flex items-center justify-between text-[10px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    <span className="flex items-center gap-1">
                      <Unlock className="h-3 w-3" strokeWidth={1.5} /> 公开 {b.public_ratio}%
                    </span>
                    <span className="flex items-center gap-1">
                      <Lock className="h-3 w-3" strokeWidth={1.5} /> 闭源 {b.private_ratio}%
                    </span>
                  </div>
                  <div className="mt-1 flex h-1 overflow-hidden rounded-full bg-black/[0.07]">
                    <div style={{ width: `${b.public_ratio}%`, backgroundColor: '#4c8c6f' }} />
                    <div style={{ width: `${b.private_ratio}%`, backgroundColor: '#b03626' }} />
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Right: Sticky Protocol & Provenance Inspector */}
        <div className="lg:col-span-7">
          {selected && (
            <div className="surface-card sticky top-20 space-y-5 rounded-2xl p-5 sm:p-6">
              <div className="border-b pb-4" style={{ borderColor: 'var(--border-subtle)' }}>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium" style={{ color: 'var(--text-secondary)' }}>
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: TRACK_LABELS[selected.track].dot }} />
                    {TRACK_LABELS[selected.track].label}
                  </span>
                  <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {selected.id} · {selected.version} · {selected.updated_at}
                  </span>
                </div>
                <h3 className="mt-2 font-display text-lg font-bold sm:text-xl" style={{ color: 'var(--text-primary)' }}>
                  {selected.name}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
                  {selected.summary}
                </p>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {selected.languages_modalities.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md px-2 py-0.5 text-[11px]"
                      style={{
                        backgroundColor: 'var(--bg-surface-alt)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              {/* Borderless inset boxes */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="surface-inset rounded-xl p-4 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold" style={{ color: 'var(--text-primary)' }}>
                    <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} style={{ color: 'var(--accent-primary)' }} />
                    <span>评分与校准</span>
                  </div>
                  <p className="mt-1.5 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    {selected.evaluation_method}
                  </p>
                  {selected.judge_agreement && (
                    <p className="mt-1.5 font-medium" style={{ color: 'var(--accent-primary)' }}>
                      {selected.judge_agreement}
                    </p>
                  )}
                </div>

                <div className="surface-inset rounded-xl p-4 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold" style={{ color: 'var(--text-primary)' }}>
                    <Shield className="h-3.5 w-3.5" strokeWidth={1.5} style={{ color: 'var(--accent-seal)' }} />
                    <span>防刷题与抗污染</span>
                  </div>
                  <p className="mt-1.5 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    {selected.anti_contamination}
                  </p>
                </div>
              </div>

              {/* Subtasks table */}
              <div>
                <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  <BookOpen className="h-3.5 w-3.5" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} />
                  <span className="tabular-nums">子任务构成（共 {selected.total_samples.toLocaleString()} 条）</span>
                </div>
                <div className="surface-inset overflow-hidden rounded-xl">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-muted)' }}>
                        <th className="px-3 py-2 text-[11px] font-medium">子任务</th>
                        <th className="px-3 py-2 text-[11px] font-medium">样本数</th>
                        <th className="px-3 py-2 text-[11px] font-medium">主评指标</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selected.subtasks.map((st, idx) => (
                        <tr
                          key={st.name}
                          style={{
                            borderBottom: idx < selected.subtasks.length - 1 ? '1px solid var(--border-subtle)' : 'none',
                          }}
                        >
                          <td className="px-3 py-2.5 font-medium">{st.name}</td>
                          <td className="px-3 py-2.5 tabular-nums">{st.count.toLocaleString()}</td>
                          <td className="px-3 py-2.5" style={{ color: 'var(--text-secondary)' }}>
                            {st.metric}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Prompt Protocol */}
              <div>
                <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  <Terminal className="h-3.5 w-3.5" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} />
                  <span>评测 Prompt 协议</span>
                </div>
                <pre
                  className="surface-inset overflow-x-auto whitespace-pre-wrap rounded-xl p-4 font-mono text-[11px] leading-relaxed"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {selected.prompt_protocol}
                </pre>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                <span>许可协议：{selected.license ?? '待公示'}</span>
                <span className="font-mono">datasets/schema/</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
