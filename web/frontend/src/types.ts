export interface Summary {
  frames_processed: number;
  raw_detections_total: number;
  detections_after_roi_total: number;
  tracks_created: number;
  tracks_with_candidate_events: number;
  candidate_events: number;
  tracks_lost: number;
  warning: string;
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
  datasetRoot: string;
  database: string;
  python: string;
  pythonAvailable: boolean;
  detectorAvailable: boolean;
  device: string;
  inference: { detector: string; detector_imgsz: number; confidence: number };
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
