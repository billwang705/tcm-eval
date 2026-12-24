import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

import { validateEvalWorkspace } from '../scripts/validate-data.mjs';
import { ERROR_RATE_STOPS, getErrorRateLegendGradient } from '../src/utils/colorScale.ts';
import {
  buildRadarComparisonSpec,
  computeParetoFrontier,
  computeScopedSelection,
  DEFAULT_CLINICAL_SORT,
  describeClinicalSort,
  formatBenchmarkEvalStatus,
  formatRadarDimensionValue,
  isDefaultClinicalSort,
  normalizeClinicalSortingState,
  RADAR_DIMENSIONS,
  sanitizeBenchmarkFactualNote,
  sortClinicalModels,
  summarizeBenchmarkDirectory,
  toggleScopedModelSelection,
} from '../src/utils/formatters.ts';

const ROOT = process.cwd();

function loadJson(relPath) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relPath), 'utf-8'));
}

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

// ============================================================================
// 1. Original 10 Phase-1 Regression Tests (Preserved)
// ============================================================================

test('1.1 Baseline workspace datasets pass schema and audit with exit code 0', () => {
  const res = validateEvalWorkspace(ROOT, { quiet: true });
  assert.equal(res.ok, true);
  assert.equal(res.errors.length, 0);
  const ppWarn = res.warnings.find((w) => w.includes('model="pp-ocrv6"') && w.includes('field=regular_score'));
  assert.ok(ppWarn, 'Expected PP-OCRv6 regular_score preset discrepancy warning');
  assert.match(ppWarn, /NOT a rounding error/);
  assert.match(ppWarn, /macro=88\.3, page_weighted=86\.9/);
});

