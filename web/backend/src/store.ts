import { DatabaseSync } from "node:sqlite";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";
import { createHash } from "node:crypto";
import { ensureRecoveryTable } from "./recovery.js";

export const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
const dataDirectory = path.resolve(
  process.env.POULTRY_WEB_DATA || path.join(ROOT, "web/.local"),
);
mkdirSync(dataDirectory, { recursive: true });
export const DATA = realpathSync(dataDirectory);
export const db = new DatabaseSync(path.join(DATA, "poultry.sqlite"));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS analyses (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, report_path TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL, data TEXT NOT NULL, deleted_at TEXT
  );
  CREATE TABLE IF NOT EXISTS occurrences (
    id TEXT PRIMARY KEY, analysis_id TEXT NOT NULL REFERENCES analyses(id),
    track_id INTEGER NOT NULL, timestamp TEXT NOT NULL, frame_index INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','confirmed','false_positive')),
    note TEXT NOT NULL DEFAULT '', updated_at TEXT, detection_confidence REAL, stationary_seconds REAL, review_context TEXT
  );
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL, created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS login_attempts (
    key TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS jobs (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, status TEXT NOT NULL,
    stage TEXT NOT NULL, processed INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL, completed_at TEXT, analysis_id TEXT, error TEXT
  );
`);
ensureRecoveryTable(db);
if (
  !(db.prepare("PRAGMA table_info(analyses)").all() as { name: string }[]).some(
    (column) => column.name === "deleted_at",
  )
)
  db.exec("ALTER TABLE analyses ADD COLUMN deleted_at TEXT");
const occurrenceColumns = new Set(
  (
    db.prepare("PRAGMA table_info(occurrences)").all() as { name: string }[]
  ).map((column) => column.name),
);
for (const name of ["detection_confidence", "stationary_seconds"]) {
  if (!occurrenceColumns.has(name))
    db.exec(`ALTER TABLE occurrences ADD COLUMN ${name} REAL`);
}
if (!occurrenceColumns.has("review_context"))
  db.exec("ALTER TABLE occurrences ADD COLUMN review_context TEXT");
db.prepare(
  "UPDATE jobs SET status='failed', stage='failed', error='O servidor foi reiniciado durante o processamento. Inicie uma nova análise.' WHERE status='running'",
).run();

export interface Frame {
  excluded_detection_count?: number;
  flock_context?: Record<string, unknown> | null;
  alerts_suppressed?: boolean;
  path: string;
  timestamp: string;
  detection_count: number;
  raw_detection_count: number;
  annotated_image: string;
  sha256: string;
}
export interface Track {
  candidate_contexts?: Record<string, unknown>[];
  track_id: number;
  first_seen: string;
  last_seen: string;
  final_state: string;
  observations: number;
  candidate_events: string[];
  max_stationary_seconds: number;
}
export interface Report {
  detection_exclusions?: import("./exclusions.js").ExclusionProfile | null;
  alert_policy?: {
    rest_schedule: unknown;
    flock_profile?: unknown;
    flock_rules?: unknown;
    timezone?: string;
  };
  schema_version: number;
  analysis_id: string;
  created_at: string;
  sequence_input: { path: string; type: string };
  frames: Frame[];
  tracks: Track[];
  image_dimensions: { width: number; height: number };
  region_of_interest: number[] | null;
  sequence_parameters: {
    stationary_minutes: number;
    nominal_interval_seconds: number;
    [key: string]: number;
  };
  detector_parameters: {
    confidence: number;
    device: string;
    detector_imgsz: number;
    [key: string]: unknown;
  };
  summary: {
    frames_processed: number;
    raw_detections_total: number;
    detections_after_roi_total: number;
    tracks_created: number;
    tracks_with_candidate_events: number;
    candidate_events: number;
    tracks_lost: number;
    warning: string;
  };
  model: unknown;
  processing_seconds: number;
}
export type AnalysisRow = {
  id: string;
  name: string;
  report_path: string;
  created_at: string;
  data: string;
};
export type OccurrenceRow = {
  review_context: string | null;
  id: string;
  analysis_id: string;
  track_id: number;
  timestamp: string;
  frame_index: number;
  status: string;
  note: string;
  updated_at: string | null;
  detection_confidence: number | null;
  stationary_seconds: number | null;
};

export function getSetting(key: string, fallback: string): string {
  return (
    (
      db.prepare("SELECT value FROM settings WHERE key=?").get(key) as
        { value: string } | undefined
    )?.value ?? fallback
  );
}
export function setSetting(key: string, value: string) {
  db.prepare(
    "INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
  ).run(key, value);
}
export function datasetRoot() {
  return getSetting(
    "datasetRoot",
    process.env.POULTRY_DATASET_ROOT ||
      path.join(os.homedir(), "Documents/granja"),
  );
}
export function getAnalysis(id: string): AnalysisRow | undefined {
  return db
    .prepare("SELECT * FROM analyses WHERE id=? AND deleted_at IS NULL")
    .get(id) as AnalysisRow | undefined;
}
export function getReport(row: AnalysisRow): Report {
  return JSON.parse(readFileSync(row.report_path, "utf8"));
}
export function listAnalyses() {
  return (
    db
      .prepare(
        "SELECT * FROM analyses WHERE deleted_at IS NULL ORDER BY created_at DESC",
      )
      .all() as AnalysisRow[]
  ).map((row) => ({
    ...JSON.parse(row.data),
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    pending: (
      db
        .prepare(
          "SELECT count(*) AS count FROM occurrences WHERE analysis_id=? AND status='pending'",
        )
        .get(row.id) as { count: number }
    ).count,
  }));
}
export function deleteAnalyses(ids: string[]) {
  const unique = [...new Set(ids)];
  const placeholders = unique.map(() => "?").join(",");
  db.exec("BEGIN IMMEDIATE");
  try {
    const rows = db
      .prepare(
        `SELECT id FROM analyses WHERE id IN (${placeholders}) AND deleted_at IS NULL`,
      )
      .all(...unique);
    if (rows.length !== unique.length)
      throw Object.assign(
        new Error(
          "Uma das análises não foi encontrada. Atualize o histórico e tente novamente.",
        ),
        { status: 404 },
      );
    db.prepare(
      `UPDATE analyses SET deleted_at=? WHERE id IN (${placeholders})`,
    ).run(new Date().toISOString(), ...unique);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return unique.length;
}
export function importReport(
  reportPath: string,
  customName?: string,
): string | null {
  const report: Report = JSON.parse(readFileSync(reportPath, "utf8"));
  if (
    report.schema_version !== 1 ||
    !report.analysis_id ||
    !report.frames?.length ||
    !report.tracks ||
    !report.summary
  ) {
    throw new Error("Relatório sequencial incompatível.");
  }
  const row = db
    .prepare("SELECT deleted_at FROM analyses WHERE id=?")
    .get(report.analysis_id) as { deleted_at: string | null } | undefined;
  if (row) return row.deleted_at ? null : report.analysis_id;
  const name = customName || path.basename(path.dirname(reportPath));
  const data = {
    frames: report.frames.length,
    summary: report.summary,
    capturedAt: report.frames[0].timestamp,
    capturedUntil: report.frames.at(-1)!.timestamp,
    roi: report.region_of_interest,
    stationaryMinutes: report.sequence_parameters.stationary_minutes,
    source: path.basename(report.sequence_input.path),
    processingSeconds: report.processing_seconds,
    kind: "real",
    thumbnail: `/api/analyses/${report.analysis_id}/frames/0/image`,
  };
  db.exec("BEGIN");
  try {
    db.prepare(
      "INSERT INTO analyses(id,name,report_path,created_at,data) VALUES(?,?,?,?,?)",
    ).run(
      report.analysis_id,
      name,
      reportPath,
      report.created_at,
      JSON.stringify(data),
    );
    for (const track of report.tracks) {
      track.candidate_events.forEach((timestamp, n) => {
        const id = createHash("sha256")
          .update(`${report.analysis_id}:${track.track_id}:${n}`)
          .digest("hex")
          .slice(0, 24);
        const index = report.frames.findIndex((f) => f.timestamp === timestamp);
        if (index >= 0)
          db.prepare(
            "INSERT OR IGNORE INTO occurrences(id,analysis_id,track_id,timestamp,frame_index,review_context) VALUES(?,?,?,?,?,?)",
          ).run(
            id,
            report.analysis_id,
            track.track_id,
            timestamp,
            index,
            track.candidate_contexts?.[n]
              ? JSON.stringify(track.candidate_contexts[n])
              : null,
          );
      });
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  return report.analysis_id;
}
export function syncOutputs() {
  const outputs = process.env.POULTRY_OUTPUTS || path.join(ROOT, "outputs");
  if (!existsSync(outputs)) return { imported: 0, errors: [] as string[] };
  let imported = 0;
  const errors: string[] = [];
  const known = new Set(
    (
      db.prepare("SELECT report_path FROM analyses").all() as {
        report_path: string;
      }[]
    ).map((x) => x.report_path),
  );
  for (const dir of readdirSync(outputs, { withFileTypes: true })) {
    if (!dir.isDirectory() || dir.name.startsWith(".")) continue;
    const file = path.join(outputs, dir.name, "report.json");
    if (!existsSync(file) || known.has(file)) continue;
    try {
      if (importReport(file)) imported++;
    } catch (e) {
      errors.push(`${dir.name}: ${(e as Error).message}`);
    }
  }
  return { imported, errors };
}
