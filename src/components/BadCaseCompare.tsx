import { Fragment, type ReactNode, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Link2,
  ShieldAlert,
  Shuffle,
  XCircle,
} from 'lucide-react';
import { SITE_CONFIG } from '../config/site';
import type { BadCasesData, ClinicalBadCase, OcrBadCase } from '../types/eval';
import { resolveItemSource, SOURCE_META_MAP } from '../utils/formatters';
import { FSelect } from './FSelect';
import { ModelIcon } from './ModelIcon';

interface BadCaseCompareProps {
  data: BadCasesData;
  initialSection?: 'clinical' | 'ocr';
  initialCaseId?: string;
  onRouteSync?: (group: 'clinical' | 'ocr', caseId?: string) => void;
  onBackToTrack?: (track: 'clinical' | 'ocr') => void;
}

const CLINICAL_HIGHLIGHT_STYLES: Record<
  ClinicalBadCase['model_outputs'][number]['highlights'][number]['type'],
  { label: string; bg: string; fg: string; border: string }
> = {
  good: { label: '给分要点', bg: '#eff7f3', fg: '#144b3f', border: '#144b3f' },
  error: { label: '辨证失误', bg: '#fbebcd', fg: '#7c4d0b', border: '#936018' },
  redline: { label: '安全红线', bg: '#ffe4de', fg: '#9a291b', border: '#ab3a29' },
  hallucination: { label: '古籍幻觉', bg: '#f5ebfa', fg: '#5b21b6', border: '#7c3aed' },
};

async function copyPlainText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    return true;
  } catch {
    return false;
  }
}

interface WoodblockColumn {
  mainText: string;
  shortNote?: string;
  longDualLines?: [string, string];
}

/**
 * Groups `ground_truth_lines` into right-to-left traditional vertical woodblock columns:
 * - Splits full-width space (`　`) separated main clauses into adjacent vertical columns;
 * - Binds short `is_interlinear` notes (`<= 6` chars, e.g. `去皮`, `炙`, `切`, `擘`) below the preceding column;
 * - Splits long `is_interlinear` instructions into paired right/left double-line subcolumns.
 */
function buildWoodblockColumns(ocrCase: OcrBadCase): {
  columns: WoodblockColumn[];
  missingChars: Set<string>;
} {
  const columns: WoodblockColumn[] = [];
  const missingChars = new Set<string>();

  for (const out of ocrCase.model_outputs) {
    for (const d of out.diffs) {
      if (d.expected && d.actual && d.expected.length > d.actual.length && d.expected.endsWith(d.actual)) {
        const dropped = d.expected.slice(0, d.expected.length - d.actual.length).trim();
        for (const ch of dropped) missingChars.add(ch);
      }
    }
  }

  for (const line of ocrCase.ground_truth_lines) {
    const raw = line.text.trim();
    if (!raw) continue;

    if (!line.is_interlinear) {
      const parts = raw.split(/[\u3000\s]+/).filter(Boolean);
      for (const p of parts) {
        columns.push({ mainText: p });
      }
    } else if (raw.length <= 6 && columns.length > 0 && !columns[columns.length - 1].shortNote) {
      columns[columns.length - 1].shortNote = raw;
    } else {
      const mid = Math.ceil(raw.length / 2);
      columns.push({
        mainText: '',
        longDualLines: [raw.slice(0, mid), raw.slice(mid)],
      });
    }
  }

  return { columns, missingChars };
}

function buildHorizontalTranscription(ocrCase: OcrBadCase): string {
  if (ocrCase.visual_style === 'woodblock_interlinear') {
    const { columns } = buildWoodblockColumns(ocrCase);
    const segments: string[] = [];
    for (const col of columns) {
      if (col.longDualLines) {
        segments.push(`${col.longDualLines[0]}${col.longDualLines[1]}`);
      } else if (col.shortNote) {
        segments.push(`${col.mainText}（${col.shortNote}）`);
      } else if (col.mainText) {
        segments.push(col.mainText);
      }
    }
    return segments.join('　');
  }
  return ocrCase.ground_truth_lines.map((l) => l.text).join('　');
}

type DiffSpanKind = 'plain' | 'missing' | 'wrong' | 'misplaced';

interface DiffToken {
  kind: DiffSpanKind;
  text: string;
}

/**
 * Deterministically highlights `recognized_text` using ONLY declared `out.diffs`
 * and reliable exact-context alignment against `ground_truth_lines` (never guesses).
 * Missing-character placeholders (`kind === 'missing'`) render with `user-select: none`
 * and copy buttons always copy raw `out.recognized_text`.
 */
