import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';

const TARGETS = [
  {
    key: 'clinical',
    name: 'Clinical Leaderboard',
    schema: 'datasets/schema/clinical-leaderboard.schema.json',
    data: 'public/data/clinical-leaderboard.json',
  },
  {
    key: 'ocr',
    name: 'OCR Benchmark',
    schema: 'datasets/schema/ocr-benchmark.schema.json',
    data: 'public/data/ocr-benchmark.json',
  },
  {
    key: 'benchmarks',
    name: 'Benchmark Directory',
    schema: 'datasets/schema/benchmark-directory.schema.json',
    data: 'public/data/benchmark-directory.json',
  },
  {
    key: 'badCases',
    name: 'Bad Cases',
    schema: 'datasets/schema/bad-cases.schema.json',
    data: 'public/data/bad-cases.json',
  },
];

const BENCH_UNTESTED_CLAIM_RE =
  /尚未开展|尚未运行|尚未发布|未开展.*实测|未运行.*实测|待实测|实测(?:样本|数量)?(?:均)?为\s*0|0\s*实测|当前.*(?:为|属)?模拟(?:演示)?(?:数据|成绩|值)/;
const BENCH_POSITIVE_CLAIM_RE = /已(?:完成|开展|纳入).*实测|已实测\s*[1-9]/;

export function round1(val) {
  return Math.round((val + Number.EPSILON) * 10) / 10;
}

function isFiniteInRange(val, min, max) {
  return typeof val === 'number' && Number.isFinite(val) && val >= min && val <= max;
}

function resolveRecordSource(recordSource, fallbackIsDemo) {
  if (recordSource) return recordSource;
  return fallbackIsDemo ? 'demo' : 'measured';
}

function resolveDefaultBasis(effectiveSource) {
  if (effectiveSource === 'demo') return 'demo_preset';
  if (effectiveSource === 'paper' || effectiveSource === 'vendor') return 'external_reported';
  return 'raw_weighted';
}

function validateSourceAndBasis(datasetLabel, model, effectiveSource, effectiveBasis, fail) {
  if (effectiveBasis === 'demo_preset' && effectiveSource !== 'demo') {
    fail(
      `${datasetLabel} model "${model.id}": source_type="${effectiveSource}" conflicts with score_basis="demo_preset" (demo_preset is only valid for demo records)`
    );
    return false;
  }

  if (effectiveSource === 'measured' && effectiveBasis !== 'raw_weighted') {
    fail(
      `${datasetLabel} model "${model.id}": source_type="measured" conflicts with score_basis="${effectiveBasis}" (platform-measured scores must use raw_weighted)`
    );
    return false;
  }

  if (effectiveSource === 'third_party' && effectiveBasis === 'external_reported') {
    fail(
      `${datasetLabel} model "${model.id}": source_type="third_party" conflicts with score_basis="external_reported"`
    );
    return false;
  }

  if (effectiveBasis === 'external_reported') {
    const note = typeof model.external_source_note === 'string' ? model.external_source_note.trim() : '';
    if (!note) {
      fail(
        `${datasetLabel} model "${model.id}": score_basis="external_reported" requires a non-empty external_source_note explaining source and verification`
      );
      return false;
    }
  }

  return true;
}

function validateMetaSourceCoherence(datasetLabel, meta, effectiveSources, fail, warn) {
  const uniqueSources = new Set(effectiveSources);
  const hasDemo = uniqueSources.has('demo');
  const hasNonDemo = Array.from(uniqueSources).some((s) => s !== 'demo');

  if (meta.data_status === 'measured' && hasDemo) {
    fail(
      `${datasetLabel}: meta.data_status is "measured" but dataset contains demo record(s); set meta.data_status="mixed" for reverse-mixed datasets or remove demo records`
    );
  } else if (!meta.is_demo_data && meta.data_status !== 'mixed' && hasDemo) {
    fail(
      `${datasetLabel}: meta.is_demo_data is false without meta.data_status="mixed", but dataset contains demo record(s)`
    );
  } else if (hasDemo && hasNonDemo && meta.data_status && meta.data_status !== 'mixed') {
    warn(
      `${datasetLabel}: dataset mixes demo and non-demo records (${Array.from(uniqueSources).join(', ')}) while meta.data_status="${meta.data_status}" (recommend "mixed")`
    );
  }
}

