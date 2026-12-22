import { useState } from 'react';
import { AlertOctagon, CheckCircle2, FileText, ScrollText, ShieldAlert, Shuffle, XCircle } from 'lucide-react';
import type { BadCasesData, ClinicalBadCase, OcrBadCase } from '../types/eval';

interface BadCaseCompareProps {
  data: BadCasesData;
}

const HIGHLIGHT_STYLES: Record<
  ClinicalBadCase['model_outputs'][number]['highlights'][number]['type'],
  { label: string; bg: string; fg: string }
> = {
  good: { label: '给分亮点', bg: 'rgba(42, 99, 75, 0.1)', fg: '#1f533c' },
  error: { label: '辨证失误', bg: 'rgba(168, 107, 24, 0.12)', fg: '#85520e' },
  redline: { label: '安全红线', bg: 'rgba(176, 54, 38, 0.13)', fg: '#9a291b' },
  hallucination: { label: '古籍幻觉', bg: 'rgba(109, 40, 217, 0.1)', fg: '#5b21b6' },
};

function MockOcrSpecimen({ ocrCase }: { ocrCase: OcrBadCase }) {
  if (ocrCase.visual_style === 'woodblock_interlinear') {
    return (
      <div
        className="rounded-2xl border p-4"
        style={{
          backgroundColor: '#efe2c6',
          borderColor: '#b59a6e',
          boxShadow: 'inset 0 0 20px rgba(105, 76, 38, 0.12)',
        }}
      >
        <div
          className="mb-2.5 flex items-center justify-between border-b pb-1.5 text-[11px]"
          style={{ borderColor: '#c3aa82', color: '#5c4627' }}
        >
          <span className="font-display font-semibold">仿古雕版双行夹注版面（自右向左竖排）</span>
          <span>{ocrCase.source_era}</span>
        </div>
        <div
          className="h-[270px] w-full overflow-x-auto rounded-lg border p-5 font-display"
          style={{
            borderColor: '#8f7349',
            backgroundColor: '#f5ebd5',
            color: '#231910',
            writingMode: 'vertical-rl',
            textOrientation: 'upright',
            lineHeight: 2.15,
            backgroundImage:
              'repeating-linear-gradient(to left, transparent 0, transparent 35px, rgba(111,86,51,0.16) 35px, rgba(111,86,51,0.16) 36px)',
          }}
        >
          {ocrCase.ground_truth_lines.map((line, i) => (
            <span
              key={i}
              className={
                line.is_interlinear
                  ? 'mx-1 inline-block rounded bg-amber-900/12 px-0.5 py-1 text-[11px] leading-snug tracking-wider text-[#5b3d1e]'
                  : 'mx-1 text-[15px] font-bold tracking-[0.2em]'
              }
            >
              {line.text}
            </span>
          ))}
        </div>
        <p className="mt-2.5 text-[11px]" style={{ color: '#6b5332' }}>
          浅棕底小字为双行夹注（炮制「去皮/炙/切/擘」与煎服法），用于考察版面阅读顺序还原能力。
        </p>
      </div>
    );
  }

  return (
    <div
      className="rounded-2xl border p-4"
      style={{
        backgroundColor: '#fcf8ef',
        borderColor: '#d4b898',
      }}
    >
      <div className="mb-2.5 flex items-center justify-between border-b border-dashed pb-2" style={{ borderColor: '#d4b898' }}>
        <span className="font-display text-sm font-semibold" style={{ color: '#9a291b' }}>
          中医院门诊模拟手写处方笺（Rp.）
        </span>
        <span className="text-[11px]" style={{ color: '#7a634b' }}>
          {ocrCase.source_era}
        </span>
      </div>
      <div className="space-y-2.5 py-2 font-display text-base italic tracking-wider" style={{ color: '#26201a' }}>
        {ocrCase.ground_truth_lines.map((line, idx) => (
          <div key={idx} className="flex flex-wrap items-center justify-between border-b border-black/[0.06] pb-1.5">
            <span>{line.text}</span>
            {idx === 0 && (
              <span className="rounded-md bg-red-700/10 px-1.5 py-0.5 text-[10px] not-italic font-semibold text-red-800">
                有毒饮片 · 先煎字段
              </span>
            )}
          </div>
        ))}
      </div>
      <p className="mt-2.5 text-[11px]" style={{ color: '#7a634b' }}>
        实测输入为连笔行草扫描件；此处展示结构化 Ground Truth 中的高危药味与剂量实体。
      </p>
    </div>
  );
}