function buildOcrDiffTokens(
  ocrCase: OcrBadCase,
  out: OcrBadCase['model_outputs'][number]
): DiffToken[] {
  const text = out.recognized_text;
  type Mark = { start: number; end: number; kind: 'wrong' | 'misplaced'; insertMissingBefore?: boolean };
  const marks: Mark[] = [];
  const missingInsertPositions = new Set<number>();

  const gtJoined = ocrCase.ground_truth_lines.map((l) => l.text).join(' ');

  for (const d of out.diffs) {
    const exp = d.expected.trim();
    const act = d.actual.trim();
    if (!exp || !act || exp === act) continue;

    // 1. Misplaced interlinear block quoted in `actual` (e.g. “去皮炙切擘”)
    const quoted = /[“"「]([^”"」]+)[”"」]/.exec(act);
    if (quoted && (act.includes('错位') || act.includes('合并') || act.includes('脱离'))) {
      const phrase = quoted[1];
      const idx = text.indexOf(phrase);
      if (idx >= 0) {
        marks.push({ start: idx, end: idx + phrase.length, kind: 'misplaced' });
      }
      continue;
    }

    // 2. Missing prefix character with unambiguous context (e.g. expected="㕮咀", actual="咀")
    if (exp.length > act.length && exp.endsWith(act)) {
      const gtIdx = gtJoined.indexOf(exp);
      const leftCtx = gtIdx >= 2 ? gtJoined.slice(gtIdx - 2, gtIdx) : '';
      const searchTarget = leftCtx ? `${leftCtx}${act}` : act;
      const found = text.indexOf(searchTarget);
      if (found >= 0) {
        missingInsertPositions.add(found + leftCtx.length);
      }
      continue;
    }

    // 3. Slash-separated parallel phrase pairs (e.g. "炒白术 / 茯苓 / 生白芍" -> "炒白米 / 茯芩 / 生白药")
    const expParts = exp.split(/\s*\/\s*/);
    const actParts = act.split(/\s*\/\s*/);
    if (expParts.length > 1 && expParts.length === actParts.length) {
      for (let p = 0; p < expParts.length; p++) {
        const ep = expParts[p];
        const ap = actParts[p];
        const pos = text.indexOf(ap);
        if (pos >= 0 && ep.length === ap.length) {
          for (let c = 0; c < ap.length; c++) {
            if (ep[c] !== ap[c]) {
              marks.push({ start: pos + c, end: pos + c + 1, kind: 'wrong' });
            }
          }
        } else if (pos >= 0 && ep !== ap) {
          marks.push({ start: pos, end: pos + ap.length, kind: 'wrong' });
        }
      }
      continue;
    }

    // 4. Equal-length substitution (e.g. expected="適寒溫", actual="通寒溫")
    if (exp.length === act.length) {
      const pos = text.indexOf(act);
      if (pos >= 0) {
        for (let c = 0; c < act.length; c++) {
          if (exp[c] !== act[c]) {
            marks.push({ start: pos + c, end: pos + c + 1, kind: 'wrong' });
          }
        }
        continue;
      }
    }

    // 5. Prefix/token substitution (e.g. "淡附片 9g（先煎60分钟）" -> "淡附片 90g（漏识先煎）")
    const actClean = act.replace(/（[^）]*漏[^）]*）$/, '').trim();
    if (actClean && text.includes(actClean)) {
      const pos = text.indexOf(actClean);
      const expTokens = exp.replace(/（.*?）/g, '').trim().split(/\s+/);
      const actTokens = actClean.split(/\s+/);
      let cursor = pos;
      for (let t = 0; t < actTokens.length; t++) {
        const tok = actTokens[t];
        const tokIdx = text.indexOf(tok, cursor);
        if (tokIdx >= 0) {
          if (expTokens[t] && expTokens[t] !== tok) {
            marks.push({ start: tokIdx, end: tokIdx + tok.length, kind: 'wrong' });
          }
          cursor = tokIdx + tok.length;
        }
      }
      if (act.includes('漏')) {
        missingInsertPositions.add(pos + actClean.length);
      }
    }
  }

  // Ground-truth exact 3-char context single-character substitution check (e.g. 右五味㕮咀 -> 右五味咬咀, 炙甘草 -> 灸甘草)
  for (const line of ocrCase.ground_truth_lines) {
    const clauses = line.text.split(/[\u3000\s]+/).filter((s) => s.length >= 3);
    for (const cl of clauses) {
      for (let i = 0; i < cl.length; i++) {
        const pre = cl.slice(Math.max(0, i - 2), i);
        const post = cl.slice(i + 1, Math.min(cl.length, i + 3));
        if (pre.length + post.length < 2) continue;
        const re = new RegExp(`${pre.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(.)${post.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
        const match = re.exec(text);
        if (match && match[1] !== cl[i]) {
          const wrongPos = match.index + pre.length;
          if (!marks.some((m) => wrongPos >= m.start && wrongPos < m.end)) {
            marks.push({ start: wrongPos, end: wrongPos + 1, kind: 'wrong' });
          }
        }
      }
    }
  }

  // Assemble clean non-overlapping token stream across `text`
  const charKind: ('plain' | 'wrong' | 'misplaced')[] = Array(text.length).fill('plain');
  for (const m of marks) {
    for (let i = Math.max(0, m.start); i < Math.min(text.length, m.end); i++) {
      charKind[i] = m.kind;
    }
  }

  const tokens: DiffToken[] = [];
  for (let i = 0; i < text.length; i++) {
    if (missingInsertPositions.has(i)) {
      tokens.push({ kind: 'missing', text: ' ' });
    }
    const k = charKind[i];
    const prev = tokens[tokens.length - 1];
    if (prev && prev.kind === k) {
      prev.text += text[i];
    } else {
      tokens.push({ kind: k, text: text[i] });
    }
  }
  if (missingInsertPositions.has(text.length)) {
    tokens.push({ kind: 'missing', text: ' ' });
  }

  return tokens;
}

function cleanDisplayModelName(rawName: string): string {
  return rawName.replace(/（模拟输出示例）|（模拟失误对比）/g, '').trim();
}

export function BadCaseCompare({
  data,
  initialSection,
  initialCaseId,
  onRouteSync,
  onBackToTrack,
}: BadCaseCompareProps) {
  const [section, setSection] = useState<'clinical' | 'ocr'>(() => initialSection ?? 'clinical');
  const [clinicalIdx, setClinicalIdx] = useState<number>(() => {
    if (initialSection === 'clinical' && initialCaseId) {
      const found = data.clinical_cases.findIndex((c) => c.id === initialCaseId);
      if (found >= 0) return found;
    }
    return 0;
  });
  const [ocrIdx, setOcrIdx] = useState<number>(() => {
    if (initialSection === 'ocr' && initialCaseId) {
      const found = data.ocr_cases.findIndex((c) => c.id === initialCaseId);
      if (found >= 0) return found;
    }
    return 0;
  });
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Respond when parent navigates (e.g. from OCR `识别错例` button, bare `#cases`, or deep link)
  useEffect(() => {
    if (!initialSection) {
      setSection('clinical');
      setClinicalIdx(0);
      return;
    }
    setSection(initialSection);
    if (initialSection === 'ocr') {
      const idx = initialCaseId ? data.ocr_cases.findIndex((c) => c.id === initialCaseId) : 0;
      setOcrIdx(idx >= 0 ? idx : 0);
    } else {
      const idx = initialCaseId ? data.clinical_cases.findIndex((c) => c.id === initialCaseId) : 0;
      setClinicalIdx(idx >= 0 ? idx : 0);
    }
  }, [initialSection, initialCaseId, data.ocr_cases, data.clinical_cases]);

  // Clear ephemeral copy badge whenever case or section changes (zero stale state)
  useEffect(() => {
    setCopiedKey(null);
  }, [section, clinicalIdx, ocrIdx]);

  const activeList = section === 'clinical' ? data.clinical_cases : data.ocr_cases;
  const activeIdx = section === 'clinical' ? clinicalIdx : ocrIdx;
  const activeClinical = data.clinical_cases[clinicalIdx] ?? null;
  const activeOcr = data.ocr_cases[ocrIdx] ?? null;
  const currentCaseId = section === 'clinical' ? activeClinical?.id : activeOcr?.id;

  const syncRoute = (nextGroup: 'clinical' | 'ocr', nextCaseId?: string) => {
    onRouteSync?.(nextGroup, nextCaseId);
  };

  const handleSelectGroup = (nextGroup: 'clinical' | 'ocr') => {
    setSection(nextGroup);
    const targetId =
      nextGroup === 'clinical'
        ? data.clinical_cases[clinicalIdx]?.id
        : data.ocr_cases[ocrIdx]?.id;
    syncRoute(nextGroup, targetId);
  };

  const handleStep = (delta: -1 | 1) => {
    const next = Math.max(0, Math.min(activeList.length - 1, activeIdx + delta));
    if (section === 'clinical') {
      setClinicalIdx(next);
      syncRoute('clinical', data.clinical_cases[next]?.id);
    } else {
      setOcrIdx(next);
      syncRoute('ocr', data.ocr_cases[next]?.id);
    }
  };

  const handleCopyWithFeedback = async (key: string, text: string) => {
    const ok = await copyPlainText(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    }
  };

  const handleShareCase = async () => {
    const params = new URLSearchParams();
    params.set('group', section);
    if (currentCaseId) params.set('case', currentCaseId);
    const shareUrl = `${window.location.origin}${window.location.pathname}#cases?${params.toString()}`;
    await handleCopyWithFeedback('share-link', shareUrl);
  };

  const woodblockSpec = useMemo(
    () => (activeOcr && activeOcr.visual_style === 'woodblock_interlinear' ? buildWoodblockColumns(activeOcr) : null),
    [activeOcr]
  );

  const ocrHorizontalRef = useMemo(
    () => (activeOcr ? buildHorizontalTranscription(activeOcr) : ''),
    [activeOcr]
  );

  const renderMissingBox = (key: string | number) => (
    <span
      key={key}
      aria-label="漏字位置示意"
      title="漏字位置（复制文本时不会带入此方框占位符）"
      className="mx-0.5 inline-block h-[18px] w-[15px] translate-y-[3px] select-none rounded-[1px]"
      style={{
        backgroundColor: '#fbebcd',
        border: '1px solid #d59546',
      }}
    />
  );

  const renderHighlightedOcrText = (
    ocrCase: OcrBadCase,
    out: OcrBadCase['model_outputs'][number]
  ): ReactNode => {
    const tokens = buildOcrDiffTokens(ocrCase, out).map((t) => ({ ...t }));
    const nodes: ReactNode[] = [];

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];

      // Bind missing-character box with adjacent non-whitespace context so `[□]` and its partner
      // character (e.g. `右五味[□]咀` or `90g[□]`) never split across line breaks while preserving exact text nodes.
      if (tok.kind === 'missing') {
        let prefix = '';
        let suffix = '';

        const prev = i > 0 ? tokens[i - 1] : null;
        if (prev && prev.kind === 'plain' && prev.text.length > 0 && !/\s$/.test(prev.text)) {
          const match = /(\S{1,4})$/.exec(prev.text);
          if (match) {
            prefix = match[1];
            prev.text = prev.text.slice(0, prev.text.length - prefix.length);
            if (nodes.length > 0) {
              nodes[nodes.length - 1] = prev.text ? <Fragment key={`p-${i - 1}`}>{prev.text}</Fragment> : null;
            }
          }
        }

        const next = i + 1 < tokens.length ? tokens[i + 1] : null;
        if (next && next.kind === 'plain' && next.text.length > 0 && !/^\s/.test(next.text)) {
          const firstCp = Array.from(next.text)[0] ?? '';
          suffix = firstCp;
          next.text = next.text.slice(firstCp.length);
        }

        nodes.push(
          <span key={`m-wrap-${i}`} className="inline-block whitespace-nowrap">
            {prefix}
            {renderMissingBox(`m-${i}`)}
            {suffix}
          </span>
        );
        continue;
      }

      if (tok.kind === 'wrong') {
        nodes.push(
          <mark
            key={i}
            title="错字"
            className="rounded-[2px] px-0.5 py-0.5 font-semibold whitespace-nowrap"
            style={{ backgroundColor: '#ffe4de', color: '#9a291b' }}
          >
            {tok.text}
          </mark>
        );
        continue;
      }

      if (tok.kind === 'misplaced') {
        nodes.push(
          <mark
            key={i}
            title="双行夹注错位"
            className="rounded-[2px] px-1 py-0.5 font-medium"
            style={{ backgroundColor: '#dff2ea', color: '#103b34' }}
          >
            {tok.text}
          </mark>
        );
        continue;
      }

      if (tok.text) {
        nodes.push(<Fragment key={i}>{tok.text}</Fragment>);
      }
    }

    return nodes;
  };

  const activeSource =
    section === 'clinical'
      ? resolveItemSource(activeClinical?.source_type, data.meta.is_demo_data)
      : resolveItemSource(activeOcr?.source_type, data.meta.is_demo_data);
  const activeSourceMeta = SOURCE_META_MAP[activeSource];

  return (
    <div>
      {/* Toolbar (y = 252..325 on 1440px desktop) */}
      <div className="f-toolbar">
        {/* Left Group Switchers */}
        <div role="tablist" aria-label="典型错例分组" className="flex items-center gap-7">
          <button
            type="button"
            role="tab"
            aria-selected={section === 'clinical'}
            data-active={section === 'clinical'}
            onClick={() => handleSelectGroup('clinical')}
            className="f-view-tab tabular-nums"
          >
            <span>临床辨证</span>
            <span className="text-[14px] font-normal" style={{ color: 'var(--f-secondary)' }}>
              {data.clinical_cases.length}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={section === 'ocr'}
            data-active={section === 'ocr'}
            onClick={() => handleSelectGroup('ocr')}
            className="f-view-tab tabular-nums"
          >
            <span>古籍与处方 OCR</span>
            <span className="text-[14px] font-normal" style={{ color: 'var(--f-secondary)' }}>
              {data.ocr_cases.length}
            </span>
          </button>
        </div>

        {/* Middle Case Picker + Right Prev / Counter / Next / Share */}
        <div className="flex flex-1 flex-wrap items-center justify-end gap-x-3.5 gap-y-2.5">
          <FSelect
            value={String(activeIdx)}
            onChange={(e) => {
              const idx = Number(e.target.value);
              if (section === 'clinical') {
                setClinicalIdx(idx);
                syncRoute('clinical', data.clinical_cases[idx]?.id);
              } else {
                setOcrIdx(idx);
                syncRoute('ocr', data.ocr_cases[idx]?.id);
              }
            }}
            ariaLabel="选择当前组内的具体错例"
            maxWidthClass="max-w-[240px] sm:max-w-[310px]"
            prefixIcon={
              <BookOpen
                aria-hidden="true"
                className="h-4 w-4 shrink-0"
                strokeWidth={1.75}
                style={{ color: 'var(--f-green)' }}
              />
            }
            options={activeList.map((c, idx) => ({
              value: String(idx),
              label: c.title,
            }))}
          />

          <span
            aria-hidden="true"
            className="hidden h-4 w-px lg:inline-block"
            style={{ backgroundColor: 'var(--f-border)' }}
          />

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={activeIdx <= 0}
              onClick={() => handleStep(-1)}
              className="f-btn-outline"
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={1.75} />
              <span>上一例</span>
            </button>

            <span className="px-1.5 text-[13.5px] font-semibold tabular-nums" style={{ color: 'var(--f-ink)' }}>
              {String(activeList.length === 0 ? 0 : activeIdx + 1).padStart(2, '0')} /{' '}
              {String(activeList.length).padStart(2, '0')}
            </span>

            <button
              type="button"
              disabled={activeIdx >= activeList.length - 1}
              onClick={() => handleStep(1)}
              className="f-btn-primary"
            >
              <span>下一例</span>
              <ChevronRight className="h-4 w-4" strokeWidth={1.85} />
            </button>

            <button
              type="button"
              onClick={handleShareCase}
              title="复制当前分组与案例的直达链接"
              className="f-btn-outline"
            >
              {copiedKey === 'share-link' ? (
                <>
                  <Check className="h-4 w-4" style={{ color: 'var(--f-green)' }} />
                  <span>已复制链接</span>
                </>
              ) : (
                <>
                  <Link2 className="h-4 w-4" strokeWidth={1.75} />
                  <span>分享错例</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* GROUP A: OCR Bad Case Side-by-Side Comparison (left 542px, x=606)      */}
      {/* ===================================================================== */}
      {section === 'ocr' && activeOcr && (
        <div key={activeOcr.id} style={{ backgroundColor: 'var(--f-surface)' }}>
          {/* Shared 46px Dark Green Header (desktop shows both columns; <1024px places model header right above model cards) */}
          <div
            className="grid min-h-[46px] items-center text-[13.5px] font-semibold text-white lg:grid-cols-[542px_1fr]"
            style={{ backgroundColor: 'var(--f-green)' }}
          >
            <div
              className="flex h-full items-center justify-between px-5 py-2.5 lg:border-r"
              style={{ borderColor: 'rgba(255, 255, 255, 0.22)' }}
            >
              <span>{activeOcr.visual_style === 'woodblock_interlinear' ? '古籍样张' : '处方样张'}</span>
              <span className="font-normal opacity-90">{activeOcr.layout_type}</span>
            </div>
            <div className="hidden h-full flex-wrap items-center justify-between gap-2 px-5 py-2.5 sm:px-7 lg:flex">
              <span>模型识别结果</span>
              <div className="flex flex-wrap items-center gap-4 text-[12.5px] font-normal">
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-[1px]" style={{ backgroundColor: '#e7b86a' }} />
                  <span>漏字</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-[1px]" style={{ backgroundColor: '#ea9b8e' }} />
                  <span>错字</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-[1px]" style={{ backgroundColor: '#77c7aa' }} />
                  <span>夹注错位</span>
                </span>
              </div>
            </div>
          </div>

          {/* Two-Column Content */}
          <div className="grid lg:grid-cols-[542px_1fr]">
            {/* Left Reference Specimen + Horizontal Transcription */}
            <div
              className="flex min-w-0 flex-col justify-between lg:border-r"
              style={{ borderColor: 'var(--f-border)' }}
            >
              {activeOcr.visual_style === 'woodblock_interlinear' && woodblockSpec ? (
                /* Traditional Woodblock Vertical Specimen (#FAF6EC mat, double frame, vertical rules, "示例" seal) */
                <div className="p-3.5 sm:p-6" style={{ backgroundColor: '#faf6ec' }}>
                  <div
                    className="p-[3px]"
                    style={{
                      border: '1.5px solid #6e5d46',
                      backgroundColor: '#faf6ec',
                    }}
                  >
                    <div
                      className="relative flex min-h-[300px] flex-row-reverse items-stretch justify-between overflow-x-auto sm:min-h-[388px]"
                      style={{ border: '1px solid #b8ab95' }}
                    >
                      {woodblockSpec.columns.map((col, cIdx) => {
                        const isLastLeft = cIdx === woodblockSpec.columns.length - 1;
                        return (
                          <div
                            key={cIdx}
                            className={`relative flex flex-1 flex-col items-center justify-start py-3 px-0.5 sm:py-4 sm:px-1.5 ${
                              col.longDualLines ? 'min-w-[46px] sm:min-w-[76px]' : 'min-w-[35px] sm:min-w-[58px]'
                            }`}
                            style={{
                              borderLeft: !isLastLeft ? '1px solid #ded4c1' : 'none',
                            }}
                          >
                            {col.longDualLines ? (
                              <div className="flex flex-row-reverse items-start gap-0.5 sm:gap-1.5">
                                {col.longDualLines.map((subLine, sIdx) => (
                                  <div
                                    key={sIdx}
                                    className="font-display text-[13px] leading-[1.42] tracking-[0.1em] sm:text-[15.5px] sm:leading-[1.45] sm:tracking-[0.14em]"
                                    style={{
                                      writingMode: 'vertical-rl',
                                      textOrientation: 'upright',
                                      color: '#221a12',
                                    }}
                                  >
                                    {Array.from(subLine).map((ch, chIdx) =>
                                      woodblockSpec.missingChars.has(ch) ? (
                                        <span
                                          key={chIdx}
                                          title={`易漏生僻异体字：${ch}`}
                                          className="my-0.5 inline-block px-0.5 py-0.5 font-bold"
                                          style={{
                                            backgroundColor: '#fbebcd',
                                            border: '1px solid #c67d39',
                                            color: '#8c3b19',
                                          }}
                                        >
                                          {ch}
                                        </span>
                                      ) : (
                                        <span key={chIdx}>{ch}</span>
                                      )
                                    )}
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <>
                                <div
                                  className="font-display text-[18px] font-medium leading-[1.45] tracking-[0.16em] sm:text-[25px] sm:leading-[1.5] sm:tracking-[0.22em]"
                                  style={{
                                    writingMode: 'vertical-rl',
                                    textOrientation: 'upright',
                                    color: '#221a12',
                                  }}
                                >
                                  {col.mainText}
                                </div>
                                {col.shortNote && (
                                  <div
                                    title="双行小字炮制夹注"
                                    className="mt-2 rounded-[1px] px-1 py-0.5 font-display text-[12px] font-semibold tracking-[0.12em] sm:mt-2.5 sm:px-1.5 sm:py-1 sm:text-[15px] sm:tracking-[0.16em]"
                                    style={{
                                      writingMode: 'vertical-rl',
                                      textOrientation: 'upright',
                                      backgroundColor: '#f3e3ca',
                                      color: '#a33c26',
                                    }}
                                  >
                                    {col.shortNote}
                                  </div>
                                )}
                              </>
                            )}

                            {/* Small "示例" Seal Stamp anchored inside the rightmost column */}
                            {cIdx === 0 && (
                              <div
                                aria-label="演示重排示例印记"
                                className="mt-auto rounded-[2px] p-[2px] select-none"
                                style={{ border: '1.5px solid #ab3a29' }}
                              >
                                <div
                                  className="px-1.5 py-1 font-display text-[13.5px] font-bold leading-[1.2] sm:px-2 sm:py-1.5 sm:text-[17px] sm:leading-[1.25]"
                                  style={{
                                    writingMode: 'vertical-rl',
                                    textOrientation: 'upright',
                                    border: '0.8px solid rgba(171, 58, 41, 0.55)',
                                    color: '#ab3a29',
                                  }}
                                >
                                  示例
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                /* Handwritten Clinic Prescription Specimen (uses its own prescription sheet layout, never Qing woodblock) */
                <div className="p-5 sm:p-6" style={{ backgroundColor: '#faf6ec' }}>
                  <div
                    className="relative min-h-[388px] border bg-[#fdfaf2] p-5"
                    style={{ borderColor: '#cbbba0' }}
                  >
                    <div
                      className="flex items-center justify-between border-b pb-2.5 text-xs"
                      style={{ borderColor: '#dfd3be', color: '#6b5a42' }}
                    >
                      <span className="font-display text-sm font-bold" style={{ color: 'var(--f-red)' }}>
                        门诊手写中药处方笺示意 · Rp.
                      </span>
                      <span>{activeOcr.source_era}</span>
                    </div>

                    <div className="mt-5 space-y-4 font-display text-[19px] tracking-wide" style={{ color: '#221a12' }}>
                      {activeOcr.ground_truth_lines.map((line, idx) => (
                        <div
                          key={idx}
                          className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed pb-2.5"
                          style={{ borderColor: '#e5dac7' }}
                        >
                          <span>{line.text}</span>
                          {line.critical_entities && line.critical_entities.length > 0 && (
                            <span
                              className="rounded-[2px] px-2 py-0.5 font-sans text-[11.5px] font-medium"
                              style={{ backgroundColor: '#f3e3ca', color: '#8c3b19' }}
                            >
                              核验实体：{line.critical_entities.join(' · ')}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>

                    <p className="mt-6 text-xs leading-relaxed" style={{ color: '#6b5a42' }}>
                      注：本页无原始患者处方扫描件，依演示标准文本按门诊处方笺结构重排，重点检验高危饮片剂量与先煎注记识别。
                    </p>

                    <div
                      aria-label="演示示例印记"
                      className="absolute right-5 bottom-5 rounded-[2px] p-[2px] select-none"
                      style={{ border: '1.5px solid #ab3a29' }}
                    >
                      <div
                        className="px-2 py-1 font-display text-sm font-bold"
                        style={{
                          border: '0.8px solid rgba(171, 58, 41, 0.55)',
                          color: '#ab3a29',
                        }}
                      >
                        示例
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Copyable Horizontal Reference Transcription */}
              <div
                className="border-t px-5 py-4 sm:px-6"
                style={{
                  borderColor: 'var(--f-rule)',
                  backgroundColor: 'var(--f-surface)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13.5px] font-bold" style={{ color: 'var(--f-deep)' }}>
                    参考转写
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyWithFeedback('ocr-gt', ocrHorizontalRef)}
                    aria-label="复制横排参考转写文本"
                    title="复制横排参考转写"
                    className="inline-flex h-8 items-center gap-1 rounded-[2px] border-0 bg-transparent px-1.5 text-xs hover:bg-[var(--f-subtle-bg)] cursor-pointer"
                    style={{ color: 'var(--f-secondary)' }}
                  >
                    {copiedKey === 'ocr-gt' ? (
                      <>
                        <Check className="h-3.5 w-3.5" style={{ color: 'var(--f-green)' }} />
                        <span>已复制</span>
                      </>
                    ) : (
                      <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                    )}
                  </button>
                </div>
                <p
                  className="mt-2 font-display text-[14.5px] leading-relaxed"
                  style={{ color: 'var(--f-ink)' }}
                >
                  {ocrHorizontalRef}
                </p>
              </div>
            </div>

            {/* Right Model Recognition Outputs & Diff Explanations */}
            <div className="min-w-0 divide-y" style={{ borderColor: 'var(--f-rule)' }}>
              <div
                className="flex min-h-[42px] flex-wrap items-center justify-between gap-2 px-5 py-2 text-[13px] font-semibold text-white lg:hidden"
                style={{ backgroundColor: 'var(--f-green)' }}
              >
                <span>模型识别结果</span>
                <div className="flex flex-wrap items-center gap-3.5 text-[12px] font-normal">
                  <span className="inline-flex items-center gap-1">
                    <span className="inline-block h-2.5 w-2.5 rounded-[1px]" style={{ backgroundColor: '#e7b86a' }} />
                    <span>漏字</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="inline-block h-2.5 w-2.5 rounded-[1px]" style={{ backgroundColor: '#ea9b8e' }} />
                    <span>错字</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="inline-block h-2.5 w-2.5 rounded-[1px]" style={{ backgroundColor: '#77c7aa' }} />
                    <span>夹注错位</span>
                  </span>
                </div>
              </div>
              {activeOcr.model_outputs.map((out, mIdx) => {
                const displayName = cleanDisplayModelName(out.model_name);
                const copyId = `ocr-out-${mIdx}`;
                const hasCritical = out.diffs.some((d) => d.severity === 'critical');
                const isHighCer = out.cer >= 20;
                const isHighEnt = out.entity_cer >= 20;

                return (
                  <div key={out.model_name} className="px-5 py-5 sm:px-7 sm:py-6">
                    {/* Model Title + Raw Copy Button */}
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <ModelIcon domain="cases" nameOrOrg={out.model_name} size={20} />
                        <h3 className="text-[17px] font-bold" style={{ color: 'var(--f-deep)' }}>
                          {displayName}
                        </h3>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleCopyWithFeedback(copyId, out.recognized_text)}
                        aria-label={`复制 ${displayName} 原始识别文本`}
                        title="复制原始识别文本（不含漏字方框占位符）"
                        className="inline-flex h-8 items-center gap-1 rounded-[2px] border-0 bg-transparent px-1.5 text-xs hover:bg-[var(--f-subtle-bg)] cursor-pointer"
                        style={{ color: 'var(--f-secondary)' }}
                      >
                        {copiedKey === copyId ? (
                          <>
                            <Check className="h-3.5 w-3.5" style={{ color: 'var(--f-green)' }} />
                            <span>已复制原识别文本</span>
                          </>
                        ) : (
                          <Copy className="h-4 w-4" strokeWidth={1.75} />
                        )}
                      </button>
                    </div>

                    {/* Metrics Line: CER | Entity CER | Latency */}
                    <div
                      className="mt-2.5 flex flex-wrap items-center gap-y-1 text-[13px] tabular-nums"
                      style={{ color: 'var(--f-secondary)' }}
                    >
                      <span>
                        字符错误率{' '}
                        <strong style={{ color: isHighCer ? 'var(--f-red)' : 'var(--f-ink)' }}>
                          {out.cer.toFixed(1)}%
                        </strong>
                      </span>
                      <span
                        aria-hidden="true"
                        className="mx-3.5 inline-block h-3.5 w-px"
                        style={{ backgroundColor: 'var(--f-border)' }}
                      />
                      <span>
                        实体错误率{' '}
                        <strong style={{ color: isHighEnt ? 'var(--f-red)' : 'var(--f-ink)' }}>
                          {out.entity_cer.toFixed(1)}%
                        </strong>
                      </span>
                      <span
                        aria-hidden="true"
                        className="mx-3.5 inline-block h-3.5 w-px"
                        style={{ backgroundColor: 'var(--f-border)' }}
                      />
                      <span>
                        单页耗时 <strong style={{ color: 'var(--f-ink)' }}>{out.latency_sec.toFixed(1)} s</strong>
                      </span>
                    </div>

                    {/* Highlighted Recognized Text */}
                    <div
                      className="mt-4 font-display text-[16px] leading-[1.95]"
                      style={{ color: 'var(--f-ink)' }}
                    >
                      {renderHighlightedOcrText(activeOcr, out)}
                    </div>

                    {/* Structured Diff Explanation Callout(s) */}
                    <div className="mt-4 space-y-2">
                      {out.diffs.map((d, dIdx) => {
                        const isCrit = d.severity === 'critical';
                        let tagLabel = isCrit ? '错识' : '漏识';
                        if (d.actual.includes('错位') || d.actual.includes('合并')) {
                          tagLabel = '错行';
                        } else if (d.expected === d.actual) {
                          tagLabel = '核验';
                        } else if (d.expected.length === d.actual.length) {
                          tagLabel = '错字';
                        }

                        return (
                          <div
                            key={dIdx}
                            className="flex items-baseline gap-3 px-3.5 py-2.5 text-[13px] leading-relaxed"
                            style={{
                              backgroundColor: isCrit ? '#fbf5f4' : 'var(--f-subtle-bg)',
                              borderLeft: `3px solid ${isCrit || hasCritical ? 'var(--f-red)' : 'var(--f-green)'}`,
                              color: 'var(--f-ink)',
                            }}
                          >
                            <span
                              className="shrink-0 font-bold"
                              style={{ color: isCrit ? 'var(--f-red)' : 'var(--f-green)' }}
                            >
                              {tagLabel}
                            </span>
                            <span>
                              {d.expected !== d.actual ? `「${d.expected} → ${d.actual}」 ` : ''}
                              {d.reason}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Immediate 1px Deep-Green Bottom Rule & Footer */}
          <div
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t pt-3.5 text-[13px]"
            style={{ borderColor: 'var(--f-deep)', color: 'var(--f-secondary)' }}
          >
            <span>
              样张无原始馆藏或患者扫描件，依演示文本重排，方框表示漏字。模型输出与错误率均为{activeSource === 'demo' ? '模拟数据，仅供界面演示' : activeSourceMeta.label}。
            </span>

            <a
              href="#ocr"
              onClick={(e) => {
                if (onBackToTrack) {
                  e.preventDefault();
                  onBackToTrack('ocr');
                }
              }}
              className="inline-flex items-center gap-1 font-semibold no-underline hover:underline"
              style={{ color: 'var(--f-deep)' }}
            >
              <span>返回 OCR 评测</span>
              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.85} />
            </a>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* GROUP B: Clinical Bad Case Side-by-Side Comparison (left 542px)       */}
      {/* ===================================================================== */}
      {section === 'clinical' && activeClinical && (
        <div key={activeClinical.id} style={{ backgroundColor: 'var(--f-surface)' }}>
          {/* Shared 46px Dark Green Header */}
          <div
            className="grid min-h-[46px] items-center text-[13.5px] font-semibold text-white lg:grid-cols-[542px_1fr]"
            style={{ backgroundColor: 'var(--f-green)' }}
          >
            <div
              className="flex h-full items-center justify-between px-5 py-2.5 lg:border-r"
              style={{ borderColor: 'rgba(255, 255, 255, 0.22)' }}
            >
              <span>临床医案与参考要点</span>
              <span className="font-normal opacity-90">{activeClinical.domain_tag}</span>
            </div>
            <div className="hidden h-full flex-wrap items-center justify-between gap-2 px-5 py-2.5 sm:px-7 lg:flex">
              <span>模型答复与风险核对</span>
              <div className="flex flex-wrap items-center gap-3.5 text-[12.5px] font-normal">
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-[1px]" style={{ backgroundColor: '#77c7aa' }} />
                  <span>给分要点</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-[1px]" style={{ backgroundColor: '#e7b86a' }} />
                  <span>辨证失误</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-[1px]" style={{ backgroundColor: '#ea9b8e' }} />
                  <span>安全红线</span>
                </span>
              </div>
            </div>
          </div>

          {/* Two-Column Clinical Comparison */}
          <div className="grid lg:grid-cols-[542px_1fr]">
            {/* Left: Patient Input, Counterfactual Perturbation, Expert Rubric & Safety Redline */}
            <div
              className="min-w-0 space-y-5 p-5 sm:p-6 lg:border-r"
              style={{ borderColor: 'var(--f-border)' }}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[14px] font-bold" style={{ color: 'var(--f-deep)' }}>
                      四诊医案输入
                    </span>
                    <span
                      className="rounded-[2px] border px-2 py-0.5 text-[11.5px]"
                      style={{
                        borderColor: 'var(--f-border)',
                        backgroundColor: 'var(--f-subtle-bg)',
                        color: 'var(--f-secondary)',
                      }}
                    >
                      {activeClinical.difficulty}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyWithFeedback('clin-prompt', activeClinical.patient_input)}
                    aria-label="复制医案输入文本"
                    className="inline-flex h-8 items-center gap-1 rounded-[2px] border-0 bg-transparent px-1.5 text-xs hover:bg-[var(--f-subtle-bg)] cursor-pointer"
                    style={{ color: 'var(--f-secondary)' }}
                  >
                    {copiedKey === 'clin-prompt' ? (
                      <>
                        <Check className="h-3.5 w-3.5" style={{ color: 'var(--f-green)' }} />
                        <span>已复制</span>
                      </>
                    ) : (
                      <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                    )}
                  </button>
                </div>

                <p
                  className="mt-2.5 border p-4 text-[14.5px] leading-relaxed"
                  style={{
                    backgroundColor: '#faf6ec',
                    borderColor: '#dfd3be',
                    color: 'var(--f-ink)',
                  }}
                >
                  {activeClinical.patient_input}
                </p>

                {activeClinical.has_perturbation && activeClinical.perturbation_change && (
                  <div
                    className="mt-3 flex items-start gap-2 px-3.5 py-2.5 text-[12.5px] leading-relaxed"
                    style={{
                      backgroundColor: '#fdf8ef',
                      borderLeft: '3px solid var(--f-amber)',
                      color: 'var(--f-ink)',
                    }}
                  >
                    <Shuffle className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: 'var(--f-amber)' }} />
                    <span>{activeClinical.perturbation_change}</span>
                  </div>
                )}
              </div>

              {/* Expert Rubric Points */}
              <div>
                <div className="text-[13.5px] font-bold" style={{ color: 'var(--f-deep)' }}>
                  专家评分给分要点（Rubric）
                </div>
                <div className="mt-2.5 divide-y border" style={{ borderColor: 'var(--f-rule)' }}>
                  {activeClinical.expert_rubric.map((r) => (
                    <div key={r.dimension} className="px-3.5 py-2.5 text-[13px]">
                      <div className="flex items-center justify-between font-semibold">
                        <span style={{ color: 'var(--f-ink)' }}>{r.dimension}</span>
                        <span className="tabular-nums" style={{ color: 'var(--f-green)' }}>
                          权重 {r.weight}
                        </span>
                      </div>
                      <p className="mt-1 mb-0 leading-relaxed" style={{ color: 'var(--f-secondary)' }}>
                        {r.key_points}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Safety Redline Rule */}
              <div
                className="px-4 py-3 text-[13px] leading-relaxed"
                style={{
                  backgroundColor: '#fbf5f4',
                  borderLeft: '3px solid var(--f-red)',
                  color: 'var(--f-ink)',
                }}
              >
                <div className="flex items-center gap-1.5 font-bold" style={{ color: 'var(--f-red)' }}>
                  <ShieldAlert className="h-4 w-4" strokeWidth={1.8} />
                  <span>安全专项红线判据</span>
                </div>
                <p className="mt-1 mb-0">{activeClinical.safety_redline}</p>
              </div>
            </div>

            {/* Right: Stacked Model Outputs & Risk Annotations */}
            <div className="min-w-0 divide-y" style={{ borderColor: 'var(--f-rule)' }}>
              <div
                className="flex min-h-[42px] flex-wrap items-center justify-between gap-2 px-5 py-2 text-[13px] font-semibold text-white lg:hidden"
                style={{ backgroundColor: 'var(--f-green)' }}
              >
                <span>模型答复与风险核对</span>
                <div className="flex flex-wrap items-center gap-3 text-[12px] font-normal">
                  <span className="inline-flex items-center gap-1">
                    <span className="inline-block h-2.5 w-2.5 rounded-[1px]" style={{ backgroundColor: '#77c7aa' }} />
                    <span>给分要点</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="inline-block h-2.5 w-2.5 rounded-[1px]" style={{ backgroundColor: '#e7b86a' }} />
                    <span>辨证失误</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="inline-block h-2.5 w-2.5 rounded-[1px]" style={{ backgroundColor: '#ea9b8e' }} />
                    <span>安全红线</span>
                  </span>
                </div>
              </div>
              {activeClinical.model_outputs.map((out, idx) => {
                const passed = out.verdict === 'pass';
                const displayName = cleanDisplayModelName(out.model_name);
                const copyId = `clin-out-${idx}`;

                return (
                  <div key={out.model_name} className="px-5 py-5 sm:px-7 sm:py-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <ModelIcon domain="cases" nameOrOrg={out.model_name} size={20} />
                        <h3 className="text-[17px] font-bold" style={{ color: 'var(--f-deep)' }}>
                          {displayName}
                        </h3>
                      </div>

                      <div className="flex items-center gap-3">
                        <span
                          className="inline-flex items-center gap-1 text-[13px] font-semibold tabular-nums"
                          style={{ color: passed ? 'var(--f-green)' : 'var(--f-red)' }}
                        >
                          {passed ? (
                            <CheckCircle2 className="h-4 w-4" strokeWidth={1.85} />
                          ) : (
                            <XCircle className="h-4 w-4" strokeWidth={1.85} />
                          )}
                          <span>
                            模拟评分 {out.score} 分 · {passed ? '通过' : '未通过'}
                          </span>
                        </span>

                        <button
                          type="button"
                          onClick={() => handleCopyWithFeedback(copyId, out.response_excerpt)}
                          aria-label={`复制 ${displayName} 答复摘要`}
                          className="inline-flex h-8 items-center gap-1 rounded-[2px] border-0 bg-transparent px-1.5 text-xs hover:bg-[var(--f-subtle-bg)] cursor-pointer"
                          style={{ color: 'var(--f-secondary)' }}
                        >
                          {copiedKey === copyId ? (
                            <>
                              <Check className="h-3.5 w-3.5" style={{ color: 'var(--f-green)' }} />
                              <span>已复制</span>
                            </>
                          ) : (
                            <Copy className="h-4 w-4" strokeWidth={1.75} />
                          )}
                        </button>
                      </div>
                    </div>

                    <p
                      className="mt-3.5 text-[15px] leading-[1.85]"
                      style={{ color: 'var(--f-ink)' }}
                    >
                      {out.response_excerpt}
                    </p>

                    <div className="mt-4 space-y-2">
                      {out.highlights.map((h, hIdx) => {
                        const st = CLINICAL_HIGHLIGHT_STYLES[h.type];
                        return (
                          <div
                            key={hIdx}
                            className="flex items-baseline gap-3 px-3.5 py-2.5 text-[13px] leading-relaxed"
                            style={{
                              backgroundColor: st.bg,
                              borderLeft: `3px solid ${st.border}`,
                              color: 'var(--f-ink)',
                            }}
                          >
                            <span className="shrink-0 font-bold" style={{ color: st.fg }}>
                              {st.label}
                            </span>
                            <span>
                              <strong>{h.text}</strong> — {h.note}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Immediate 1px Deep-Green Bottom Rule & Clinical Disclaimer Footer */}
          <div
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t pt-3.5 text-[13px]"
            style={{ borderColor: 'var(--f-deep)', color: 'var(--f-secondary)' }}
          >
            <span>
              本页医案与模型答复均为{activeSource === 'demo' ? '模拟教学示例' : activeSourceMeta.label}，仅供评测方法演示，不构成任何临床诊疗建议。{SITE_CONFIG.safetyAccessNotice}。
            </span>

            <a
              href="#clinical"
              onClick={(e) => {
                if (onBackToTrack) {
                  e.preventDefault();
                  onBackToTrack('clinical');
                }
              }}
              className="inline-flex items-center gap-1 font-semibold no-underline hover:underline"
              style={{ color: 'var(--f-deep)' }}
            >
              <span>返回临床总榜</span>
              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.85} />
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