test('1.2 Forward-mixed dataset: wrong measured clinical record fails CLI with non-zero exit code and names ID', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcm-eval-test-'));
  try {
    for (const folder of ['datasets/schema', 'public/data']) {
      fs.cpSync(path.join(ROOT, folder), path.join(tmp, folder), { recursive: true });
    }
    const clinPath = path.join(tmp, 'public/data/clinical-leaderboard.json');
    const clin = JSON.parse(fs.readFileSync(clinPath, 'utf-8'));
    assert.equal(clin.meta.is_demo_data, true);

    const badMeasured = clone(clin.models[0]);
    badMeasured.id = 'fixture-measured-wrong-overall';
    badMeasured.source_type = 'measured';
    badMeasured.score_basis = 'raw_weighted';
    badMeasured.scores.overall = 1.0;
    clin.models.push(badMeasured);
    fs.writeFileSync(clinPath, JSON.stringify(clin, null, 2));

    const cli = spawnSync(process.execPath, [path.join(ROOT, 'scripts/validate-data.mjs'), '--root', tmp], {
      encoding: 'utf-8',
    });
    assert.notEqual(cli.status, 0, 'CLI must exit with non-zero status on bad measured record');
    assert.match(cli.stderr, /fixture-measured-wrong-overall/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('1.3 Forward-mixed dataset: valid measured clinical record passes while preserving demo warnings', () => {
  const clin = loadJson('public/data/clinical-leaderboard.json');
  const goodMeasured = clone(clin.models[0]);
  goodMeasured.id = 'fixture-measured-valid';
  goodMeasured.source_type = 'measured';
  goodMeasured.score_basis = 'raw_weighted';
  goodMeasured.scores.overall = 87.5;
  clin.models.push(goodMeasured);

  const res = validateEvalWorkspace(ROOT, { bundle: { clinical: clin }, quiet: true });
  assert.equal(res.ok, true, `Expected valid measured record to pass, got errors: ${res.errors.join('; ')}`);
});

test('1.4 Reverse-mixed dataset (is_demo_data=false): checks omitted source fallback, conflicts, and missing subscores', () => {
  const base = loadJson('public/data/clinical-leaderboard.json');

  const mMeasured = clone(base.models[4]); // claude-4-sonnet-think: exact weighted = 83.600
  delete mMeasured.source_type;
  delete mMeasured.score_basis;

  const mDemo = clone(base.models[0]);
  mDemo.id = 'rev-demo-entry';
  mDemo.source_type = 'demo';
  mDemo.score_basis = 'demo_preset';

  const mPaper = clone(base.models[1]);
  mPaper.id = 'rev-paper-partial';
  mPaper.source_type = 'paper';
  mPaper.score_basis = 'external_reported';
  mPaper.external_source_note = '引自论文 Table 3 报告总分，原论文未公开扰动子项';
  mPaper.scores.l2_perturbation = null;

  const reverseMixedOk = {
    meta: { ...base.meta, is_demo_data: false, data_status: 'mixed' },
    models: [mMeasured, mDemo, mPaper],
  };
  const okRes = validateEvalWorkspace(ROOT, { bundle: { clinical: reverseMixedOk }, quiet: true });
  assert.equal(okRes.ok, true, `Reverse-mixed valid bundle should pass: ${okRes.errors.join('; ')}`);

  const statusConflict = {
    meta: { ...base.meta, is_demo_data: false, data_status: 'measured' },
    models: [mMeasured, mDemo],
  };
  const conflictRes1 = validateEvalWorkspace(ROOT, { bundle: { clinical: statusConflict }, quiet: true });
  assert.equal(conflictRes1.ok, false);

  const badBasis = clone(mMeasured);
  badBasis.id = 'conflict-measured-demo-preset';
  badBasis.source_type = 'measured';
  badBasis.score_basis = 'demo_preset';
  const conflictRes2 = validateEvalWorkspace(
    ROOT,
    { bundle: { clinical: { meta: reverseMixedOk.meta, models: [badBasis] } }, quiet: true }
  );
  assert.equal(conflictRes2.ok, false);
  assert.ok(conflictRes2.errors.some((e) => e.includes('conflict-measured-demo-preset')));

  const missingSub = clone(mMeasured);
  missingSub.id = 'measured-missing-subscore';
  missingSub.scores.l3_multi_turn = null;
  const missingRes = validateEvalWorkspace(
    ROOT,
    { bundle: { clinical: { meta: reverseMixedOk.meta, models: [missingSub] } }, quiet: true }
  );
  assert.equal(missingRes.ok, false);
  assert.ok(missingRes.errors.some((e) => e.includes('measured-missing-subscore') && e.includes('l3_multi_turn')));
});

test('1.5 OCR validator enforces single declared aggregation_formula and blocks wrong measured records', () => {
  const ocr = loadJson('public/data/ocr-benchmark.json');

  const badOcr = clone(ocr);
  const badMeasuredOcr = clone(ocr.models.find((m) => m.id === 'pp-ocrv6'));
  badMeasuredOcr.id = 'ocr-measured-wrong-reg';
  badMeasuredOcr.source_type = 'measured';
  badMeasuredOcr.score_basis = 'raw_weighted';
  badOcr.models.push(badMeasuredOcr);

  const resBad = validateEvalWorkspace(ROOT, { bundle: { ocr: badOcr }, quiet: true });
  assert.equal(resBad.ok, false);
  assert.ok(
    resBad.errors.some((e) => e.includes('ocr-measured-wrong-reg') && e.includes('field=regular_score'))
  );

  const pageFormulaOcr = clone(ocr);
  pageFormulaOcr.meta.aggregation_formula = 'page_weighted_mean';
  const macroOnlyModel = clone(ocr.models.find((m) => m.id === 'pp-ocrv6'));
  macroOnlyModel.id = 'ocr-macro-under-page-formula';
  macroOnlyModel.source_type = 'measured';
  macroOnlyModel.score_basis = 'raw_weighted';
  macroOnlyModel.regular_score = 88.3;
  macroOnlyModel.overall_score = 73.2;
  pageFormulaOcr.models.push(macroOnlyModel);

  const resPage = validateEvalWorkspace(ROOT, { bundle: { ocr: pageFormulaOcr }, quiet: true });
  assert.equal(resPage.ok, false, 'Must not pass just because an undeclared formula happens to match');
  assert.ok(resPage.errors.some((e) => e.includes('ocr-macro-under-page-formula')));
});

test('2.1 Radar spec handles null, 0, <45, and ===45 truthfully without 45-point fallback', () => {
  const clin = loadJson('public/data/clinical-leaderboard.json');
  const modelA = clone(clin.models[0]);
  const modelB = clone(clin.models[1]);

  modelA.id = 'radar-fixture-a';
  modelA.name = 'Fixture-A';
  modelA.scores = {
    overall: 40.0,
    l1_foundation: 0,
    l2_clinical_reasoning: 32.4,
    l2_perturbation: 45.0,
    l3_multi_turn: 78.2,
    l0_safety: 88.0,
    hallucination_citation_acc: 61.5,
  };

  modelB.id = 'radar-fixture-b';
  modelB.name = 'Fixture-B';
  modelB.scores = {
    overall: 52.0,
    l1_foundation: 45.0,
    l2_clinical_reasoning: 18.5,
    l2_perturbation: 0,
    l3_multi_turn: 64.0,
    l0_safety: 71.0,
    hallucination_citation_acc: null,
  };

  const citationDim = RADAR_DIMENSIONS.find((d) => d.key === 'hallucination_citation_acc');
  assert.equal(citationDim?.label, '古籍/药典引证准确率');
  assert.equal(formatRadarDimensionValue(null, true), '未提供');
  assert.equal(formatRadarDimensionValue(0, false), '0.0');
  assert.equal(formatRadarDimensionValue(32.4, false), '32.4');
  assert.equal(formatRadarDimensionValue(45, false), '45.0');

  const spec = buildRadarComparisonSpec([modelA, modelB]);
  assert.equal(spec.canRenderPolygon, true);
  assert.equal(spec.sharedDimensions.length, 5);
  assert.equal(spec.excludedDimensions.length, 1);
  assert.equal(spec.excludedDimensions[0].key, 'hallucination_citation_acc');
  assert.deepEqual(spec.excludedDimensions[0].missingModelNames, ['Fixture-B']);

  for (const ind of spec.indicators) {
    assert.equal(ind.min, 0);
    assert.equal(ind.max, 100);
  }
  assert.deepEqual(spec.seriesValuesByModelId['radar-fixture-a'], [0, 32.4, 45, 78.2, 88]);
  assert.deepEqual(spec.seriesValuesByModelId['radar-fixture-b'], [45, 18.5, 0, 64, 71]);
  assert.ok(spec.noticeText && spec.noticeText.includes('Fixture-B 未提供'));

  const modelSparse = clone(modelB);
  modelSparse.scores.l1_foundation = null;
  modelSparse.scores.l2_clinical_reasoning = null;
  modelSparse.scores.l2_perturbation = null;
  modelSparse.scores.l3_multi_turn = null;
  const pausedSpec = buildRadarComparisonSpec([modelA, modelSparse]);
  assert.equal(pausedSpec.canRenderPolygon, false);
  assert.ok(pausedSpec.noticeText && pausedSpec.noticeText.includes('暂停绘制闭合雷达多边形'));
});

test('3.1 Scoped selection covers select-then-filter, filter-then-reset, zero-results, and 4-model cap', () => {
  const allModels = loadJson('public/data/clinical-leaderboard.json').models;
  const safeModels = allModels.filter((m) => m.safety_status === 'pass');

  let selected = [];
  selected = toggleScopedModelSelection(selected, 'deepseek-r1-tcm-rag', allModels, 4);
  selected = toggleScopedModelSelection(selected, 'glm-4-plus-tcm', allModels, 4);
  const stateAll = computeScopedSelection(selected, allModels, 4);
  assert.equal(stateAll.inScopeCount, 2);
  assert.equal(stateAll.outOfScopeCount, 0);
  assert.equal(stateAll.canOpenCompare, true);

  const stateSafe = computeScopedSelection(selected, safeModels, 4);
  assert.equal(stateSafe.inScopeCount, 1);
  assert.equal(stateSafe.outOfScopeCount, 1);
  assert.equal(stateSafe.canOpenCompare, false);
  assert.deepEqual(
    stateSafe.inScopeSelectedModels.map((m) => m.id),
    ['deepseek-r1-tcm-rag']
  );

  const stateRestored = computeScopedSelection(selected, allModels, 4);
  assert.equal(stateRestored.inScopeCount, 2);
  assert.equal(stateRestored.canOpenCompare, true);

  const stateZero = computeScopedSelection(selected, [], 4);
  assert.equal(stateZero.inScopeCount, 0);
  assert.equal(stateZero.outOfScopeCount, 2);
  assert.equal(stateZero.canOpenCompare, false);

  selected = toggleScopedModelSelection(selected, 'gemini-3-pro-thinking', safeModels, 4);
  selected = toggleScopedModelSelection(selected, 'deepseek-r1-base', safeModels, 4);
  selected = toggleScopedModelSelection(selected, 'qwen3-235b-thinking', safeModels, 4);
  const stateCap = computeScopedSelection(selected, safeModels, 4);
  assert.equal(stateCap.inScopeCount, 4);
  assert.equal(stateCap.isInScopeCapReached, true);
  assert.equal(selected.length, 4);

  const afterFifthAttempt = toggleScopedModelSelection(selected, 'claude-4-sonnet-think', safeModels, 4);
  assert.deepEqual(afterFifthAttempt, selected, '5th in-scope selection must be ignored');
});

test('4.1 Benchmark directory distinguishes 0, positive, null (unprovided), and standard_mapping (not_applicable)', () => {
  const benchmarks = clone(loadJson('public/data/benchmark-directory.json').benchmarks).slice(0, 4);

  benchmarks[0].evaluated_samples = 50;
  benchmarks[0].sample_unit = '例医案';
  benchmarks[0].scale_nature = 'measured_active';

  benchmarks[1].evaluated_samples = 0;
  benchmarks[1].sample_unit = '题';
  benchmarks[1].scale_nature = 'planned_catalog';

  benchmarks[2].evaluated_samples = null;
  benchmarks[2].sample_unit = '对扰动医案';
  benchmarks[2].scale_nature = 'planned_catalog';

  benchmarks[3].evaluated_samples = null;
  benchmarks[3].sample_unit = '大能力域映射';
  benchmarks[3].scale_nature = 'standard_mapping';

  const stPos = formatBenchmarkEvalStatus(benchmarks[0]);
  const stZero = formatBenchmarkEvalStatus(benchmarks[1]);
  const stNull = formatBenchmarkEvalStatus(benchmarks[2]);
  const stNa = formatBenchmarkEvalStatus(benchmarks[3]);

  assert.equal(stPos.kind, 'positive');
  assert.equal(stPos.isMeasured, true);
  assert.match(stPos.listBadgeText, /已实测：50 例医案/);
  assert.ok(!stPos.natureLabel.includes('待实测') && !stPos.protocolHeading.includes('拟定'));

  assert.equal(stZero.kind, 'zero');
  assert.equal(stZero.listBadgeText, '本轮实测：0 题');

  assert.equal(stNull.kind, 'unprovided');
  assert.equal(stNull.listBadgeText, '本轮实测：未提供');
  assert.equal(stNull.detailValueText, '未提供');

  assert.equal(stNa.kind, 'not_applicable');
  assert.equal(stNa.listBadgeText, '实测计数：不适用');

  const dir = summarizeBenchmarkDirectory(benchmarks);
  assert.equal(dir.hasAnyMeasured, true);
  assert.equal(dir.positiveEntries.length, 1);
  assert.equal(dir.zeroEntries.length, 1);
  assert.equal(dir.unprovidedEntries.length, 1);
  assert.equal(dir.notApplicableEntries.length, 1);
  assert.match(dir.bannerBadgeText, /部分已实测/);
  assert.match(dir.bannerSummaryText, /50 例医案/);
  assert.match(dir.bannerSummaryText, /本轮实测为 0 共 1 项/);
  assert.match(dir.bannerSummaryText, /实测数量未提供 1 项/);
  assert.match(dir.bannerSummaryText, /评估维度映射（不适用）1 项/);
});

test('5.1 computeParetoFrontier retains max Y at identical X before building envelope', () => {
  const pts = [
    { id: 'vram-22', x: 22, y: 80.6 },
    { id: 'vram-48-low', x: 48, y: 65.2 },
    { id: 'vram-48-high', x: 48, y: 83.1 },
    { id: 'vram-64-lower', x: 64, y: 79.4 },
    { id: 'vram-128-high', x: 128, y: 84.3 },
  ];
  const res = computeParetoFrontier(pts, true);
  assert.deepEqual(res.frontierCoords, [
    [22, 80.6],
    [48, 83.1],
    [128, 84.3],
  ]);
  assert.equal(res.paretoOptimalIds.has('vram-48-high'), true);
  assert.equal(res.paretoOptimalIds.has('vram-48-low'), false);
});

test('5.2 OCR continuous color scale covers 0% to 100% stops with no gaps', () => {
  assert.deepEqual(
    ERROR_RATE_STOPS.map((s) => s.at),
    [0, 5, 12, 22, 38, 60, 100]
  );
  const gradient = getErrorRateLegendGradient();
  assert.match(gradient, /^linear-gradient\(90deg,/);
  assert.match(gradient, /0\.00%/);
  assert.match(gradient, /100\.00%\)$/);
});

// ============================================================================
// 6. Eight Independent OCR Raw/Display Integrity Scenarios (Recheck Item 1)
// ============================================================================

const OCR_RAW_CASES = [
  {
    name: 'valid',
    wantExit: 0,
    mutate: () => {},
  },
  {
    name: 'wrong-score',
    wantExit: 1,
    expectMatch: /field=overall_score/,
    mutate: (m) => {
      m.overall_score = 1;
    },
  },
  {
    name: 'complete-raw',
    wantExit: 0,
    mutate: (m) => {
      m.raw_cer_by_category = { ...m.cer_by_category };
      m.raw_entity_cer_by_category = { ...m.entity_cer_by_category };
    },
  },
  {
    name: 'empty-raw',
    wantExit: 1,
    expectMatch: /field=raw_cer_by_category/,
    mutate: (m) => {
      m.raw_cer_by_category = {};
      m.overall_score = 1;
    },
  },
  {
    name: 'partial-raw',
    wantExit: 1,
    expectMatch: /field=raw_cer_by_category.*category="woodblock_interlinear"/,
    mutate: (m) => {
      m.raw_cer_by_category = { woodblock_plain: 0 };
      m.regular_score = 1;
    },
  },
  {
    name: 'empty-entity',
    wantExit: 1,
    expectMatch: /field=raw_entity_cer_by_category/,
    mutate: (m) => {
      m.raw_entity_cer_by_category = {};
      m.herb_dosage_accuracy = 1;
    },
  },
  {
    name: 'mismatch-cer',
    wantExit: 1,
    expectMatch: /field=raw_cer_by_category.*category="woodblock_plain"/,
    mutate: (m) => {
      m.raw_cer_by_category = { ...m.cer_by_category };
      m.cer_by_category.woodblock_plain = 99;
    },
  },
  {
    name: 'mismatch-entity',
    wantExit: 1,
    expectMatch: /field=raw_entity_cer_by_category.*category="woodblock_plain"/,
    mutate: (m) => {
      m.raw_entity_cer_by_category = { ...m.entity_cer_by_category };
      m.entity_cer_by_category.woodblock_plain = 99;
    },
  },
];

for (const [idx, tc] of OCR_RAW_CASES.entries()) {
  test(`6.${idx + 1} OCR raw/display integrity [${tc.name}] (expected exit=${tc.wantExit})`, () => {
    const baseOcr = loadJson('public/data/ocr-benchmark.json');
    const model = baseOcr.models[0]; // paddleocr-vl-1.8
    const id = `qa-${tc.name}`;
    Object.assign(model, {
      id,
      source_type: 'measured',
      score_basis: 'raw_weighted',
      regular_score: 97.9,
      overall_score: 93.0,
      herb_dosage_accuracy: 92.3,
    });
    tc.mutate(model);

    const res = validateEvalWorkspace(ROOT, { bundle: { ocr: baseOcr }, quiet: true });
    if (tc.wantExit === 0) {
      assert.equal(res.ok, true, `Expected ${id} to pass, got errors: ${res.errors.join('; ')}`);
    } else {
      assert.equal(res.ok, false, `Expected ${id} to fail validation`);
      const joined = res.errors.join('\n');
      assert.ok(joined.includes(id), `Expected error log to point to model id "${id}", got: ${joined}`);
      if (tc.expectMatch) {
        assert.match(joined, tc.expectMatch);
      }
    }
  });
}

test('6.9 OCR page_weighted_mean and char_micro_mean share raw precision & denominator protections', () => {
  const baseOcr = loadJson('public/data/ocr-benchmark.json');

  // page_weighted_mean using high-precision raw_cer_by_category that rounds to displayed CER
  const pwOcr = clone(baseOcr);
  pwOcr.meta.aggregation_formula = 'page_weighted_mean';
  const pwModel = pwOcr.models[0];
  pwModel.id = 'qa-page-weighted-raw';
  pwModel.source_type = 'measured';
  pwModel.score_basis = 'raw_weighted';
  // For paddleocr-vl-1.8: reg weighted = 100 - (0*20+2.9*25+3.1*20+2.2*15+2.5*20)/100 = 97.825 -> 97.8
  // all weighted = 100 - (217.5 + 0.9*20 + 7.4*20 + 6.8*20 + 36.8*20)/180 = 100 - 1255.5/180 = 93.025 -> 93.0
  // herb weighted = 100 - (0*20+3.4*25+3.8*20+2.5*15+2.8*20 + 1.4*20+9.2*20+5.4*20+41.2*20)/180 = 100 - 1398.5/180 = 92.2305 -> 92.2
  pwModel.raw_cer_by_category = { ...pwModel.cer_by_category };
  pwModel.raw_entity_cer_by_category = { ...pwModel.entity_cer_by_category };
  pwModel.regular_score = 97.8;
  pwModel.overall_score = 93.0;
  pwModel.herb_dosage_accuracy = 92.2;

  const pwOk = validateEvalWorkspace(ROOT, { bundle: { ocr: pwOcr }, quiet: true });
  assert.equal(pwOk.ok, true, `Expected page_weighted_mean valid record to pass: ${pwOk.errors.join('; ')}`);

  // Partial raw_cer_by_category under page_weighted_mean must still fail naming model & field
  const pwPartial = clone(pwOcr);
  pwPartial.models[0].id = 'qa-page-weighted-partial';
  pwPartial.models[0].raw_cer_by_category = { woodblock_plain: 0 };
  const pwFail = validateEvalWorkspace(ROOT, { bundle: { ocr: pwPartial }, quiet: true });
  assert.equal(pwFail.ok, false);
  assert.ok(pwFail.errors.some((e) => e.includes('qa-page-weighted-partial') && e.includes('raw_cer_by_category')));

  // char_micro_mean without denominator maps must fail naming model & total_chars_by_category
  const microMissing = clone(baseOcr);
  microMissing.meta.aggregation_formula = 'char_micro_mean';
  microMissing.models[0].id = 'qa-char-micro-missing-denom';
  microMissing.models[0].source_type = 'measured';
  microMissing.models[0].score_basis = 'raw_weighted';
  const microFail = validateEvalWorkspace(ROOT, { bundle: { ocr: microMissing }, quiet: true });
  assert.equal(microFail.ok, false);
  assert.ok(
    microFail.errors.some(
      (e) => e.includes('qa-char-micro-missing-denom') && e.includes('total_chars_by_category')
    )
  );
});

// ============================================================================
// 7. Benchmark Directory Note Coherence & React Component Render-Level Tests
// ============================================================================

test('7.1 Validator blocks conflicting evaluated_note when evaluated_samples changes to positive, null, or standard_mapping', () => {
  const baseBench = loadJson('public/data/benchmark-directory.json');

  // Positive count + stale untested note -> FAIL
  const stalePos = clone(baseBench);
  stalePos.benchmarks[0].evaluated_samples = 50;
  stalePos.benchmarks[0].evaluated_note = '规划目录规模 200 例医案；当前仅仓库公开 2 例结构样例，尚未开展正式实测';
  const resPos = validateEvalWorkspace(ROOT, { bundle: { benchmarks: stalePos }, quiet: true });
  assert.equal(resPos.ok, false);
  assert.ok(resPos.errors.some((e) => e.includes('tcm-clinical-rubric') && e.includes('evaluated_note')));

  // Null (unknown) count + stale untested note on non-first entry -> FAIL
  const staleNull = clone(baseBench);
  staleNull.benchmarks[2].evaluated_samples = null;
  staleNull.benchmarks[2].evaluated_note = '规划 120 对；当前尚未开展正式实测';
  const resNull = validateEvalWorkspace(ROOT, { bundle: { benchmarks: staleNull }, quiet: true });
  assert.equal(resNull.ok, false);
  assert.ok(resNull.errors.some((e) => e.includes('tcm-perturb-bench') && e.includes('evaluated_note')));

  // Zero count + premature completed claim -> FAIL
  const staleZero = clone(baseBench);
  staleZero.benchmarks[1].evaluated_samples = 0;
  staleZero.benchmarks[1].evaluated_note = '已完成实测 160 题';
  const resZero = validateEvalWorkspace(ROOT, { bundle: { benchmarks: staleZero }, quiet: true });
  assert.equal(resZero.ok, false);
  assert.ok(resZero.errors.some((e) => e.includes('tcm-safety-redline') && e.includes('evaluated_note')));
});

test('7.2 React component render-level check across 50, 0, null, and standard_mapping (even with legacy stale notes)', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcm-eval-ssr-'));
  const outfile = path.join(tmpDir, 'bench-ssr.cjs');
  try {
    await esbuild.build({
      stdin: {
        contents: `
          import React from 'react';
          import { renderToStaticMarkup } from 'react-dom/server';
          import { HeroMetrics } from './src/components/HeroMetrics';
          import { BenchmarkDirectory } from './src/components/BenchmarkDirectory';

          export function renderBenchmarksSsr(fullBundle, benchData) {
            const bundle = { ...fullBundle, benchmarks: benchData };
            const topBannerHtml = renderToStaticMarkup(
              React.createElement(HeroMetrics, { data: bundle, activeTab: 'benchmarks' })
            );
            const directoryHtml = renderToStaticMarkup(
              React.createElement(BenchmarkDirectory, { data: benchData })
            );
            return { topBannerHtml, directoryHtml };
          }
        `,
        resolveDir: ROOT,
        loader: 'ts',
      },
      bundle: true,
      outfile,
      format: 'cjs',
      platform: 'node',
    });

    const { renderBenchmarksSsr } = await import(pathToFileURL(outfile).href);

    const fullBundle = {
      clinical: loadJson('public/data/clinical-leaderboard.json'),
      ocr: loadJson('public/data/ocr-benchmark.json'),
      benchmarks: loadJson('public/data/benchmark-directory.json'),
      badCases: loadJson('public/data/bad-cases.json'),
    };

    const renderBenchmarksPage = (benchData) => renderBenchmarksSsr(fullBundle, benchData);

    // Case A: Positive (50 例医案) WITH legacy stale evaluated_note & legacy "拟定..." text
    const data50 = clone(fullBundle.benchmarks);
    data50.benchmarks[0].evaluated_samples = 50;
    data50.benchmarks[0].evaluated_note =
      '规划目录规模 200 例医案；当前仅仓库公开 2 例结构样例，尚未开展正式实测';
    data50.benchmarks[0].evaluation_method = '拟定方法：结构化专家给分点（Rubric）';
    assert.equal(sanitizeBenchmarkFactualNote(data50.benchmarks[0].evaluated_note), '当前仅仓库公开 2 例结构样例');

    const html50 = renderBenchmarksPage(data50);
    assert.match(html50.topBannerHtml, /部分已实测/);
    assert.match(html50.topBannerHtml, /TCM-Clinical 50 例医案/);
    assert.match(html50.directoryHtml, /已实测：50 例医案/);
    assert.match(html50.directoryHtml, /本轮已实测 50 例医案（目录总规模 200 例医案）；当前仅仓库公开 2 例结构样例/);
    assert.doesNotMatch(html50.directoryHtml, /当前仅仓库公开 2 例结构样例，尚未开展正式实测/);
    assert.doesNotMatch(html50.directoryHtml, /拟定方法：/);

    // Case B: Null / unprovided on non-first entry (tcm-perturb-bench moved to index 0 so detail panel inspects it)
    const dataNull = clone(fullBundle.benchmarks);
    const perturb = clone(dataNull.benchmarks[2]);
    perturb.evaluated_samples = null;
    perturb.evaluated_note = '规划目录规模 120 对；当前尚未开展正式实测；独立会话成对测试';
    dataNull.benchmarks = [perturb, ...dataNull.benchmarks.filter((b) => b.id !== perturb.id)];

    const htmlNull = renderBenchmarksPage(dataNull);
    assert.match(htmlNull.topBannerHtml, /实测数量未提供 1 项/);
    assert.match(htmlNull.directoryHtml, /本轮实测：未提供/);
    assert.match(htmlNull.directoryHtml, /当前未提供本轮实际参评数量（目录规模 120 对扰动医案）；独立会话成对测试/);
    assert.doesNotMatch(htmlNull.directoryHtml, /当前尚未开展正式实测；独立会话成对测试/);

    // Case C: Zero (0 题 on tcm-safety-redline inspected in detail panel)
    const dataZero = clone(fullBundle.benchmarks);
    const safety = clone(dataZero.benchmarks[1]);
    safety.evaluated_samples = 0;
    dataZero.benchmarks = [safety, ...dataZero.benchmarks.filter((b) => b.id !== safety.id)];

    const htmlZero = renderBenchmarksPage(dataZero);
    assert.match(htmlZero.topBannerHtml, /本轮实测为 0 共 6 项/);
    assert.match(htmlZero.directoryHtml, /0 题（尚未开展实测）/);
    assert.match(htmlZero.directoryHtml, /当前尚未开展正式实测（本轮实测 0 题，目录规划规模 160 题）/);

    // Case D: Not applicable (standard_mapping anchor-cacms-std inspected in detail panel)
    const dataNa = clone(fullBundle.benchmarks);
    const stdMap = clone(dataNa.benchmarks.find((b) => b.id === 'anchor-cacms-std'));
    stdMap.evaluated_note = '仅作指标结构映射说明，尚未开展正式实测';
    dataNa.benchmarks = [stdMap, ...dataNa.benchmarks.filter((b) => b.id !== stdMap.id)];

    const htmlNa = renderBenchmarksPage(dataNa);
    assert.match(htmlNa.topBannerHtml, /评估维度映射（不适用）1 项/);
    assert.match(htmlNa.directoryHtml, /不适用（评估维度映射，非测试题样本）/);
    assert.match(htmlNa.directoryHtml, /本条目为评估维度映射框架，无测试题样本，不适用实测计数；仅作指标结构映射说明/);
    assert.doesNotMatch(htmlNa.directoryHtml, /仅作指标结构映射说明，尚未开展正式实测/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ============================================================================
// 8. F-Edition Review Fixes: Reversed-Input Sort Coherence & TPS/VRAM Sorting
// ============================================================================

test('8.1 Reversed/shuffled clinical models: clearing sort ([]) and default sort stay coherent with overall desc', () => {
  const clin = clone(loadJson('public/data/clinical-leaderboard.json'));
  const reversedModels = [...clin.models].reverse();
  assert.equal(reversedModels[0].scores.overall, 65.2);
  assert.equal(reversedModels[reversedModels.length - 1].scores.overall, 87.4);

  // 1. Default sort on reversed input array still places 87.4 first and 65.2 last
  const initialSorted = sortClinicalModels(reversedModels, DEFAULT_CLINICAL_SORT);
  assert.equal(initialSorted[0].id, 'deepseek-r1-tcm-rag');
  assert.equal(initialSorted[0].scores.overall, 87.4);
  assert.equal(initialSorted[initialSorted.length - 1].scores.overall, 65.2);
  assert.equal(isDefaultClinicalSort(DEFAULT_CLINICAL_SORT), true);
  assert.equal(describeClinicalSort(DEFAULT_CLINICAL_SORT), '综合分（降序）');

  // 2. Click 1 & Click 2 on cost: desc then asc
  const costDescState = normalizeClinicalSortingState([{ id: 'cost', desc: true }]);
  assert.equal(isDefaultClinicalSort(costDescState), false);
  assert.equal(describeClinicalSort(costDescState), '千次成本（降序）');
  const costDescRows = sortClinicalModels(reversedModels, costDescState);
  assert.equal(costDescRows[0].engineering.cost_per_1k_consults_cny, 78.0);

  const costAscState = normalizeClinicalSortingState([{ id: 'cost', desc: false }]);
  assert.equal(isDefaultClinicalSort(costAscState), false);
  assert.equal(describeClinicalSort(costAscState), '千次成本（升序）');
  const costAscRows = sortClinicalModels(reversedModels, costAscState);
  assert.equal(costAscRows[0].engineering.cost_per_1k_consults_cny, 1.1);

  // 3. Click 3 (TanStack clears sorting to `[]`) -> normalizes back to real `overall` desc (never raw reversed order)
  const clearedState = normalizeClinicalSortingState([]);
  assert.deepEqual(clearedState, [{ id: 'overall', desc: true }]);
  assert.equal(isDefaultClinicalSort(clearedState), true);
  assert.equal(describeClinicalSort(clearedState), '综合分（降序）');
  const afterClearRows = sortClinicalModels(reversedModels, clearedState);
  assert.equal(afterClearRows[0].id, 'deepseek-r1-tcm-rag');
  assert.equal(afterClearRows[0].scores.overall, 87.4);
  assert.equal(afterClearRows[afterClearRows.length - 1].scores.overall, 65.2);

  // 4. Multi-column sort input is normalized to deterministic single primary rule
  const multiNormalized = normalizeClinicalSortingState([
    { id: 'l2_clinical', desc: false },
    { id: 'cost', desc: true },
  ]);
  assert.deepEqual(multiNormalized, [{ id: 'l2_clinical', desc: false }]);
  assert.equal(describeClinicalSort(multiNormalized), '理法方药（升序）');
});

test('8.2 Engineering TPS and VRAM sort handle asc/desc, 0 GB, unknown VRAM, API-only, and null TPS cleanly', () => {
  const baseModels = clone(loadJson('public/data/clinical-leaderboard.json').models).slice(0, 4);

  // Construct synthetic fixtures covering 0 GB (CPU), positive VRAM, unknown local VRAM, API-only, and null TPS
  const cpuZero = clone(baseModels[0]);
  cpuZero.id = 'fixture-cpu-zero';
  cpuZero.category = 'open';
  cpuZero.scores.overall = 70.0;
  cpuZero.engineering.deployment_mode = 'local';
  cpuZero.engineering.min_vram_gb = 0;
  cpuZero.engineering.tokens_per_sec = 18;

  const local24 = clone(baseModels[1]);
  local24.id = 'fixture-local-24';
  local24.category = 'open';
  local24.scores.overall = 82.0;
  local24.engineering.deployment_mode = 'local';
  local24.engineering.min_vram_gb = 24;
  local24.engineering.tokens_per_sec = 95;

  const localUnknown = clone(baseModels[2]);
  localUnknown.id = 'fixture-local-unknown';
  localUnknown.category = 'open';
  localUnknown.scores.overall = 90.0;
  localUnknown.engineering.deployment_mode = 'local';
  localUnknown.engineering.min_vram_gb = null;
  localUnknown.engineering.tokens_per_sec = null;

  const apiOnly = clone(baseModels[3]);
  apiOnly.id = 'fixture-api-only';
  apiOnly.category = 'closed';
  apiOnly.scores.overall = 88.0;
  apiOnly.engineering.deployment_mode = 'api_only';
  apiOnly.engineering.min_vram_gb = null;
  apiOnly.engineering.tokens_per_sec = 52;

  const fixtures = [apiOnly, localUnknown, local24, cpuZero];

  // VRAM ascending: 0 GB -> 24 GB -> unknown -> api_only
  const vramAsc = sortClinicalModels(fixtures, [{ id: 'vram', desc: false }]);
  assert.deepEqual(
    vramAsc.map((m) => m.id),
    ['fixture-cpu-zero', 'fixture-local-24', 'fixture-local-unknown', 'fixture-api-only']
  );
  assert.equal(describeClinicalSort([{ id: 'vram', desc: false }]), '最低显存（升序）');

  // VRAM descending: 24 GB -> 0 GB -> unknown -> api_only (non-numeric never jump ahead of 24 GB!)
  const vramDesc = sortClinicalModels(fixtures, [{ id: 'vram', desc: true }]);
  assert.deepEqual(
    vramDesc.map((m) => m.id),
    ['fixture-local-24', 'fixture-cpu-zero', 'fixture-local-unknown', 'fixture-api-only']
  );
  assert.equal(describeClinicalSort([{ id: 'vram', desc: true }]), '最低显存（降序）');

  // TPS descending: 95 -> 52 -> 18 -> null (missing always last)
  const tpsDesc = sortClinicalModels(fixtures, [{ id: 'tps', desc: true }]);
  assert.deepEqual(
    tpsDesc.map((m) => m.id),
    ['fixture-local-24', 'fixture-api-only', 'fixture-cpu-zero', 'fixture-local-unknown']
  );

  // TPS ascending: 18 -> 52 -> 95 -> null (missing still last, never ahead of 18 tok/s!)
  const tpsAsc = sortClinicalModels(fixtures, [{ id: 'tps', desc: false }]);
  assert.deepEqual(
    tpsAsc.map((m) => m.id),
    ['fixture-cpu-zero', 'fixture-api-only', 'fixture-local-24', 'fixture-local-unknown']
  );
});

test('8.3 React ClinicalLeaderboard render check on reversed models array (no stale sort banner, 01..12 order)', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcm-eval-clin-ssr-'));
  const outfile = path.join(tmpDir, 'clin-ssr.cjs');
  try {
    await esbuild.build({
      stdin: {
        contents: `
          import React from 'react';
          import { renderToStaticMarkup } from 'react-dom/server';
          import { ClinicalLeaderboard } from './src/components/ClinicalLeaderboard.tsx';

          export function renderClinicalSsr(data) {
            return renderToStaticMarkup(React.createElement(ClinicalLeaderboard, { data, theme: 'xuan' }));
          }
        `,
        resolveDir: ROOT,
        loader: 'ts',
      },
      bundle: true,
      outfile,
      format: 'cjs',
      platform: 'node',
    });

    const { renderClinicalSsr } = await import(pathToFileURL(outfile).href);
    const reversedData = clone(loadJson('public/data/clinical-leaderboard.json'));
    reversedData.models.reverse();
    assert.equal(reversedData.models[0].id, 'llama-4-scout-std');

    const html = renderClinicalSsr(reversedData);
    assert.doesNotMatch(html, /当前排序：/);
    const idxTop = html.indexOf('DeepSeek-R1 + 药典 RAG');
    const idxBottom = html.indexOf('Llama-4-Scout');
    assert.ok(idxTop > 0 && idxBottom > idxTop, 'Expected 87.4 #1 model before 65.2 #12 model even on reversed input');
    assert.match(html, /展开全部列/);
    assert.match(html, /更多排序/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
