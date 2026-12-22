import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';

const root = process.cwd();
const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);

const targets = [
  {
    name: 'Clinical Leaderboard',
    schema: 'datasets/schema/clinical-leaderboard.schema.json',
    data: 'public/data/clinical-leaderboard.json',
  },
  {
    name: 'OCR Benchmark',
    schema: 'datasets/schema/ocr-benchmark.schema.json',
    data: 'public/data/ocr-benchmark.json',
  },
  {
    name: 'Benchmark Directory',
    schema: 'datasets/schema/benchmark-directory.schema.json',
    data: 'public/data/benchmark-directory.json',
  },
  {
    name: 'Bad Cases',
    schema: 'datasets/schema/bad-cases.schema.json',
    data: 'public/data/bad-cases.json',
  },
];

let hasError = false;

for (const item of targets) {
  const schemaPath = path.join(root, item.schema);
  const dataPath = path.join(root, item.data);

  const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf-8'));
  const data = JSON.parse(fs.readFileSync(dataPath, 'utf-8'));

  const validate = ajv.compile(schema);
  const ok = validate(data);

  if (!ok) {
    hasError = true;
    console.error(`[FAIL] ${item.name} (${item.data})`);
    for (const err of validate.errors ?? []) {
      console.error(`  - ${err.instancePath || '/'} ${err.message}`);
    }
  } else {
    console.log(`[PASS] ${item.name} (${item.data})`);
  }
}

if (hasError) {
  console.error('\nData validation failed. Fix the JSON files before deploying.');
  process.exit(1);
}

console.log('\nAll evaluation JSON datasets conform strictly to their JSON Schemas.');