/**
 * Validates that a category-keyed numeric map covers every expected category ID with
 * finite numbers within [minVal, maxVal], with no empty objects, missing keys, or unknown keys.
 */
function validateCategoryNumericMap({
  datasetLabel,
  modelId,
  fieldName,
  mapObj,
  expectedCatIds,
  minVal,
  maxVal,
  requireInteger = false,
  fail,
}) {
  if (mapObj === null || typeof mapObj !== 'object' || Array.isArray(mapObj)) {
    fail(`${datasetLabel} model="${modelId}" field=${fieldName}: must be a non-null category-keyed object`);
    return false;
  }

  const keys = Object.keys(mapObj);
  if (keys.length === 0) {
    fail(
      `${datasetLabel} model="${modelId}" field=${fieldName}: empty object is not allowed (missing categories: ${expectedCatIds.join(', ')})`
    );
    return false;
  }

  const expectedSet = new Set(expectedCatIds);
  let valid = true;

  for (const cid of expectedCatIds) {
    if (!Object.prototype.hasOwnProperty.call(mapObj, cid)) {
      fail(`${datasetLabel} model="${modelId}" field=${fieldName} category="${cid}": missing category entry`);
      valid = false;
      continue;
    }
    const val = mapObj[cid];
    if (!isFiniteInRange(val, minVal, maxVal) || (requireInteger && !Number.isInteger(val))) {
      fail(
        `${datasetLabel} model="${modelId}" field=${fieldName} category="${cid}": invalid value ${JSON.stringify(val)} (expected finite ${requireInteger ? 'integer' : 'number'} in [${minVal}, ${maxVal}])`
      );
      valid = false;
    }
  }

  for (const k of keys) {
    if (!expectedSet.has(k)) {
      fail(
        `${datasetLabel} model="${modelId}" field=${fieldName} category="${k}": unknown category id not declared in categories`
      );
      valid = false;
    }
  }

  return valid;
}

/**
 * Computes an OCR aggregated score (100 - aggregated error rate) using full precision
 * and guarding denominators and Number.isFinite both before and after calculation.
 */
function computeProtectedOcrAggregation({
  modelId,
  scoreField,
  formula,
  targetCats,
  errorMap,
  countMap,
  countFieldName,
  fail,
}) {
  if (!Array.isArray(targetCats) || targetCats.length === 0) {
    fail(`OCR model="${modelId}" field=${scoreField} formula=${formula}: target category set is empty`);
    return null;
  }

  let numerator = 0;
  let denominator = 0;

  for (const cat of targetCats) {
    const errVal = errorMap?.[cat.id];
    if (!isFiniteInRange(errVal, 0, 100)) {
      fail(
        `OCR model="${modelId}" field=${scoreField} category="${cat.id}" formula=${formula}: non-finite or out-of-range error rate (${JSON.stringify(errVal)})`
      );
      return null;
    }

    let weight = 1;
    if (formula === 'category_macro_mean') {
      weight = 1;
    } else if (formula === 'page_weighted_mean') {
      weight = cat.sample_pages;
      if (!isFiniteInRange(weight, 1, Infinity)) {
        fail(
          `OCR model="${modelId}" field=${scoreField} category="${cat.id}" formula=${formula}: invalid sample_pages denominator (${JSON.stringify(weight)})`
        );
        return null;
      }
    } else if (formula === 'char_micro_mean') {
      weight = countMap?.[cat.id];
      if (!isFiniteInRange(weight, 1, Infinity) || !Number.isInteger(weight)) {
        fail(
          `OCR model="${modelId}" field=${scoreField} category="${cat.id}" formula=${formula}: missing or invalid positive integer ${countFieldName}["${cat.id}"] (${JSON.stringify(weight)})`
        );
        return null;
      }
    } else {
      fail(`OCR model="${modelId}" field=${scoreField}: unsupported aggregation_formula="${formula}"`);
      return null;
    }

    numerator += errVal * weight;
    denominator += weight;
  }

  if (!Number.isFinite(denominator) || denominator <= 0) {
    fail(
      `OCR model="${modelId}" field=${scoreField} formula=${formula}: invalid non-positive or non-finite denominator (${denominator})`
    );
    return null;
  }

  const meanError = numerator / denominator;
  const rawScore = 100 - meanError;
  const roundedScore = round1(rawScore);

  if (!Number.isFinite(meanError) || !Number.isFinite(rawScore) || !Number.isFinite(roundedScore)) {
    fail(
      `OCR model="${modelId}" field=${scoreField} formula=${formula}: aggregation produced non-finite result (${rawScore})`
    );
    return null;
  }

  return { rawScore, roundedScore };
}