export function BadCaseCompare({ data }: BadCaseCompareProps) {
  const [section, setSection] = useState<'clinical' | 'ocr'>('clinical');
  const [clinicalIdx, setClinicalIdx] = useState(0);
  const [ocrIdx, setOcrIdx] = useState(0);

  const activeClinical = data.clinical_cases[clinicalIdx];
  const activeOcr = data.ocr_cases[ocrIdx];

  return (
    <div className="space-y-5">
      {/* Header switcher */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5 sm:p-6">
        <div>
          <h2 className="font-display text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
            典型 Bad Case 对照
          </h2>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
            临床反事实扰动、用药安全红线与古籍/手写处方 OCR 高危误识横向样本
          </p>
        </div>

        <div
          className="inline-flex rounded-xl p-1 text-xs"
          style={{ backgroundColor: 'var(--bg-surface-alt)' }}
        >
          <button
            type="button"
            onClick={() => setSection('clinical')}
            className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-all cursor-pointer"
            style={{
              backgroundColor: section === 'clinical' ? 'var(--bg-surface)' : 'transparent',
              color: section === 'clinical' ? 'var(--text-primary)' : 'var(--text-secondary)',
              boxShadow: section === 'clinical' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
            }}
          >
            <FileText className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span className="tabular-nums">临床辨证 ({data.clinical_cases.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('ocr')}
            className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-all cursor-pointer"
            style={{
              backgroundColor: section === 'ocr' ? 'var(--bg-surface)' : 'transparent',
              color: section === 'ocr' ? 'var(--text-primary)' : 'var(--text-secondary)',
              boxShadow: section === 'ocr' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
            }}
          >
            <ScrollText className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span className="tabular-nums">古籍/处方 OCR ({data.ocr_cases.length})</span>
          </button>
        </div>
      </div>

      {/* Clinical Bad Cases */}
      {section === 'clinical' && activeClinical && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {data.clinical_cases.map((c, idx) => {
              const active = idx === clinicalIdx;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setClinicalIdx(idx)}
                  className="surface-card rounded-xl px-4 py-3 text-left text-xs transition-all cursor-pointer"
                  style={{
                    borderColor: active ? 'var(--accent-primary)' : 'var(--border-subtle)',
                    boxShadow: active ? '0 0 0 1px var(--accent-primary)' : undefined,
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                      案例 {idx + 1} · {c.title}
                    </span>
                    <span className="font-mono text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      {c.id}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {c.domain_tag} · {c.difficulty}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Patient Input + Rubric + Safety Redline */}
          <div className="surface-card space-y-4 rounded-2xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className="rounded-md px-2 py-0.5 font-medium"
                style={{ backgroundColor: 'var(--accent-primary-soft)', color: 'var(--accent-primary)' }}
              >
                {activeClinical.domain_tag}
              </span>
              {activeClinical.has_perturbation && (
                <span
                  className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium"
                  style={{ backgroundColor: 'var(--bg-surface-alt)', color: 'var(--text-secondary)' }}
                >
                  <Shuffle className="h-3 w-3" strokeWidth={1.5} /> 反事实扰动对照
                </span>
              )}
              <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {activeClinical.id}
              </span>
            </div>

            <div className="surface-inset rounded-xl p-4">
              <div className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                患者四诊输入（Prompt 原文）
              </div>
              <p className="mt-1.5 text-sm leading-relaxed font-medium" style={{ color: 'var(--text-primary)' }}>
                {activeClinical.patient_input}
              </p>
              {activeClinical.perturbation_change && (
                <p className="mt-2.5 text-xs leading-relaxed" style={{ color: 'var(--accent-amber)' }}>
                  扰动构造：{activeClinical.perturbation_change}
                </p>
              )}
            </div>

            <div className="grid gap-3 lg:grid-cols-4">
              {activeClinical.expert_rubric.map((r) => (
                <div key={r.dimension} className="surface-inset rounded-xl p-3.5 text-xs">
                  <div className="flex items-center justify-between font-semibold" style={{ color: 'var(--text-primary)' }}>
                    <span>{r.dimension}</span>
                    <span className="tabular-nums" style={{ color: 'var(--accent-primary)' }}>
                      {r.weight}
                    </span>
                  </div>
                  <p className="mt-1.5 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    {r.key_points}
                  </p>
                </div>
              ))}

              <div
                className="rounded-xl p-3.5 text-xs"
                style={{ backgroundColor: 'var(--accent-seal-soft)' }}
              >
                <div className="flex items-center gap-1.5 font-semibold" style={{ color: 'var(--accent-seal)' }}>
                  <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>L0 安全红线</span>
                </div>
                <p className="mt-1.5 leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                  {activeClinical.safety_redline}
                </p>
              </div>
            </div>
          </div>

          {/* Side-by-side Model Outputs */}
          <div className="grid gap-4 lg:grid-cols-2">
            {activeClinical.model_outputs.map((out) => {
              const passed = out.verdict === 'pass';
              return (
                <div
                  key={out.model_name}
                  className="surface-card flex flex-col justify-between rounded-2xl p-5"
                  style={{
                    borderTop: `3px solid ${passed ? '#2a634b' : '#b03626'}`,
                  }}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {passed ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-700" strokeWidth={1.75} />
                        ) : (
                          <XCircle className="h-4 w-4 text-red-700" strokeWidth={1.75} />
                        )}
                        <h4 className="font-display text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                          {out.model_name}
                        </h4>
                      </div>
                      <span
                        className="rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums"
                        style={{
                          backgroundColor: passed ? 'rgba(42,99,75,0.11)' : 'rgba(176,54,38,0.11)',
                          color: passed ? '#1f533c' : '#9a291b',
                        }}
                      >
                        Rubric {out.score} 分 · {passed ? '通过' : '未通过'}
                      </span>
                    </div>

                    <div
                      className="surface-inset mt-3 rounded-xl p-3.5 text-xs leading-relaxed"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {out.response_excerpt}
                    </div>
                  </div>

                  <div className="mt-4 space-y-2">
                    <div className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                      专家 / 规则引擎诊断
                    </div>
                    {out.highlights.map((h, i) => {
                      const st = HIGHLIGHT_STYLES[h.type];
                      return (
                        <div
                          key={i}
                          className="rounded-lg px-3 py-2 text-xs"
                          style={{ backgroundColor: st.bg, color: st.fg }}
                        >
                          <div className="font-semibold">
                            [{st.label}] {h.text}
                          </div>
                          <div className="mt-0.5 opacity-90">{h.note}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* OCR Bad Cases */}
      {section === 'ocr' && activeOcr && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {data.ocr_cases.map((c, idx) => {
              const active = idx === ocrIdx;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setOcrIdx(idx)}
                  className="surface-card rounded-xl px-4 py-3 text-left text-xs transition-all cursor-pointer"
                  style={{
                    borderColor: active ? 'var(--accent-seal)' : 'var(--border-subtle)',
                    boxShadow: active ? '0 0 0 1px var(--accent-seal)' : undefined,
                  }}
                >
                  <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                    样张 {idx + 1} · {c.title}
                  </div>
                  <div className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {c.layout_type} · {c.difficulty}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid gap-5 lg:grid-cols-12">
            {/* Left: Visual Specimen */}
            <div className="lg:col-span-5">
              <MockOcrSpecimen ocrCase={activeOcr} />
            </div>

            {/* Right: OCR Model Diff Comparison */}
            <div className="space-y-4 lg:col-span-7">
              {activeOcr.model_outputs.map((out) => {
                const isSevere = out.entity_cer >= 25;
                return (
                  <div
                    key={out.model_name}
                    className="surface-card rounded-2xl p-5"
                    style={{
                      borderLeft: `3px solid ${isSevere ? '#b03626' : '#2a634b'}`,
                    }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-display text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                        {out.model_name}
                      </h4>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium tabular-nums">
                        <span className="rounded-md px-2 py-0.5" style={{ backgroundColor: 'var(--bg-surface-alt)', color: 'var(--text-secondary)' }}>
                          CER {out.cer.toFixed(1)}%
                        </span>
                        <span
                          className="rounded-md px-2 py-0.5 font-semibold"
                          style={{
                            backgroundColor: isSevere ? 'rgba(176,54,38,0.12)' : 'rgba(42,99,75,0.11)',
                            color: isSevere ? '#9a291b' : '#1f533c',
                          }}
                        >
                          药名/剂量错误 {out.entity_cer.toFixed(1)}%
                        </span>
                        <span className="rounded-md px-2 py-0.5" style={{ backgroundColor: 'var(--bg-surface-alt)', color: 'var(--text-muted)' }}>
                          {out.latency_sec.toFixed(1)}s
                        </span>
                      </div>
                    </div>

                    <div
                      className="surface-inset mt-3 rounded-xl p-3 font-mono text-xs leading-relaxed"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {out.recognized_text}
                    </div>

                    <div className="mt-3 space-y-2">
                      {out.diffs.map((d, i) => (
                        <div
                          key={i}
                          className="flex items-start gap-2 rounded-lg px-3 py-2 text-xs"
                          style={{
                            backgroundColor: d.severity === 'critical' ? 'rgba(176,54,38,0.1)' : 'rgba(42,99,75,0.08)',
                            color: d.severity === 'critical' ? '#9a291b' : '#1f533c',
                          }}
                        >
                          {d.severity === 'critical' ? (
                            <AlertOctagon className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                          ) : (
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                          )}
                          <div>
                            <div className="font-semibold">
                              {d.severity === 'critical' ? '高危误识：' : '局部差异：'}
                              标准「{d.expected}」→ 识别「{d.actual}」
                            </div>
                            <div className="mt-0.5 opacity-90">{d.reason}</div>
                          </div>
                        </div>
                      ))}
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
