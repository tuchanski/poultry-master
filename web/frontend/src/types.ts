export interface Summary {
  frames_processed: number;
  raw_detections_total: number;
  detections_after_roi_total: number;
  tracks_created: number;
  tracks_with_candidate_events: number;
  candidate_events: number;
  tracks_lost: number;
  warning: string;
  frames_with_suppressed_alerts?: number;
}
export interface User {
  id: string;
  name: string;
  email: string;
}
export interface Analysis {
  id: string;
  name: string;
  createdAt: string;
  capturedAt: string;
  capturedUntil: string;
  frames: number;
  summary: Summary;
  source: string;
  pending: number;
  roi: number[] | null;
  stationaryMinutes: number;
  kind: "real";
  thumbnail: string;
}
export interface Frame {
  excludedDetections?: number;
  flockContext?: FlockContext | null;
  resting?: number;
  alertsSuppressed?: boolean;
  index: number;
  timestamp: string;
  filename: string;
  detections: number;
  rawDetections: number;
  candidates: number;
  tracking: number;
  imageUrl: string;
  annotatedUrl: string;
}
export interface Detail {
  exclusions?: ExclusionProfile | null;
  id: string;
  name: string;
  createdAt: string;
  kind: "real";
  summary: Summary;
  dimensions: { width: number; height: number };
  roi: number[] | null;
  parameters: {
    stationary_minutes: number;
    nominal_interval_seconds: number;
    [key: string]: number;
  };
  detector: { confidence: number; device: string; detector_imgsz: number };
  averageConfidence: number | null;
  frames: Frame[];
  originalsAvailable: boolean;
  processingSeconds: number;
  tracks: {
    track_id: number;
    candidate_events: string[];
    max_stationary_seconds: number;
  }[];
}
export interface Detection {
  trackId: number;
  box: number[];
  confidence: number;
  state: string;
  stationarySeconds: number;
  normalizedMotion: number | null;
}
export interface FrameData {
  index: number;
  timestamp: string;
  detections: Detection[];
  originalAvailable: boolean;
}
export interface Occurrence {
  reviewContext?: ReviewContext | null;
  id: string;
  analysis_id: string;
  analysis_name: string;
  track_id: number;
  timestamp: string;
  frame_index: number;
  status: "pending" | "confirmed" | "false_positive";
  note: string;
  updated_at: string | null;
  cropUrl: string;
  imageUrl: string;
  detection_confidence: number | null;
  stationary_seconds: number | null;
}
export interface Dataset {
  id: string;
  name: string;
  count: number;
  thumbnail: string;
}
export interface AnalysisDefaults {
  flockProfile: FlockProfile;
  captureIntervalSeconds: number;
  stationaryMinutes: number;
}
export interface Job {
  id: string;
  name: string;
  status: "running" | "completed" | "failed" | "cancelled";
  stage: string;
  processed: number;
  total: number;
  created_at: string;
  completed_at: string | null;
  analysis_id: string | null;
  error: string | null;
}
export interface Settings {
  flockProfile: FlockProfile;
  restSchedule: RestSchedule;
  datasetRoot: string;
  database: string;
  python: string;
  pythonAvailable: boolean;
  detectorAvailable: boolean;
  device: string;
  inference: { detector: string; detector_imgsz: number; confidence: number };
}
export interface RestSchedule {
  enabled: boolean;
  timezone: string;
  periods: { start: string; end: string }[];
}
export interface ExclusionProfile {
  source: string;
  width: number;
  height: number;
  enabled: boolean;
  areas: [number, number, number, number][];
}
export type Page =
  | "overview"
  | "new"
  | "viewer"
  | "history"
  | "occurrences"
  | "reports"
  | "about"
  | "settings";

export interface FlockProfile {
  enabled: boolean;
  name: string;
  startDate: string | null;
  plannedEndDate: string | null;
  contextualReview: boolean;
}
export interface FlockContext {
  start_date?: string;
  planned_end_date?: string;
  name: string;
  age_days: number;
  capture_date: string;
  cycle_status: "before_start" | "in_cycle" | "after_planned_end";
  age_band: "before_start" | "under_25_days" | "from_25_days";
  planned_cycle_days: number;
}
export interface ReviewContext {
  priority: "priority" | "standard" | "context";
  reason: string;
  evidence_timestamp: string;
  frame_index: number;
  flock_age_days: number | null;
  flock_name: string | null;
  group_activity: string;
  measured_peers: number;
  active_peer_fraction: number | null;
  experimental: boolean;
}
