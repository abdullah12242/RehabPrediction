export interface HealthResponse {
  status: string;
  backend_ready: boolean;
  php_version?: string;
  orchestrator?: string;
  ml_service_connected?: boolean;
  model: string;
  model_version: string;
  task: string;
  features_required: number;
  trees: number;
  history_count: number;
  catalog_count?: number;
}

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: string;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

export interface GestureProtocol {
  id: number;
  code: string;
  name: string;
  body_focus: string;
  clinical_goal: string;
  key_joints: string;
  recommended_reps: number;
  logged_predictions?: number;
}

export interface CatalogResponse {
  total: number;
  items: GestureProtocol[];
}

export interface FeatureRange {
  min: number;
  p10: number;
  median: number;
  p90: number;
  max: number;
  splits: number;
}

export interface FeatureMeta {
  name: string;
  joint: string;
  axis: string | null;
  region: string;
  gain: number;
  importance_pct: number;
  split_count: number;
  range: FeatureRange;
}

export interface MovementPreset {
  id: string;
  name: string;
  description: string;
  expected_label: string;
  features: Record<string, number>;
}

export interface FeaturesResponse {
  total_features: number;
  regions: string[];
  features: FeatureMeta[];
  presets: MovementPreset[];
}

export interface TopFeatureImpact {
  name: string;
  joint: string;
  region: string;
  value: number;
  median: number;
  deviation: number;
  normalized_deviation: number;
  importance_pct: number;
  impact_score: number;
}

export interface RegionScore {
  region: string;
  avg_deviation: number;
  importance_pct: number;
}

export interface PredictionResult {
  id: string;
  created_at: string;
  sample_name: string;
  gesture_label: number;
  timestamp_s: number;
  prediction: number;
  result: string;
  confidence: number;
  probability_correct: number;
  probability_incorrect: number;
  top_features: TopFeatureImpact[];
  region_scores: RegionScore[];
  features?: Record<string, number>;
  orchestrated_by?: string;
  submitted_by?: string;
}

export interface BatchSummary {
  total: number;
  correct_count: number;
  incorrect_count: number;
  avg_confidence: number;
}

export interface BatchPredictionResponse {
  summary: BatchSummary;
  results: PredictionResult[];
  orchestrated_by?: string;
}

export interface HistoryResponse {
  items: PredictionResult[];
  stats: BatchSummary;
}

export interface JointImportance {
  joint: string;
  region: string;
  importance_pct: number;
}

export interface InsightsResponse {
  dataset: {
    records: number;
    raw_columns: number;
    model_features: number;
    joints_count: number;
    gesture_labels: number[];
    sensor: string;
  };
  metrics: {
    accuracy: number;
    precision: number;
    recall: number;
    f1_score: number;
  };
  model_details: {
    algorithm: string;
    model_version: string;
    n_estimators: number;
    max_depth: number;
    learning_rate: number;
    objective: string;
    trees_loaded: number;
  };
  top_features: FeatureMeta[];
  region_breakdown: { region: string; importance_pct: number }[];
  joints: JointImportance[];
}