/**
 * Validates all 4 JSON datasets in `rootDir` (or an injected in-memory bundle for tests).
 */
export function validateEvalWorkspace(rootDir = process.cwd(), options = {}) {
  const quiet = Boolean(options.quiet);
  const ajv = new Ajv({ allErrors: true, strict: false });
  addFormats(ajv);

  const errors = [];
  const warnings = [];
  const passes = [];
  const loaded = {};

  const fail = (msg) => {
    errors.push(msg);
    if (!quiet) console.error(`[FAIL] ${msg}`);
  };
  const warn = (msg) => {
    warnings.push(msg);
    if (!quiet) console.warn(`[WARN] ${msg}`);
  };
  const pass = (msg) => {
    passes.push(msg);
    if (!quiet) console.log(`[PASS] ${msg}`);
  };

  // 1. JSON Schema contract check
  for (const item of TARGETS) {
    const schemaPath = path.join(rootDir, item.schema);
    const dataPath = path.join(rootDir, item.data);

    const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf-8'));
    const data = options.bundle?.[item.key]
      ? JSON.parse(JSON.stringify(options.bundle[item.key]))
      : JSON.parse(fs.readFileSync(dataPath, 'utf-8'));
    loaded[item.key] = data;

    const validate = ajv.compile(schema);
    const ok = validate(data);

    if (!ok) {
      const detail = (validate.errors ?? [])
        .map((err) => {
          // Include model/benchmark id if error path points inside models[i] or benchmarks[i]
          const match = /^\/(models|benchmarks)\/(\d+)(\/.*)?$/.exec(err.instancePath || '');
          let idHint = '';
          if (match) {
            const collection = data?.[match[1]];
            const entryId = collection?.[Number(match[2])]?.id;
            if (entryId) idHint = ` [id="${entryId}"]`;
          }
          return `${err.instancePath || '/'}${idHint} ${err.message}`;
        })
        .join('; ');
      fail(`Schema check failed for ${item.name} (${item.data}): ${detail}`);
    } else {
      pass(`Schema: ${item.name} (${item.data})`);
    }
  }

  // 2. Clinical Leaderboard record-level semantic & calculation validation
  if (loaded.clinical) {
    const { meta, models } = loaded.clinical;
    const w = meta.weights;
    const weightKeys = ['l1_foundation', 'l2_clinical_reasoning', 'l2_perturbation', 'l3_multi_turn', 'l0_safety'];
    const weightValid = weightKeys.every((k) => isFiniteInRange(w?.[k], 0, 1));
    const weightSum = weightKeys.reduce((acc, k) => acc + (Number(w?.[k]) || 0), 0);

    if (!weightValid || !Number.isFinite(weightSum) || Math.abs(weightSum - 1.0) > 1e-6) {
      fail(`Clinical weights must be finite numbers in [0, 1] summing to 1.0, got ${weightSum}`);
    } else {
      pass(`Clinical weights sum check (${weightSum.toFixed(2)})`);
    }

    const effectiveSources = [];
    const seenIds = new Set();

    for (const m of models) {
      if (seenIds.has(m.id)) {
        fail(`Duplicate clinical model id: "${m.id}"`);
      }
      seenIds.add(m.id);

      const effectiveSource = resolveRecordSource(m.source_type, meta.is_demo_data);
      const effectiveBasis = m.score_basis ?? resolveDefaultBasis(effectiveSource);
      effectiveSources.push(effectiveSource);

      if (!validateSourceAndBasis('Clinical', m, effectiveSource, effectiveBasis, fail)) {
        continue;
      }

      if (!isFiniteInRange(m.scores?.overall, 0, 100)) {
        fail(`Clinical model "${m.id}" field=scores.overall: must be a finite number in [0, 100]`);
        continue;
      }

      // Missing-value & deployment consistency check
      if (m.engineering.deployment_mode === 'api_only' && m.engineering.min_vram_gb !== null) {
        fail(`Clinical model "${m.id}" is marked api_only but has non-null min_vram_gb (${m.engineering.min_vram_gb})`);
      }
      if (m.category === 'closed' && m.engineering.min_vram_gb === 0) {
        fail(`Clinical model "${m.id}" is closed-source but uses 0 for min_vram_gb instead of null`);
      }

      // Optional raw_scores completeness & display rounding consistency check
      if (m.raw_scores !== undefined) {
        const rawOk = validateCategoryNumericMap({
          datasetLabel: 'Clinical',
          modelId: m.id,
          fieldName: 'raw_scores',
          mapObj: m.raw_scores,
          expectedCatIds: weightKeys,
          minVal: 0,
          maxVal: 100,
          fail,
        });
        if (!rawOk) continue;

        let rawMismatch = false;
        for (const k of weightKeys) {
          const dispVal = m.scores?.[k];
          if (!isFiniteInRange(dispVal, 0, 100) || Math.abs(round1(m.raw_scores[k]) - dispVal) > 1e-6) {
            fail(
              `Clinical model "${m.id}" field=raw_scores.${k}: raw value ${m.raw_scores[k]} rounds to ${round1(m.raw_scores[k]).toFixed(1)}, contradicting displayed scores.${k}=${JSON.stringify(dispVal)}`
            );
            rawMismatch = true;
          }
        }
        if (rawMismatch) continue;
      }

      const sourceScores = m.raw_scores ?? m.scores;
      const missingDims = weightKeys.filter((k) => sourceScores?.[k] === null || sourceScores?.[k] === undefined);
      const invalidDims = weightKeys.filter(
        (k) => sourceScores?.[k] !== null && sourceScores?.[k] !== undefined && !isFiniteInRange(sourceScores[k], 0, 100)
      );

      if (invalidDims.length > 0) {
        fail(`Clinical model "${m.id}": non-finite or out-of-range subscores on [${invalidDims.join(', ')}]`);
        continue;
      }

      if (missingDims.length > 0) {
        if (effectiveBasis !== 'external_reported') {
          fail(
            `Clinical model "${m.id}" (source=${effectiveSource}, basis=${effectiveBasis}) has missing weighted subscores: ${missingDims.join(', ')}`
          );
        } else {
          warn(
            `Clinical model "${m.id}" uses external_reported overall (${m.scores.overall}) with unprovided subscores [${missingDims.join(', ')}] — note: ${m.external_source_note}`
          );
        }
        continue;
      }

      const rawWeighted = weightKeys.reduce((acc, k) => acc + sourceScores[k] * w[k], 0);
      const roundedWeighted = round1(rawWeighted);
      if (!Number.isFinite(rawWeighted) || !Number.isFinite(roundedWeighted)) {
        fail(`Clinical model "${m.id}": weighted calculation produced non-finite value (${rawWeighted})`);
        continue;
      }

      const rawDelta = m.scores.overall - rawWeighted;
      const displayDiff = round1(m.scores.overall - roundedWeighted);

      if (!Number.isFinite(displayDiff) || Math.abs(displayDiff) > 0) {
        const detail = `model="${m.id}" (source=${effectiveSource}, basis=${effectiveBasis}): stored overall=${m.scores.overall.toFixed(1)}, weighted=${rawWeighted.toFixed(3)} -> rounded=${roundedWeighted.toFixed(1)} (delta=${rawDelta >= 0 ? '+' : ''}${rawDelta.toFixed(3)})`;

        if (effectiveSource === 'measured' || effectiveBasis === 'raw_weighted') {
          fail(`Clinical weighted score mismatch on ${detail}`);
        } else if (effectiveBasis === 'displayed_subscores') {
          if (Math.abs(rawDelta) > 0.1 + 1e-6) {
            fail(`Clinical displayed_subscores deviation exceeds rounding tolerance on ${detail}`);
          } else {
            warn(`Clinical displayed_subscores 0.1 rounding-boundary difference: ${detail}`);
          }
        } else if (effectiveBasis === 'external_reported') {
          warn(`Clinical external_reported value differs from platform weight formula (${m.external_source_note}): ${detail}`);
        } else {
          const kindLabel =
            Math.abs(rawDelta) <= 0.1 + 1e-6
              ? 'demo subscore rounding-boundary difference (<=0.1)'
              : 'demo preset discrepancy (not a rounding difference)';
          warn(`Clinical ${kindLabel} — preserved without auto-overwriting: ${detail}`);
        }
      }
    }

    validateMetaSourceCoherence('Clinical Leaderboard', meta, effectiveSources, fail, warn);
  }

  // 3. OCR Benchmark single-formula aggregation, raw/display completeness & consistency validation
  if (loaded.ocr) {
    const { meta, categories, models } = loaded.ocr;
    const formula = meta.aggregation_formula ?? 'category_macro_mean';
    const catIds = Array.isArray(categories) ? categories.map((c) => c.id) : [];
    const regCats = Array.isArray(categories) ? categories.filter((c) => c.group === 'regular') : [];

    if (catIds.length === 0 || regCats.length === 0) {
      fail(`OCR Benchmark: categories (${catIds.length}) and regular categories (${regCats.length}) must be non-empty`);
    }
    for (const c of categories ?? []) {
      if (!isFiniteInRange(c.sample_pages, 1, Infinity) || !Number.isInteger(c.sample_pages)) {
        fail(`OCR Benchmark category="${c.id}": sample_pages must be a positive integer, got ${JSON.stringify(c.sample_pages)}`);
      }
    }

    const effectiveSources = [];
    const seenIds = new Set();

    for (const m of models) {
      if (seenIds.has(m.id)) {
        fail(`Duplicate OCR model id: "${m.id}"`);
      }
      seenIds.add(m.id);

      const effectiveSource = resolveRecordSource(m.source_type, meta.is_demo_data);
      const effectiveBasis = m.score_basis ?? resolveDefaultBasis(effectiveSource);
      effectiveSources.push(effectiveSource);

      if (!validateSourceAndBasis('OCR', m, effectiveSource, effectiveBasis, fail)) {
        continue;
      }

      let modelValid = true;

      // 3a. Validate required display maps against all category IDs
      const dispCerOk = validateCategoryNumericMap({
        datasetLabel: 'OCR',
        modelId: m.id,
        fieldName: 'cer_by_category',
        mapObj: m.cer_by_category,
        expectedCatIds: catIds,
        minVal: 0,
        maxVal: 100,
        fail,
      });
      const dispEntOk = validateCategoryNumericMap({
        datasetLabel: 'OCR',
        modelId: m.id,
        fieldName: 'entity_cer_by_category',
        mapObj: m.entity_cer_by_category,
        expectedCatIds: catIds,
        minVal: 0,
        maxVal: 100,
        fail,
      });
      if (!dispCerOk || !dispEntOk) modelValid = false;

      // 3b. Validate optional raw_cer_by_category completeness & 1-decimal rounding consistency with display
      if (m.raw_cer_by_category !== undefined) {
        const rawCerOk = validateCategoryNumericMap({
          datasetLabel: 'OCR',
          modelId: m.id,
          fieldName: 'raw_cer_by_category',
          mapObj: m.raw_cer_by_category,
          expectedCatIds: catIds,
          minVal: 0,
          maxVal: 100,
          fail,
        });
        if (!rawCerOk) {
          modelValid = false;
        } else if (dispCerOk) {
          for (const cid of catIds) {
            const rawVal = m.raw_cer_by_category[cid];
            const dispVal = m.cer_by_category[cid];
            if (Math.abs(round1(rawVal) - dispVal) > 1e-6) {
              fail(
                `OCR model="${m.id}" field=raw_cer_by_category category="${cid}": raw value ${rawVal} rounds to ${round1(rawVal).toFixed(1)}, contradicting displayed cer_by_category["${cid}"]=${dispVal}`
              );
              modelValid = false;
            }
          }
        }
      }

      // 3c. Validate optional raw_entity_cer_by_category completeness & 1-decimal rounding consistency with display
      if (m.raw_entity_cer_by_category !== undefined) {
        const rawEntOk = validateCategoryNumericMap({
          datasetLabel: 'OCR',
          modelId: m.id,
          fieldName: 'raw_entity_cer_by_category',
          mapObj: m.raw_entity_cer_by_category,
          expectedCatIds: catIds,
          minVal: 0,
          maxVal: 100,
          fail,
        });
        if (!rawEntOk) {
          modelValid = false;
        } else if (dispEntOk) {
          for (const cid of catIds) {
            const rawVal = m.raw_entity_cer_by_category[cid];
            const dispVal = m.entity_cer_by_category[cid];
            if (Math.abs(round1(rawVal) - dispVal) > 1e-6) {
              fail(
                `OCR model="${m.id}" field=raw_entity_cer_by_category category="${cid}": raw value ${rawVal} rounds to ${round1(rawVal).toFixed(1)}, contradicting displayed entity_cer_by_category["${cid}"]=${dispVal}`
              );
              modelValid = false;
            }
          }
        }
      }

      // 3d. Validate optional or required denominator maps (char_micro_mean)
      if (formula === 'char_micro_mean' || m.total_chars_by_category !== undefined) {
        const charsOk = validateCategoryNumericMap({
          datasetLabel: 'OCR',
          modelId: m.id,
          fieldName: 'total_chars_by_category',
          mapObj: m.total_chars_by_category,
          expectedCatIds: catIds,
          minVal: 1,
          maxVal: Infinity,
          requireInteger: true,
          fail,
        });
        if (!charsOk) modelValid = false;
      }
      if (formula === 'char_micro_mean' || m.total_entities_by_category !== undefined) {
        const entsOk = validateCategoryNumericMap({
          datasetLabel: 'OCR',
          modelId: m.id,
          fieldName: 'total_entities_by_category',
          mapObj: m.total_entities_by_category,
          expectedCatIds: catIds,
          minVal: 1,
          maxVal: Infinity,
          requireInteger: true,
          fail,
        });
        if (!entsOk) modelValid = false;
      }

      // 3e. Validate stored summary score fields are finite numbers in [0, 100]
      for (const sField of ['regular_score', 'overall_score', 'herb_dosage_accuracy']) {
        if (!isFiniteInRange(m[sField], 0, 100)) {
          fail(
            `OCR model="${m.id}" field=${sField} formula=${formula}: stored score ${JSON.stringify(m[sField])} must be a finite number in [0, 100]`
          );
          modelValid = false;
        }
      }

      if (!modelValid) continue;

      // Only adopt raw_* when verified complete above; otherwise use verified complete display maps
      const cerSrc = m.raw_cer_by_category !== undefined ? m.raw_cer_by_category : m.cer_by_category;
      const entSrc =
        m.raw_entity_cer_by_category !== undefined ? m.raw_entity_cer_by_category : m.entity_cer_by_category;

      const regAgg = computeProtectedOcrAggregation({
        modelId: m.id,
        scoreField: 'regular_score',
        formula,
        targetCats: regCats,
        errorMap: cerSrc,
        countMap: m.total_chars_by_category,
        countFieldName: 'total_chars_by_category',
        fail,
      });
      const allAgg = computeProtectedOcrAggregation({
        modelId: m.id,
        scoreField: 'overall_score',
        formula,
        targetCats: categories,
        errorMap: cerSrc,
        countMap: m.total_chars_by_category,
        countFieldName: 'total_chars_by_category',
        fail,
      });
      const herbAgg = computeProtectedOcrAggregation({
        modelId: m.id,
        scoreField: 'herb_dosage_accuracy',
        formula,
        targetCats: categories,
        errorMap: entSrc,
        countMap: m.total_entities_by_category,
        countFieldName: 'total_entities_by_category',
        fail,
      });

      if (!regAgg || !allAgg || !herbAgg) continue;

      // Compute diagnostic reference values (macro & page-weighted) for audit logging only
      const regPages = regCats.reduce((s, c) => s + c.sample_pages, 0);
      const totalPages = categories.reduce((s, c) => s + c.sample_pages, 0);
      const macroReg = 100 - regCats.reduce((s, c) => s + cerSrc[c.id], 0) / regCats.length;
      const macroAll = 100 - categories.reduce((s, c) => s + cerSrc[c.id], 0) / categories.length;
      const macroHerb = 100 - categories.reduce((s, c) => s + entSrc[c.id], 0) / categories.length;
      const pageReg = 100 - regCats.reduce((s, c) => s + cerSrc[c.id] * c.sample_pages, 0) / regPages;
      const pageAll = 100 - categories.reduce((s, c) => s + cerSrc[c.id] * c.sample_pages, 0) / totalPages;
      const pageHerb = 100 - categories.reduce((s, c) => s + entSrc[c.id] * c.sample_pages, 0) / totalPages;

      const checks = [
        {
          field: 'regular_score',
          stored: m.regular_score,
          agg: regAgg,
          refNote: `macro=${round1(macroReg).toFixed(1)}, page_weighted=${round1(pageReg).toFixed(1)}`,
        },
        {
          field: 'overall_score',
          stored: m.overall_score,
          agg: allAgg,
          refNote: `macro=${round1(macroAll).toFixed(1)}, page_weighted=${round1(pageAll).toFixed(1)}`,
        },
        {
          field: 'herb_dosage_accuracy',
          stored: m.herb_dosage_accuracy,
          agg: herbAgg,
          refNote: `macro=${round1(macroHerb).toFixed(1)}, page_weighted=${round1(pageHerb).toFixed(1)}`,
        },
      ];

      for (const chk of checks) {
        const expRounded = chk.agg.roundedScore;
        const rawDelta = chk.stored - chk.agg.rawScore;
        const displayDiff = round1(chk.stored - expRounded);

        if (!Number.isFinite(displayDiff) || Math.abs(displayDiff) > 0) {
          const detail = `model="${m.id}" field=${chk.field} (formula=${formula}, source=${effectiveSource}, basis=${effectiveBasis}): stored=${chk.stored.toFixed(1)}, expected=${expRounded.toFixed(1)} [raw=${chk.agg.rawScore.toFixed(3)}, delta=${rawDelta >= 0 ? '+' : ''}${rawDelta.toFixed(3)}; ${chk.refNote}]`;

          if (effectiveSource === 'measured' || effectiveBasis === 'raw_weighted') {
            fail(`OCR aggregation mismatch on ${detail}`);
          } else if (effectiveBasis === 'displayed_subscores') {
            if (!Number.isFinite(rawDelta) || Math.abs(rawDelta) > 0.1 + 1e-6) {
              fail(`OCR displayed_subscores deviation exceeds rounding tolerance on ${detail}`);
            } else {
              warn(`OCR displayed_subscores 0.1 rounding-boundary difference: ${detail}`);
            }
          } else if (effectiveBasis === 'external_reported') {
            warn(`OCR external_reported value differs from ${formula} (${m.external_source_note}): ${detail}`);
          } else {
            const kindLabel =
              Math.abs(rawDelta) <= 0.1 + 1e-6
                ? 'demo subscore rounding-boundary difference (<=0.1)'
                : 'demo preset discrepancy (NOT a rounding error)';
            warn(`OCR ${kindLabel} — preserved without auto-overwriting: ${detail}`);
          }
        }
      }
    }

    validateMetaSourceCoherence('OCR Benchmark', meta, effectiveSources, fail, warn);
    pass(`OCR category completeness & "${formula}" audit (${models.length} models × ${catIds.length} categories)`);
  }

  // 4. Benchmark Directory ratio, unit, note consistency & source URL hygiene check
  if (loaded.benchmarks) {
    const genericRootUrls = new Set([
      'https://github.com',
      'https://github.com/',
      'http://github.com',
      'http://github.com/',
    ]);

    for (const b of loaded.benchmarks.benchmarks) {
      if (!b.sample_unit || !b.sample_unit.trim()) {
        fail(`Benchmark "${b.id}" is missing explicit sample_unit`);
      }

      const isNotApplicable = b.scale_nature === 'standard_mapping';
      const isUnprovided = !isNotApplicable && (b.evaluated_samples === null || b.evaluated_samples === undefined);
      const isZero = !isNotApplicable && b.evaluated_samples === 0;
      const isPositive = !isNotApplicable && typeof b.evaluated_samples === 'number' && b.evaluated_samples > 0;

      if (isNotApplicable && typeof b.evaluated_samples === 'number') {
        fail(`Benchmark "${b.id}" is standard_mapping (not_applicable) and must have evaluated_samples=null`);
      }

      if (b.scale_nature === 'measured_active' && !isPositive) {
        fail(
          `Benchmark "${b.id}" has scale_nature="measured_active" but evaluated_samples=${JSON.stringify(b.evaluated_samples)} (must be a positive integer)`
        );
      }

      // Guard against free-text evaluated_note contradicting structured evaluated_samples / scale_nature
      if (typeof b.evaluated_note === 'string' && b.evaluated_note.trim()) {
        const note = b.evaluated_note.trim();
        if ((isPositive || isUnprovided || isNotApplicable) && BENCH_UNTESTED_CLAIM_RE.test(note)) {
          const stateDesc = isNotApplicable
            ? 'scale_nature="standard_mapping" (not_applicable)'
            : `evaluated_samples=${JSON.stringify(b.evaluated_samples)}`;
          fail(
            `Benchmark "${b.id}" field=evaluated_note contradicts structured ${stateDesc}: "${note}" contains expiring untested/zero/demo claim`
          );
        }
        if ((isZero || isUnprovided || isNotApplicable) && BENCH_POSITIVE_CLAIM_RE.test(note)) {
          fail(
            `Benchmark "${b.id}" field=evaluated_note contradicts structured evaluated_samples=${JSON.stringify(b.evaluated_samples)}: "${note}" claims completed measurement`
          );
        }
      }

      if (b.split_applicable !== false) {
        const ratioSum = b.public_ratio + b.private_ratio;
        if (!Number.isFinite(ratioSum) || Math.abs(ratioSum - 100) > 1e-6) {
          fail(
            `Benchmark "${b.id}" public_ratio + private_ratio must equal 100 when split_applicable !== false (got ${ratioSum})`
          );
        }
      } else if (b.public_ratio !== 0 || b.private_ratio !== 0) {
        fail(`Benchmark "${b.id}" has split_applicable=false but non-zero public/private ratios`);
      }

      if (b.source_url && genericRootUrls.has(b.source_url.trim())) {
        fail(`Benchmark "${b.id}" links to unverified generic homepage "${b.source_url}"`);
      }
    }
    pass(`Benchmark directory unit, public/private split, note coherence, and URL hygiene checks`);
  }

  const ok = errors.length === 0;
  if (!quiet) {
    if (!ok) {
      console.error(`\nData validation FAILED with ${errors.length} error(s) and ${warnings.length} warning(s).`);
    } else {
      console.log(`\nValidation complete: 0 errors, ${warnings.length} audited preset/rounding warnings.`);
    }
  }

  return { ok, errors, warnings, passes };
}

// Run CLI when invoked directly
const isDirectCli =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectCli) {
  const rootArgIdx = process.argv.indexOf('--root');
  const targetRoot =
    rootArgIdx >= 0 && process.argv[rootArgIdx + 1] ? path.resolve(process.argv[rootArgIdx + 1]) : process.cwd();
  const result = validateEvalWorkspace(targetRoot);
  if (!result.ok) {
    process.exit(1);
  }
}
