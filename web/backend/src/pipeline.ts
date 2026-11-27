import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ROOT, DATA, db, importReport } from "./store.js";
import { getRestSchedule } from "./alerting.js";
import { getFlockProfile } from "./flock.js";
import { getExclusionProfiles } from "./exclusions.js";

export const parameters = z.object({
  name: z.string().trim().min(1).max(100).default("Nova sequência"),
  captureIntervalSeconds: z.coerce.number().min(1).max(3600).optional(),
  stationaryMinutes: z.never().optional(),
  roiTop: z.never().optional(),
  confidence: z.never().optional(),
  intervalSeconds: z.never().optional(),
  startTimestamp: z.string().optional(),
});
export type Parameters = z.infer<typeof parameters>;
export const python =
  process.env.POULTRY_PYTHON ||
  path.join(
    ROOT,
    process.platform === "win32"
      ? ".venv/Scripts/python.exe"
      : ".venv/bin/python",
  );
const bridge = path.join(ROOT, "web/backend/python/bridge.py");
let running: { id: string; child: ChildProcess } | null = null;

function pythonJson<T>(command: string, input: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    const child = spawn(python, [bridge, command], {
      cwd: ROOT,
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "",
      stderr = "";
    child.stdin!.end(JSON.stringify(input));
    child.stdout!.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr!.on("data", (chunk) => {
      stderr = (stderr + chunk).slice(-4000);
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(
        new Error("O sistema de análise demorou a responder. Tente novamente."),
      );
    }, 120_000);
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(new Error(`Python indisponível: ${e.message}`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0)
        return reject(
          new Error(stderr || "Não foi possível preparar a análise."),
        );
      try {
        resolve(JSON.parse(stdout));
      } catch {
        reject(
          new Error("Não foi possível ler a resposta do sistema de análise."),
        );
      }
    });
  });
}
export function validateImages(files: string[]) {
  return pythonJson<{ width: number; height: number }[]>("validate", files);
}
export function pipelineDefaults() {
  return pythonJson<{
    stationary_minutes: number;
    nominal_interval_seconds: number;
  }>("defaults", null);
}
export function isBusy() {
  return running !== null;
}
export function createJob(
  input: { directory?: string; manifest?: string; total: number },
  config: Parameters,
) {
  if (running)
    throw new Error(
      "Já existe uma análise em processamento. Aguarde ou cancele a execução atual.",
    );
  if (!existsSync(python))
    throw new Error(
      "Python do projeto não encontrado. Configure POULTRY_PYTHON ou instale o ambiente .venv.",
    );
  const id = randomUUID();
  const output = path.join(ROOT, "outputs", `web-${id}`);
  mkdirSync(path.join(DATA, "jobs"), { recursive: true });
  const jobConfig = path.join(DATA, "jobs", `${id}.json`);
  writeFileSync(
    jobConfig,
    JSON.stringify({
      ...config,
      ...input,
      output,
      restSchedule: getRestSchedule(),
      flockProfile: getFlockProfile(),
      detectionExclusions: getExclusionProfiles(),
    }),
  );
  db.prepare(
    "INSERT INTO jobs(id,name,status,stage,total,created_at) VALUES(?,?,'running','validating',?,?)",
  ).run(id, config.name, input.total, new Date().toISOString());
  const child = spawn(python, ["-u", bridge, "run", jobConfig], {
    cwd: ROOT,
    env: {
      ...process.env,
      PYTHONUNBUFFERED: "1",
      MPLCONFIGDIR: path.join(DATA, "matplotlib"),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  running = { id, child };
  let pending = "",
    stderr = "";
  child.stdout!.on("data", (chunk) => {
    pending += chunk.toString();
    const lines = pending.split("\n");
    pending = lines.pop() || "";
    for (const line of lines)
      if (line.startsWith("PM_PROGRESS ")) {
        try {
          const value = JSON.parse(line.slice(12));
          db.prepare(
            "UPDATE jobs SET stage=?,processed=?,total=? WHERE id=? AND status='running'",
          ).run(
            value.stage,
            value.processed || 0,
            value.total || input.total,
            id,
          );
        } catch {
          /* Non-protocol model output is not a progress update. */
        }
      }
  });
  child.stderr!.on("data", (chunk) => {
    stderr = (stderr + chunk.toString()).slice(-6000);
  });
  child.on("error", (error) =>
    finish("failed", `Não foi possível iniciar o Python: ${error.message}`),
  );
  child.on("close", (code) => {
    const state = db.prepare("SELECT status FROM jobs WHERE id=?").get(id) as {
      status: string;
    };
    if (state.status !== "running") {
      if (running?.id === id) running = null;
      return;
    }
    if (code !== 0)
      return finish(
        "failed",
        stderr.trim() || `O pipeline foi encerrado (código ${code}).`,
      );
    try {
      const analysisId = importReport(
        path.join(output, "report.json"),
        config.name,
      );
      if (!analysisId)
        throw new Error("O resultado desta análise foi excluído da web.");
      db.prepare(
        "UPDATE jobs SET status='completed',stage='completed',analysis_id=?,completed_at=? WHERE id=?",
      ).run(analysisId, new Date().toISOString(), id);
      if (running?.id === id) running = null;
    } catch (e) {
      finish("failed", (e as Error).message);
    }
  });
  function finish(status: string, error: string) {
    db.prepare(
      "UPDATE jobs SET status=?,stage=?,error=?,completed_at=? WHERE id=? AND status='running'",
    ).run(status, status, error, new Date().toISOString(), id);
    if (running?.id === id) running = null;
  }
  return id;
}
export function cancelJob(id: string) {
  if (running?.id !== id) return false;
  const child = running.child;
  db.prepare(
    "UPDATE jobs SET status='cancelled',stage='cancelled',completed_at=? WHERE id=?",
  ).run(new Date().toISOString(), id);
  child.kill("SIGTERM");
  const timer = setTimeout(() => {
    if (child.exitCode === null) child.kill("SIGKILL");
  }, 5000);
  timer.unref();
  // Retain the lock until the Python process actually exits.
  return true;
}
export function pipelineInfo() {
  const config = JSON.parse(
    readFileSync(path.join(ROOT, "config.json"), "utf8"),
  );
  return {
    python,
    pythonAvailable: existsSync(python),
    detectorAvailable: existsSync(
      path.resolve(ROOT, config.inference.detector),
    ),
    device: config.inference.device,
    inference: config.inference,
  };
}
