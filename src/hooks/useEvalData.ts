import { useEffect, useState } from 'react';
import type {
  BadCasesData,
  BenchmarkDirectoryData,
  ClinicalLeaderboardData,
  OcrBenchmarkData,
} from '../types/eval';

export interface EvalBundle {
  clinical: ClinicalLeaderboardData;
  ocr: OcrBenchmarkData;
  benchmarks: BenchmarkDirectoryData;
  badCases: BadCasesData;
}

export function useEvalData() {
  const [data, setData] = useState<EvalBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const base = import.meta.env.BASE_URL || './';

    async function loadAll() {
      try {
        const [clinicalRes, ocrRes, benchmarksRes, badCasesRes] = await Promise.all([
          fetch(`${base}data/clinical-leaderboard.json`),
          fetch(`${base}data/ocr-benchmark.json`),
          fetch(`${base}data/benchmark-directory.json`),
          fetch(`${base}data/bad-cases.json`),
        ]);

        if (!clinicalRes.ok || !ocrRes.ok || !benchmarksRes.ok || !badCasesRes.ok) {
          throw new Error('加载评测 JSON 数据失败，请检查 public/data/ 文件路径。');
        }

        const [clinical, ocr, benchmarks, badCases] = await Promise.all([
          clinicalRes.json() as Promise<ClinicalLeaderboardData>,
          ocrRes.json() as Promise<OcrBenchmarkData>,
          benchmarksRes.json() as Promise<BenchmarkDirectoryData>,
          badCasesRes.json() as Promise<BadCasesData>,
        ]);

        if (active) {
          setData({ clinical, ocr, benchmarks, badCases });
          setLoading(false);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : '未知加载错误');
          setLoading(false);
        }
      }
    }

    loadAll();
    return () => {
      active = false;
    };
  }, []);

  return { data, loading, error };
}
