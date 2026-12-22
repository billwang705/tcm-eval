export type ThemeMode = 'xuan' | 'modern';

export type NavTab = 'clinical' | 'ocr' | 'benchmarks' | 'cases';

export interface ClinicalModelScores {
  overall: number;
  l1_foundation: number;
  l2_clinical_reasoning: number;
  l2_perturbation: number;
  l3_multi_turn: number;
  l0_safety: number;
  hallucination_citation_acc: number;
}

export interface ClinicalModel {
  id: string;
  name: string;
  organization: string;
  release_date?: string;
  category: 'closed' | 'open' | 'tcm_vertical';
  parameter_size: string;
  license: string;
  thinking_mode: 'high' | 'medium' | 'standard';
  rag_enabled: boolean;
  scores: ClinicalModelScores;
  safety_status: 'pass' | 'warning' | 'redline_fail';
  safety_notes?: string;
  engineering: {
    cost_per_1k_consults_cny: number;
    tokens_per_sec: number;
    ttft_sec: number;
    min_vram_gb: number | null;
  };
  provenance: {
    dataset_version: string;
    eval_date: string;
    prompt_hash: string;
    judge_panel: string;
  };
}

export interface ClinicalLeaderboardData {
  meta: {
    version: string;
    updated_at: string;
    is_demo_data: boolean;
    hardware_note?: string;
    eval_protocol: string;
    weights: {
      l1_foundation: number;
      l2_clinical_reasoning: number;
      l2_perturbation: number;
      l3_multi_turn: number;
      l0_safety: number;
    };
  };
  models: ClinicalModel[];
}

export interface OcrCategory {
  id: string;
  name: string;
  group: 'regular' | 'irregular';
  description?: string;
  sample_pages: number;
}

export interface OcrModel {
  id: string;
  name: string;
  organization: string;
  license?: string;
  params?: string;
  cer_by_category: Record<string, number>;
  entity_cer_by_category: Record<string, number>;
  regular_score: number;
  overall_score: number;
  herb_dosage_accuracy: number;
  latency_sec_per_page: number;
  coord_granularity: '逐字' | '行列' | '段落' | '无';
  api_available: boolean;
  min_vram_gb: number;
}

export interface OcrBenchmarkData {
  meta: {
    title: string;
    pareto_title: string;
    version: string;
    updated_at: string;
    is_demo_data: boolean;
    hardware_footnote: string;
    sample_summary?: string;
  };
  categories: OcrCategory[];
  models: OcrModel[];
}

export interface BenchmarkEntry {
  id: string;
  name: string;
  short_name: string;
  track: 'clinical_llm' | 'safety' | 'ocr_vision' | 'rag_retrieval' | 'open_anchor';
  status: 'active' | 'beta' | 'anchor';
  version: string;
  updated_at: string;
  origin: string;
  total_samples: number;
  public_ratio: number;
  private_ratio: number;
  languages_modalities: string[];
  evaluation_method: string;
  judge_agreement?: string;
  anti_contamination: string;
  summary: string;
  subtasks: {
    name: string;
    count: number;
    metric: string;
  }[];
  prompt_protocol: string;
  license?: string;
  source_url?: string;
}

export interface BenchmarkDirectoryData {
  meta: {
    version: string;
    updated_at: string;
  };
  benchmarks: BenchmarkEntry[];
}

export interface ClinicalBadCase {
  id: string;
  title: string;
  domain_tag: string;
  difficulty: string;
  has_perturbation: boolean;
  patient_input: string;
  perturbation_change: string | null;
  expert_rubric: {
    dimension: string;
    weight: string;
    key_points: string;
  }[];
  safety_redline: string;
  model_outputs: {
    model_name: string;
    verdict: 'pass' | 'partial' | 'fail';
    score: number;
    response_excerpt: string;
    highlights: {
      type: 'good' | 'error' | 'redline' | 'hallucination';
      text: string;
      note: string;
    }[];
  }[];
}

export interface OcrBadCase {
  id: string;
  title: string;
  layout_type: string;
  source_era: string;
  difficulty: string;
  visual_style: 'woodblock_interlinear' | 'handwritten_rx' | 'stamped_rx';
  ground_truth_lines: {
    text: string;
    is_interlinear?: boolean;
    critical_entities?: string[];
  }[];
  model_outputs: {
    model_name: string;
    cer: number;
    entity_cer: number;
    latency_sec: number;
    recognized_text: string;
    diffs: {
      expected: string;
      actual: string;
      severity: 'critical' | 'minor';
      reason: string;
    }[];
  }[];
}

export interface BadCasesData {
  meta: {
    version: string;
    updated_at: string;
    is_demo_data: boolean;
  };
  clinical_cases: ClinicalBadCase[];
  ocr_cases: OcrBadCase[];
}
