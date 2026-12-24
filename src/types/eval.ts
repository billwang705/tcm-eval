export type ThemeMode = 'xuan' | 'modern';

export type NavTab = 'clinical' | 'ocr' | 'benchmarks' | 'cases';

export type DataSourceType = 'demo' | 'measured' | 'third_party' | 'vendor' | 'paper';

export type ScoreBasisType = 'raw_weighted' | 'demo_preset' | 'displayed_subscores' | 'external_reported';

export type SafetyStatus = 'pass' | 'warning' | 'redline_fail' | 'untested';

export type DeploymentMode = 'api_only' | 'local' | 'hybrid';

export interface ClinicalModelScores {
  overall: number;
  l1_foundation: number | null;
  l2_clinical_reasoning: number | null;
  l2_perturbation: number | null;
  l3_multi_turn: number | null;
  l0_safety: number | null;
  hallucination_citation_acc: number | null;
}

export interface ClinicalRawScores {
  l1_foundation?: number;
  l2_clinical_reasoning?: number;
  l2_perturbation?: number;
  l3_multi_turn?: number;
  l0_safety?: number;
}

export interface ClinicalEngineering {
  deployment_mode?: DeploymentMode;
  cost_per_1k_consults_cny: number | null;
  tokens_per_sec: number | null;
  ttft_sec: number | null;
  min_vram_gb: number | null;
}

export interface ClinicalModel {
  id: string;
  name: string;
  organization: string;
  release_date?: string;
  source_type?: DataSourceType;
  score_basis?: ScoreBasisType;
  external_source_note?: string;
  category: 'closed' | 'open' | 'tcm_vertical';
  parameter_size: string;
  license: string;
  thinking_mode: 'high' | 'medium' | 'standard';
  rag_enabled: boolean;
  scores: ClinicalModelScores;
  raw_scores?: ClinicalRawScores;
  safety_status: SafetyStatus | null;
  safety_notes?: string;
  engineering: ClinicalEngineering;
  provenance: {
    dataset_version: string;
    eval_date: string;
    prompt_hash: string;
    judge_panel: string;
  };
}

export interface ClinicalWeights {
  l1_foundation: number;
  l2_clinical_reasoning: number;
  l2_perturbation: number;
  l3_multi_turn: number;
  l0_safety: number;
}

export interface ClinicalLeaderboardData {
  meta: {
    version: string;
    updated_at: string;
    is_demo_data: boolean;
    data_status?: 'demo' | 'measured' | 'mixed';
    hardware_note?: string;
    eval_protocol: string;
    scoring_rule_note?: string;
    weights: ClinicalWeights;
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
  source_type?: DataSourceType;
  score_basis?: ScoreBasisType;
  external_source_note?: string;
  deployment_mode?: DeploymentMode;
  license?: string;
  params?: string;
  cer_by_category: Record<string, number>;
  entity_cer_by_category: Record<string, number>;
  regular_score: number;
  overall_score: number;
  herb_dosage_accuracy: number;
  latency_sec_per_page: number | null;
  coord_granularity: '逐字' | '行列' | '段落' | '无';
  api_available: boolean;
  min_vram_gb: number | null;
}

export interface OcrBenchmarkData {
  meta: {
    title: string;
    pareto_title: string;
    version: string;
    updated_at: string;
    is_demo_data: boolean;
    data_status?: 'demo' | 'measured' | 'mixed';
    aggregation_formula?: 'category_macro_mean' | 'page_weighted_mean' | 'char_micro_mean';
    aggregation_note?: string;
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
  sample_unit?: string;
  secondary_scale?: string;
  scale_nature?: 'planned_catalog' | 'measured_active' | 'external_anchor' | 'standard_mapping';
  evaluated_samples?: number | null;
  evaluated_note?: string;
  split_applicable?: boolean;
  public_ratio: number;
  private_ratio: number;
  scoring_weight_note?: string;
  contamination_risk?: string;
  languages_modalities: string[];
  evaluation_method: string;
  judge_agreement?: string;
  measured_agreement?: string | null;
  anti_contamination: string;
  summary: string;
  subtasks: {
    name: string;
    count: number | null;
    count_note?: string;
    metric: string;
  }[];
  prompt_protocol: string;
  license?: string;
  source_url?: string | null;
  source_label?: string;
  source_verified?: boolean;
}

export interface BenchmarkDirectoryData {
  meta: {
    version: string;
    updated_at: string;
    data_status?: 'planned_preview' | 'active_release' | 'mixed';
    scope_note?: string;
  };
  benchmarks: BenchmarkEntry[];
}

export interface ClinicalBadCase {
  id: string;
  title: string;
  source_type?: DataSourceType;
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
  source_type?: DataSourceType;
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
    data_status?: 'demo' | 'measured' | 'mixed';
  };
  clinical_cases: ClinicalBadCase[];
  ocr_cases: OcrBadCase[];
}
