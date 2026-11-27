import express, {
  type Request,
  type Response,
  type NextFunction,
} from "express";
import multer from "multer";
import sharp from "sharp";
import path from "node:path";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  ROOT,
  DATA,
  db,
  datasetRoot,
  getAnalysis,
  listAnalyses,
  setSetting,
  syncOutputs,
  deleteAnalyses,
  type AnalysisRow,
  type OccurrenceRow,
} from "./store.js";
import { loadAnalysis, detail, frameImage, forgetAnalysis } from "./results.js";
import { registerAuth, requireUser } from "./auth.js";
import { getRestSchedule, restScheduleSchema } from "./alerting.js";
import { getFlockProfile, flockProfileSchema } from "./flock.js";
import { getExclusionProfiles, exclusionAreasSchema } from "./exclusions.js";
import {
  parameters,
  validateImages,
  createJob,
  cancelJob,
  isBusy,
  pipelineInfo,
  pipelineDefaults,
} from "./pipeline.js";

const app = express();
const port = Number(process.env.PORT || 3001);
const capturePattern = /^screenshot_(\d{13})_\d+\.(png|jpe?g)$/i;

app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  const host = (req.hostname || "").toLowerCase();
  if (!["127.0.0.1", "localhost", "[::1]", "::1"].includes(host))
    return res
      .status(403)
      .json({ error: "Acesso permitido somente pelo endereço local." });
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && req.headers.origin) {
    try {
      const origin = new URL(req.headers.origin);
      if (
        !["127.0.0.1", "localhost"].includes(origin.hostname) ||
        ![String(port), "5173", "4173"].includes(origin.port)
      )
        throw new Error();
    } catch {
      return res.status(403).json({ error: "Origem não autorizada." });
    }
  }
  next();
});
app.use(express.json({ limit: "100kb" }));
app.use("/api", (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
app.get("/api/health", (_req, res) => res.json({ status: "ok", mode: "real" }));
registerAuth(app);
app.use("/api", requireUser);
app.get("/api/analysis-defaults", async (_req, res) => {
  const defaults = await pipelineDefaults();
  res.json({
    captureIntervalSeconds: defaults.nominal_interval_seconds,
    stationaryMinutes: defaults.stationary_minutes,
    flockProfile: getFlockProfile(),
  });
});

function analysis(req: Request): AnalysisRow {
  const row = getAnalysis(String(req.params.id));
  if (!row)
    throw Object.assign(new Error("Análise não encontrada."), { status: 404 });
  return row;
}
function frameIndex(req: Request, row: AnalysisRow) {
  const index = Number(req.params.index);
  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= loadAnalysis(row).report.frames.length
  ) {
    throw Object.assign(new Error("Imagem não encontrada."), { status: 404 });
  }
  return index;
}
function datasets() {
  const root = datasetRoot();
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith("."))
    .flatMap((d) => {
      const files = readdirSync(path.join(root, d.name))
        .filter((f) => capturePattern.test(f))
        .sort();
      return files.length
        ? [
            {
              id: d.name,
              name: d.name,
              count: files.length,
              thumbnail: `/api/datasets/${encodeURIComponent(d.name)}/thumbnail`,
            },
          ]
        : [];
    })
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { numeric: true }));
}
function datasetDirectory(id: string) {
  if (!datasets().some((d) => d.id === id))
    throw Object.assign(
      new Error("Sequência não encontrada na pasta configurada."),
      { status: 404 },
    );
  return path.join(datasetRoot(), id);
}
function occurrences(id?: string) {
  const rows = (
    id
      ? db
          .prepare(
            "SELECT o.*,a.name AS analysis_name FROM occurrences o JOIN analyses a ON a.id=o.analysis_id WHERE analysis_id=? AND a.deleted_at IS NULL ORDER BY timestamp DESC",
          )
          .all(id)
      : db
          .prepare(
            "SELECT o.*,a.name AS analysis_name FROM occurrences o JOIN analyses a ON a.id=o.analysis_id WHERE a.deleted_at IS NULL ORDER BY timestamp DESC",
          )
          .all()
  ) as (OccurrenceRow & { analysis_name: string })[];
  const missingByAnalysis = new Map<string, typeof rows>();
  for (const row of rows)
    if (row.detection_confidence === null) {
      const list = missingByAnalysis.get(row.analysis_id) || [];
      list.push(row);
      missingByAnalysis.set(row.analysis_id, list);
    }
  for (const [analysisId, missing] of missingByAnalysis) {
    const source = getAnalysis(analysisId);
    if (!source) continue;
    const parsed = loadAnalysis(source);
    db.exec("BEGIN");
    try {
      for (const row of missing) {
        const observation = parsed.detections
          .get(row.timestamp)
          ?.find((d) => d.trackId === row.track_id);
        if (!observation) continue;
        row.detection_confidence = observation.confidence;
        row.stationary_seconds = observation.stationarySeconds;
        db.prepare(
          "UPDATE occurrences SET detection_confidence=?,stationary_seconds=? WHERE id=?",
        ).run(row.detection_confidence, row.stationary_seconds, row.id);
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  return rows.map((row) => ({
    ...row,
    reviewContext: row.review_context ? JSON.parse(row.review_context) : null,
    cropUrl: `/api/analyses/${row.analysis_id}/frames/${row.frame_index}/crop/${row.track_id}`,
    imageUrl: `/api/analyses/${row.analysis_id}/frames/${row.frame_index}/image`,
  }));
}
function csvCell(value: unknown) {
  let text = value == null ? "" : String(value);
  if (/^[=+@\-\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

app.get("/api/analyses", (_req, res) => res.json(listAnalyses()));
app.post("/api/analyses/sync", (_req, res) => res.json(syncOutputs()));
app.delete("/api/analyses/:id", (req, res) => {
  const id = String(req.params.id);
  const deleted = deleteAnalyses([id]);
  forgetAnalysis(id);
  res.json({ deleted });
});
app.post("/api/analyses/delete", (req, res) => {
  const { ids } = z
    .object({ ids: z.array(z.string().min(1).max(200)).min(1).max(1000) })
    .strict()
    .parse(req.body);
  const deleted = deleteAnalyses(ids);
  ids.forEach(forgetAnalysis);
  res.json({ deleted });
});
app.get("/api/analyses/:id", (req, res) => res.json(detail(analysis(req))));
app.get("/api/analyses/:id/frames/:index", (req, res) => {
  const row = analysis(req),
    index = frameIndex(req, row);
  const parsed = loadAnalysis(row),
    frame = parsed.report.frames[index];
  res.json({
    index,
    timestamp: frame.timestamp,
    detections: parsed.detections.get(frame.timestamp) || [],
    originalAvailable: !!frameImage(row, index),
  });
});
app.get("/api/analyses/:id/frames/:index/image", async (req, res) => {
  const row = analysis(req),
    index = frameIndex(req, row);
  const file = frameImage(row, index, req.query.annotated === "1");
  if (!file)
    return res.status(404).json({
      error: "Imagem ausente. Confira a pasta das capturas em Configurações.",
    });
  if (req.query.thumbnail === "1") {
    const data = await sharp(file)
      .rotate()
      .resize(480, 300, { fit: "cover" })
      .jpeg({ quality: 75 })
      .toBuffer();
    return res.type("jpg").send(data);
  }
  res.sendFile(file);
});
app.get("/api/analyses/:id/frames/:index/crop/:trackId", async (req, res) => {
  const row = analysis(req),
    index = frameIndex(req, row),
    parsed = loadAnalysis(row);
  const detection = (
    parsed.detections.get(parsed.report.frames[index].timestamp) || []
  ).find((d) => d.trackId === Number(req.params.trackId));
  const file = frameImage(row, index);
  if (!file || !detection)
    return res
      .status(404)
      .json({ error: "Recorte indisponível para esta observação." });
  const { width, height } = parsed.report.image_dimensions;
  const [x1, y1, x2, y2] = detection.box;
  const left = Math.max(0, Math.floor(x1) - 12),
    top = Math.max(0, Math.floor(y1) - 12);
  const crop = {
    left,
    top,
    width: Math.min(width - left, Math.ceil(x2) - left + 12),
    height: Math.min(height - top, Math.ceil(y2) - top + 12),
  };
  const buffer = await sharp(file)
    .rotate()
    .extract(crop)
    .resize(480, 360, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 90 })
    .toBuffer();
  res.type("jpg").send(buffer);
});
app.get("/api/occurrences", (req, res) =>
  res.json(
    occurrences(
      typeof req.query.analysis === "string" ? req.query.analysis : undefined,
    ),
  ),
);
app.patch("/api/occurrences/:id", (req, res) => {
  const value = z
    .object({
      status: z.enum(["pending", "confirmed", "false_positive"]),
      note: z.string().trim().max(2000).default(""),
    })
    .parse(req.body);
  const result = db
    .prepare(
      "UPDATE occurrences SET status=?,note=?,updated_at=? WHERE id=? AND analysis_id IN (SELECT id FROM analyses WHERE deleted_at IS NULL)",
    )
    .run(
      value.status,
      value.note,
      new Date().toISOString(),
      String(req.params.id),
    );
  if (!result.changes)
    return res.status(404).json({ error: "Ocorrência não encontrada." });
  res.json({ ok: true });
});
app.get("/api/datasets", (_req, res) => res.json(datasets()));
app.get("/api/datasets/:id/thumbnail", async (req, res) => {
  const directory = datasetDirectory(String(req.params.id));
  const first = readdirSync(directory)
    .filter((f) => capturePattern.test(f))
    .sort()[0];
  const buffer = await sharp(path.join(directory, first))
    .rotate()
    .resize(480, 300, { fit: "cover" })
    .jpeg({ quality: 75 })
    .toBuffer();
  res.type("jpg").send(buffer);
});
app.get("/api/settings", (_req, res) =>
  res.json({
    datasetRoot: datasetRoot(),
    database: path.join(DATA, "poultry.sqlite"),
    restSchedule: getRestSchedule(),
    flockProfile: getFlockProfile(),
    ...pipelineInfo(),
  }),
);
function exclusionCamera(req: Request) {
  const row = analysis(req);
  const report = loadAnalysis(row).report;
  if (report.sequence_input.type !== "images_dir")
    throw Object.assign(
      new Error(
        "Use uma análise de uma pasta de capturas para configurar esta câmera.",
      ),
      { status: 400 },
    );
  const original = frameImage(row, 0);
  return {
    source: original
      ? path.dirname(original)
      : path.resolve(report.sequence_input.path),
    ...report.image_dimensions,
  };
}
app.get("/api/analyses/:id/exclusions", (req, res) => {
  const camera = exclusionCamera(req);
  const profile = getExclusionProfiles().find(
    (p) => path.resolve(p.source) === camera.source,
  );
  res.json({
    ...camera,
    enabled: profile?.enabled || false,
    areas: profile?.areas || [],
    dimensionsMatch:
      !profile ||
      (profile.width === camera.width && profile.height === camera.height),
  });
});
app.put("/api/analyses/:id/exclusions", (req, res) => {
  if (isBusy())
    return res
      .status(409)
      .json({ error: "Aguarde a análise terminar antes de alterar as áreas." });
  const camera = exclusionCamera(req);
  const value = exclusionAreasSchema.parse(req.body);
  const profiles = getExclusionProfiles().filter(
    (p) => path.resolve(p.source) !== camera.source,
  );
  if (profiles.length >= 100)
    return res.status(400).json({ error: "Limite de 100 câmeras atingido." });
  const profile = { ...camera, ...value };
  setSetting("detectionExclusions", JSON.stringify([...profiles, profile]));
  res.json({ ...profile, dimensionsMatch: true });
});
app.put("/api/settings", (req, res) => {
  if (isBusy())
    return res.status(409).json({
      error: "Aguarde a análise terminar antes de alterar as configurações.",
    });
  const value = z
    .object({
      datasetRoot: z.string().trim().min(1).max(2000).optional(),
      restSchedule: restScheduleSchema.optional(),
      flockProfile: flockProfileSchema.optional(),
    })
    .refine(
      (value) =>
        value.datasetRoot !== undefined ||
        value.restSchedule !== undefined ||
        value.flockProfile !== undefined,
      "Informe uma configuração para salvar.",
    )
    .parse(req.body);
  const directory =
    value.datasetRoot === undefined
      ? undefined
      : path.resolve(value.datasetRoot);
  if (
    directory !== undefined &&
    (!existsSync(directory) || !statSync(directory).isDirectory())
  )
    return res
      .status(400)
      .json({ error: "A pasta informada não existe neste computador." });
  if (directory !== undefined) setSetting("datasetRoot", directory);
  if (value.restSchedule !== undefined)
    setSetting("restSchedule", JSON.stringify(value.restSchedule));
  if (value.flockProfile !== undefined)
    setSetting("flockProfile", JSON.stringify(value.flockProfile));
  res.json({
    ok: true,
    datasetRoot: datasetRoot(),
    restSchedule: getRestSchedule(),
    flockProfile: getFlockProfile(),
  });
});
app.get("/api/jobs", (_req, res) =>
  res.json(
    db
      .prepare(
        "SELECT * FROM jobs WHERE analysis_id IS NULL OR analysis_id IN (SELECT id FROM analyses WHERE deleted_at IS NULL) ORDER BY created_at DESC LIMIT 30",
      )
      .all(),
  ),
);
app.post("/api/jobs/dataset", (req, res) => {
  if (isBusy())
    return res
      .status(409)
      .json({ error: "Já existe uma análise em andamento." });
  const config = parameters.parse(req.body);
  const value = z
    .object({ datasetId: z.string().min(1).max(100) })
    .parse(req.body);
  const directory = datasetDirectory(value.datasetId);
  const total = readdirSync(directory).filter((f) =>
    capturePattern.test(f),
  ).length;
  const id = createJob({ directory, total }, config);
  res.status(202).json({ id });
});
app.post("/api/jobs/:id/cancel", (req, res) => {
  if (!cancelJob(String(req.params.id)))
    return res
      .status(409)
      .json({ error: "Esta análise não está em execução." });
  res.json({ ok: true });
});
// A fresh directory and generated filenames keep uploads separate from results and source files.
const uploadImages = multer({
  storage: multer.diskStorage({
    destination: (req, _file, cb) =>
      cb(null, (req as Request & { uploadDir: string }).uploadDir),
    filename: (_req, file, cb) =>
      cb(
        null,
        `${randomUUID()}${path.extname(file.originalname).toLowerCase()}`,
      ),
  }),
  limits: {
    fileSize: 15 * 1024 * 1024,
    files: 600,
    fields: 12,
    fieldSize: 4000,
  },
  fileFilter: (_req, file, cb) => {
    if (
      !/\.(png|jpe?g)$/i.test(file.originalname) ||
      !["image/png", "image/jpeg"].includes(file.mimetype)
    )
      return cb(new Error("Envie somente imagens PNG ou JPEG."));
    cb(null, true);
  },
}).array("images", 600);
app.post(
  "/api/jobs/upload",
  (req, res, next) => {
    if (isBusy())
      return res
        .status(409)
        .json({ error: "Já existe uma análise em andamento." });
    if (Number(req.headers["content-length"] || 0) > 513 * 1024 * 1024)
      return res
        .status(413)
        .json({ error: "O lote excede o limite de 512 MB." });
    const directory = path.join(DATA, "uploads", randomUUID());
    mkdirSync(directory, { recursive: true });
    (req as Request & { uploadDir: string }).uploadDir = directory;
    uploadImages(req, res, (error) => {
      if (error) {
        rmSync(directory, { recursive: true, force: true });
        return next(error);
      }
      next();
    });
  },
  async (req, res, next) => {
    const directory = (req as Request & { uploadDir: string }).uploadDir;
    try {
      const config = parameters.parse(req.body);
      const files = req.files as Express.Multer.File[];
      if (!files || files.length < 2)
        throw new Error(
          "Envie pelo menos duas capturas da mesma câmera para uma análise sequencial.",
        );
      if (files.reduce((sum, f) => sum + f.size, 0) > 512 * 1024 * 1024)
        throw new Error("O lote excede o limite de 512 MB.");
      if (new Set(files.map((f) => f.originalname)).size !== files.length)
        throw new Error("Há nomes de arquivo repetidos no lote.");
      await validateImages(files.map((f) => f.path));
      files.sort((a, b) =>
        a.originalname.localeCompare(b.originalname, "pt-BR", {
          numeric: true,
        }),
      );
      const fromNames = files.every((f) => capturePattern.test(f.originalname));
      const start = config.startTimestamp
        ? new Date(config.startTimestamp).getTime()
        : NaN;
      if (!fromNames && !Number.isFinite(start))
        throw new Error(
          "Informe o horário da primeira captura. Arquivos sem timestamp no nome precisam de um horário inicial e intervalo.",
        );
      const captureInterval = fromNames ? 0 : config.captureIntervalSeconds;
      if (!fromNames && captureInterval === undefined)
        throw new Error(
          "Informe o tempo entre as fotos para registrar os horários corretamente.",
        );
      const rows = files
        .map((file, i) => {
          const ms = fromNames
            ? Number(file.originalname.match(capturePattern)![1])
            : start + i * captureInterval! * 1000;
          return { path: file.path, timestamp: new Date(ms).toISOString() };
        })
        .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
      if (new Set(rows.map((r) => r.timestamp)).size !== rows.length)
        throw new Error("As capturas têm horários repetidos.");
      const manifest = path.join(directory, "sequence.csv");
      writeFileSync(
        manifest,
        "image,timestamp\n" +
          rows
            .map((r) => [r.path, r.timestamp].map(csvCell).join(","))
            .join("\n") +
          "\n",
      );
      const id = createJob({ manifest, total: files.length }, config);
      res.status(202).json({ id });
    } catch (error) {
      rmSync(directory, { recursive: true, force: true });
      next(error);
    }
  },
);

app.get("/api/export", (req, res) => {
  const id =
    typeof req.query.analysis === "string" ? req.query.analysis : undefined;
  const from = typeof req.query.from === "string" ? req.query.from : "";
  const to = typeof req.query.to === "string" ? req.query.to : "";
  const records = (
    id ? listAnalyses().filter((a) => a.id === id) : listAnalyses()
  ).filter(
    (a) =>
      (!from || a.createdAt.slice(0, 10) >= from) &&
      (!to || a.createdAt.slice(0, 10) <= to),
  );
  if (id && !records.length)
    return res.status(404).json({ error: "Análise não encontrada." });
  const rows: unknown[][] = [
    [
      "analise",
      "criada_em",
      "captura_inicial",
      "captura_final",
      "fotos",
      "deteccoes_acumuladas_roi",
      "trajetorias_temporarias",
      "eventos_imobilidade",
      "aguardando",
      "mortalidade_confirmada_por_humano",
      "falsos_positivos",
    ],
  ];
  for (const record of records) {
    const events = occurrences(record.id);
    rows.push([
      record.name,
      record.createdAt,
      record.capturedAt,
      record.capturedUntil,
      record.frames,
      record.summary.detections_after_roi_total,
      record.summary.tracks_created,
      record.summary.candidate_events,
      events.filter((e) => e.status === "pending").length,
      events.filter((e) => e.status === "confirmed").length,
      events.filter((e) => e.status === "false_positive").length,
    ]);
  }
  res
    .type("text/csv; charset=utf-8")
    .attachment("poultry-master-relatorio.csv")
    .send(
      "\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n"),
    );
});
app.get("/api/analyses/:id/export/tracks", (req, res) => {
  const row = analysis(req);
  res.download(
    path.join(path.dirname(row.report_path), "tracks.csv"),
    "poultry-master-observacoes.csv",
  );
});
app.get("/api/analyses/:id/export/report", (req, res) =>
  res.download(analysis(req).report_path, "poultry-master-report.json"),
);
app.use("/api", (_req, res) =>
  res.status(404).json({ error: "Rota não encontrada." }),
);
const frontend = path.join(ROOT, "web/frontend/dist");
if (existsSync(frontend)) {
  app.use(express.static(frontend));
  app.get(/.*/, (_req, res) => res.sendFile(path.join(frontend, "index.html")));
}
app.use(
  (
    error: Error & { status?: number },
    _req: Request,
    res: Response,
    _next: NextFunction,
  ) => {
    if (error instanceof z.ZodError)
      return res.status(400).json({
        error: error.issues
          .map((i) => `${i.path.join(".")}: ${i.message}`)
          .join("; "),
      });
    if (error instanceof multer.MulterError)
      return res.status(400).json({
        error:
          error.code === "LIMIT_FILE_SIZE"
            ? "Cada imagem deve ter no máximo 15 MB."
            : `Upload inválido: ${error.code}`,
      });
    console.error(error.message);
    res.status(error.status || 400).json({
      error: error.message || "Não foi possível concluir a operação.",
    });
  },
);
const sync = syncOutputs();
console.log(
  `Relatórios importados: ${sync.imported}${sync.errors.length ? `; avisos: ${sync.errors.join("; ")}` : ""}`,
);
const server = app.listen(port, "127.0.0.1", () => {
  const address = server.address();
  console.log(
    `Poultry Master: http://127.0.0.1:${typeof address === "object" && address ? address.port : port}`,
  );
});
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => {
    const active = db
      .prepare("SELECT id FROM jobs WHERE status='running'")
      .all() as { id: string }[];
    active.forEach((job) => cancelJob(job.id));
    server.close(() => process.exit(0));
  });
