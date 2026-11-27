import { readFileSync, existsSync, realpathSync } from "node:fs";
import path from "node:path";
import { parse } from "csv-parse/sync";
import {
  DATA,
  ROOT,
  datasetRoot,
  getReport,
  type AnalysisRow,
  type Report,
} from "./store.js";

export interface Detection {
  trackId: number;
  box: number[];
  confidence: number;
  state: string;
  stationarySeconds: number;
  normalizedMotion: number | null;
}
export interface ParsedAnalysis {
  report: Report;
  detections: Map<string, Detection[]>;
  confidence: number | null;
}
const cache = new Map<string, ParsedAnalysis>();
export function forgetAnalysis(id: string) {
  cache.delete(id);
}

export function loadAnalysis(row: AnalysisRow): ParsedAnalysis {
  const hit = cache.get(row.id);
  if (hit) {
    cache.delete(row.id);
    cache.set(row.id, hit);
    return hit;
  }
  const report = getReport(row);
  const detections = new Map<string, Detection[]>();
  const csvPath = path.join(path.dirname(row.report_path), "tracks.csv");
  let sum = 0,
    count = 0;
  if (existsSync(csvPath)) {
    const records = parse(readFileSync(csvPath), {
      columns: true,
      skip_empty_lines: true,
      bom: true,
    }) as Record<string, string>[];
    for (const record of records) {
      const detection: Detection = {
        trackId: Number(record.track_id),
        box: ["x1", "y1", "x2", "y2"].map((k) => Number(record[k])),
        confidence: Number(record.detection_confidence),
        state: record.state,
        stationarySeconds: Number(record.stationary_seconds),
        normalizedMotion:
          record.normalized_motion === ""
            ? null
            : Number(record.normalized_motion),
      };
      const key = record.timestamp;
      const list = detections.get(key) || [];
      list.push(detection);
      detections.set(key, list);
      sum += detection.confidence;
      count++;
    }
  }
  const result = { report, detections, confidence: count ? sum / count : null };
  cache.set(row.id, result);
  while (cache.size > 2) cache.delete(cache.keys().next().value!);
  return result;
}
function inside(file: string, base: string) {
  const canonicalFile = existsSync(file)
    ? realpathSync(file)
    : path.resolve(file);
  const canonicalBase = existsSync(base)
    ? realpathSync(base)
    : path.resolve(base);
  const relative = path.relative(canonicalBase, canonicalFile);
  return (
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}
export function resolveOriginal(recordedPath: string): string | null {
  const root = datasetRoot();
  const name = path.basename(recordedPath);
  const group = path.basename(path.dirname(recordedPath));
  const candidates = [path.join(root, group, name), path.join(root, name)];
  if (
    [
      root,
      path.join(DATA, "uploads"),
      path.join(ROOT, "data"),
      path.join(ROOT, "fotos"),
    ].some((base) => inside(recordedPath, base))
  ) {
    candidates.unshift(recordedPath);
  }
  return candidates.find((p) => existsSync(p)) || null;
}
export function frameImage(
  row: AnalysisRow,
  index: number,
  annotated = false,
): string | null {
  const frame = loadAnalysis(row).report.frames[index];
  if (!frame) return null;
  if (!annotated) return resolveOriginal(frame.path);
  const base = path.dirname(row.report_path);
  const file = path.resolve(base, frame.annotated_image);
  return inside(file, base) && existsSync(file) ? file : null;
}
export function detail(row: AnalysisRow) {
  const { report, detections, confidence } = loadAnalysis(row);
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    kind: "real",
    summary: report.summary,
    dimensions: report.image_dimensions,
    roi: report.region_of_interest,
    exclusions: report.detection_exclusions || null,
    alertPolicy: report.alert_policy || null,
    parameters: report.sequence_parameters,
    detector: report.detector_parameters,
    model: report.model,
    averageConfidence: confidence,
    processingSeconds: report.processing_seconds,
    frames: report.frames.map((frame, index) => {
      const birds = detections.get(frame.timestamp) || [];
      const candidates = birds.filter(
        (d) => d.state === "stationary_candidate",
      ).length;
      const resting = birds.filter((d) => d.state === "resting").length;
      return {
        index,
        timestamp: frame.timestamp,
        filename: path.basename(frame.path),
        detections: frame.detection_count,
        rawDetections: frame.raw_detection_count,
        excludedDetections: frame.excluded_detection_count || 0,
        candidates,
        resting,
        alertsSuppressed: frame.alerts_suppressed || false,
        flockContext: frame.flock_context || null,
        tracking: birds.length - candidates - resting,
        imageUrl: `/api/analyses/${row.id}/frames/${index}/image`,
        annotatedUrl: `/api/analyses/${row.id}/frames/${index}/image?annotated=1`,
      };
    }),
    tracks: report.tracks.filter((t) => t.candidate_events.length),
    originalsAvailable: !!resolveOriginal(report.frames[0].path),
    classifications: {
      healthy: null,
      sick: null,
      dead: null,
      reason:
        "O pipeline sequencial detecta aves e imobilidade aparente. Não executa classificação de saúde.",
    },
  };
}
