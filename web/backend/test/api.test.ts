import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync, type ChildProcess } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  readdirSync,
  rmSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import sharp from "sharp";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
const temp = mkdtempSync(path.join(os.tmpdir(), "poultry-web-test-"));
const outputs = path.join(temp, "outputs"),
  captures = path.join(temp, "captures");
const analysisId = "integration-fixture";
const timestamps = [
  "2026-10-20T16:59:04.032000+00:00",
  "2026-10-20T16:59:34.032000+00:00",
];
let processHandle: ChildProcess, url: string;
let logs = "";
let sessionCookie = "";
let adminPassword = "Senha-de-teste-2026!";
const adminEmail = "admin@granja.test";
const authBody = (password = adminPassword) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: adminEmail, password }),
});
async function start() {
  logs = "";
  processHandle = spawn(
    process.execPath,
    ["--import", "tsx", "web/backend/src/server.ts"],
    {
      cwd: root,
      env: {
        ...process.env,
        PORT: "0",
        POULTRY_WEB_DATA: path.join(temp, "db"),
        POULTRY_OUTPUTS: outputs,
        POULTRY_DATASET_ROOT: captures,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  processHandle.stderr!.on("data", (chunk) => {
    logs += chunk;
  });
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Servidor não iniciou: ${logs}`)),
      20_000,
    );
    processHandle.stdout!.on("data", (chunk) => {
      logs += chunk;
      const match = logs.match(/Poultry Master: (http:\/\/127\.0\.0\.1:\d+)/);
      if (match) {
        url = match[1];
        clearTimeout(timer);
        resolve();
      }
    });
    processHandle.once("error", reject);
    processHandle.once("exit", (code) => {
      clearTimeout(timer);
      if (!url) reject(new Error(`Servidor encerrou: ${code}: ${logs}`));
    });
  });
}
async function stop() {
  if (processHandle && processHandle.exitCode === null) {
    const closed = once(processHandle, "exit");
    processHandle.kill("SIGTERM");
    await closed;
  }
}
async function request(
  route: string,
  options?: RequestInit,
  authenticated = true,
) {
  const headers = new Headers(options?.headers);
  if (authenticated && sessionCookie) headers.set("Cookie", sessionCookie);
  const response = await fetch(url + "/api" + route, { ...options, headers });
  const cookie = response.headers.get("set-cookie");
  if (authenticated && cookie?.startsWith("pm_session="))
    sessionCookie = cookie.split(";")[0];
  return response;
}

before(async () => {
  mkdirSync(path.join(outputs, "fixture", "frames"), { recursive: true });
  mkdirSync(path.join(captures, "fixture"), { recursive: true });
  const image = await sharp({
    create: { width: 64, height: 48, channels: 3, background: "#a1c671" },
  })
    .png()
    .toBuffer();
  const names = [
    "screenshot_1792515544032_1.png",
    "screenshot_1792515574032_2.png",
  ];
  const frames = names.map((name, i) => {
    writeFileSync(path.join(captures, "fixture", name), image);
    writeFileSync(path.join(outputs, "fixture", "frames", `${i}.jpg`), image);
    return {
      path: `/old/location/fixture/${name}`,
      timestamp: timestamps[i],
      sha256: "test",
      detection_count: 1,
      raw_detection_count: 1,
      annotated_image: `frames/${i}.jpg`,
    };
  });
  const report = {
    schema_version: 1,
    analysis_id: analysisId,
    created_at: "2026-10-23T18:54:58-03:00",
    sequence_input: { type: "images_dir", path: "/old/location/fixture" },
    image_dimensions: { width: 64, height: 48 },
    frames,
    tracks: [
      {
        track_id: 7,
        candidate_events: [timestamps[1]],
        max_stationary_seconds: 900,
        first_seen: timestamps[0],
        last_seen: timestamps[1],
        final_state: "stationary_candidate",
        observations: 2,
      },
    ],
    region_of_interest: [0, 0.4, 1, 1],
    sequence_parameters: {
      stationary_minutes: 15,
      nominal_interval_seconds: 30,
    },
    detector_parameters: {
      confidence: 0.25,
      device: "cpu",
      detector_imgsz: 640,
    },
    model: {},
    processing_seconds: 1,
    summary: {
      frames_processed: 2,
      raw_detections_total: 2,
      detections_after_roi_total: 2,
      tracks_created: 1,
      tracks_with_candidate_events: 1,
      candidate_events: 1,
      tracks_lost: 0,
      warning: "Requer verificação humana.",
    },
  };
  writeFileSync(
    path.join(outputs, "fixture", "report.json"),
    JSON.stringify(report),
  );
  writeFileSync(
    path.join(outputs, "fixture", "tracks.csv"),
    "timestamp,image,session_id,track_id,x1,y1,x2,y2,detection_confidence,normalized_motion,stationary_seconds,state\n" +
      `${timestamps[0]},${frames[0].path},1,7,10,20,30,45,0.9,,0,tracking\n${timestamps[1]},${frames[1].path},1,7,10,20,30,45,0.8,0,900,stationary_candidate\n`,
  );
  await start();
});
after(async () => {
  await stop();
  rmSync(temp, { recursive: true, force: true });
});

test("exige login inclusive em imagens e exportações, e cria apenas um administrador", async () => {
  const initial = await (await request("/auth/session")).json();
  assert.equal(initial.setupRequired, true);
  assert.equal(initial.user, null);
  for (const route of [
    "/analyses",
    `/analyses/${analysisId}/frames/0/image`,
    `/analyses/${analysisId}/frames/0/crop/7`,
    `/analyses/${analysisId}/export/report`,
    "/export",
    "/settings",
    "/datasets",
    "/jobs",
    "/occurrences",
    "/analysis-defaults",
  ]) {
    const response = await request(route, undefined, false);
    assert.equal(response.status, 401, route);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
  assert.equal((await request("/health", undefined, false)).status, 200);
  const weak = await request("/auth/setup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Administrador",
      email: adminEmail,
      password: "curta",
    }),
  });
  assert.equal(weak.status, 400);
  const setup = await request("/auth/setup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Administrador",
      email: adminEmail,
      password: adminPassword,
    }),
  });
  assert.equal(setup.status, 201);
  assert.ok(sessionCookie);
  assert.match(setup.headers.get("set-cookie") || "", /HttpOnly/);
  assert.match(setup.headers.get("set-cookie") || "", /SameSite=Strict/);
  const created = await setup.json();
  assert.equal(created.user.email, adminEmail);
  assert.equal(created.user.password_hash, undefined);
  assert.equal((await request("/auth/setup", authBody())).status, 409);
  const database = new DatabaseSync(path.join(temp, "db", "poultry.sqlite"));
  const saved = database.prepare("SELECT password_hash FROM users").get() as {
    password_hash: string;
  };
  assert.match(saved.password_hash, /^scrypt:/);
  assert.ok(!saved.password_hash.includes(adminPassword));
  const token = database.prepare("SELECT token_hash FROM sessions").get() as {
    token_hash: string;
  };
  assert.ok(!sessionCookie.includes(token.token_hash));
  database.close();
});
test("valida credenciais, encerra a sessão ao sair e permite entrar novamente", async () => {
  const oldCookie = sessionCookie;
  assert.equal((await request("/auth/logout", { method: "POST" })).status, 200);
  assert.equal(
    (await request("/analyses", { headers: { Cookie: oldCookie } }, false))
      .status,
    401,
  );
  const invalid = await request("/auth/login", authBody("senha-incorreta"));
  assert.equal(invalid.status, 401);
  assert.equal((await invalid.json()).error, "E-mail ou senha incorretos.");
  const unknown = await request("/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "naoexiste@granja.test",
      password: "senha-incorreta",
    }),
  });
  assert.equal(unknown.status, 401);
  assert.equal((await unknown.json()).error, "E-mail ou senha incorretos.");
  const login = await request("/auth/login", authBody());
  assert.equal(login.status, 200);
  assert.notEqual(sessionCookie, oldCookie);
  const session = await (await request("/auth/session")).json();
  assert.equal(session.user.email, adminEmail);
  assert.equal(session.setupRequired, false);
});
test("importa relatórios reais no contrato correto e resolve imagens movidas", async () => {
  const list = await (await request("/analyses")).json();
  assert.equal(list.length, 1);
  assert.equal(list[0].kind, "real");
  assert.equal(list[0].frames, 2);
  const details = await (await request(`/analyses/${analysisId}`)).json();
  assert.equal(details.classifications.healthy, null);
  assert.equal(details.originalsAvailable, true);
  assert.equal(details.frames[0].candidates, 0);
  assert.equal(details.frames[1].candidates, 1);
  assert.ok(Math.abs(details.averageConfidence - 0.85) < 1e-12);
  const frame = await (
    await request(`/analyses/${analysisId}/frames/1`)
  ).json();
  assert.equal(frame.detections[0].trackId, 7);
  assert.deepEqual(frame.detections[0].box, [10, 20, 30, 45]);
  const image = await request(`/analyses/${analysisId}/frames/1/image`);
  assert.equal(image.status, 200);
  const crop = await request(`/analyses/${analysisId}/frames/1/crop/7`);
  assert.equal(crop.status, 200);
  assert.match(crop.headers.get("content-type") || "", /image\/jpeg/);
});
test("usa os padrões do Python e bloqueia ajustes técnicos enviados pelo navegador", async () => {
  const configured = JSON.parse(
    readFileSync(path.join(root, "config.json"), "utf8"),
  );
  const response = await request("/analysis-defaults");
  assert.equal(response.status, 200);
  const defaults = await response.json();
  assert.equal(
    defaults.stationaryMinutes,
    configured.sequence.stationary_minutes,
  );
  assert.equal(
    defaults.captureIntervalSeconds,
    configured.sequence.nominal_interval_seconds,
  );
  assert.equal(defaults.roi, undefined);
  for (const key of [
    "stationaryMinutes",
    "roiTop",
    "confidence",
    "intervalSeconds",
  ]) {
    const result = await request("/jobs/dataset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ datasetId: "fixture", [key]: 0.5 }),
    });
    assert.equal(
      result.status,
      400,
      `${key} não pode alterar os ajustes da análise`,
    );
  }
});

test("persiste verificação humana após reinício e reimportação", async () => {
  const events = await (await request("/occurrences")).json();
  assert.equal(events.length, 1);
  const update = await request(`/occurrences/${events[0].id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      status: "false_positive",
      note: "Teste de persistência da revisão.",
    }),
  });
  assert.equal(update.status, 200);
  await stop();
  url = "";
  await start();
  await request("/analyses/sync", { method: "POST" });
  const saved = await (await request("/occurrences")).json();
  assert.equal(saved[0].status, "false_positive");
  assert.equal(saved[0].note, "Teste de persistência da revisão.");
  const list = await (await request("/analyses")).json();
  assert.equal(list[0].pending, 0);
});
test("salva o descanso com horário completo, persiste após reiniciar e não altera análises antigas", async () => {
  const schedule = {
    enabled: true,
    timezone: "America/Sao_Paulo",
    periods: [{ start: "23:00", end: "00:00" }],
  };
  const save = (restSchedule: unknown) =>
    request("/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restSchedule }),
    });
  for (const invalid of [
    { ...schedule, periods: [] },
    { ...schedule, periods: [{ start: "23:00", end: "" }] },
    { ...schedule, periods: [{ start: "23:00", end: "23:00" }] },
    { ...schedule, timezone: "invalid/zone" },
  ])
    assert.equal((await save(invalid)).status, 400);
  assert.equal((await save(schedule)).status, 200);
  await stop();
  url = "";
  await start();
  const settings = await (await request("/settings")).json();
  assert.deepEqual(settings.restSchedule, schedule);
  const previous = await (await request(`/analyses/${analysisId}`)).json();
  assert.equal(previous.frames[1].candidates, 1);
  assert.equal(previous.frames[1].alertsSuppressed, false);
  assert.equal((await save({ ...schedule, enabled: false })).status, 200);
});
test("rejeita uploads inválidos, parâmetros fora de limite e origens externas", async () => {
  const corrupted = new FormData();
  corrupted.append(
    "images",
    new Blob(["isto não é PNG"], { type: "image/png" }),
    "1.png",
  );
  corrupted.append(
    "images",
    new Blob(["nem isto"], { type: "image/png" }),
    "2.png",
  );
  const result = await request("/jobs/upload", {
    method: "POST",
    body: corrupted,
  });
  assert.equal(result.status, 400);
  assert.match(
    (await result.json()).error,
    /cannot identify image file|imagem|image/i,
  );
  const invalid = await request("/jobs/dataset", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ datasetId: "fixture", stationaryMinutes: -1 }),
  });
  assert.equal(invalid.status, 400);
  const external = await request("/settings", {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://external.example",
    },
    body: JSON.stringify({ datasetRoot: "/tmp" }),
  });
  assert.equal(external.status, 403);
  const status = await request("/occurrences/inexistente", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "fake" }),
  });
  assert.equal(status.status, 400);
  const frame = await request(`/analyses/${analysisId}/frames/-1`);
  assert.equal(frame.status, 404);
});
test("valida áreas por câmera, persiste após reiniciar e preserva o histórico", async () => {
  const route = `/analyses/${analysisId}/exclusions`;
  const save = (value: unknown, authenticated = true) =>
    request(
      route,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(value),
      },
      authenticated,
    );
  const value = { enabled: true, areas: [[0.1, 0.2, 0.3, 0.4]] };
  assert.equal((await save(value, false)).status, 401);
  for (const invalid of [
    { ...value, source: "/other/camera" },
    { ...value, areas: [[0, 0, 2, 1]] },
    { ...value, areas: [[0.4, 0.1, 0.2, 0.3]] },
    { ...value, areas: [[true, 0, 1, 1]] },
    { ...value, areas: Array(21).fill([0, 0, 1, 1]) },
  ])
    assert.equal((await save(invalid)).status, 400);
  assert.equal((await save(value)).status, 200);
  await stop();
  url = "";
  await start();
  const profile = await (await request(route)).json();
  assert.equal(profile.source, path.join(captures, "fixture"));
  assert.equal(profile.width, 64);
  assert.equal(profile.height, 48);
  assert.deepEqual(profile.areas, value.areas);
  assert.equal(profile.enabled, true);
  assert.equal(profile.dimensionsMatch, true);
  const previous = await (await request(`/analyses/${analysisId}`)).json();
  assert.equal(previous.exclusions, null);
  assert.equal(previous.frames[1].candidates, 1);
  assert.equal((await save({ enabled: false, areas: [] })).status, 200);
});
test("exporta números verificáveis, aplica período e não exporta diagnósticos inventados", async () => {
  const csv = await (await request("/export")).text();
  assert.match(csv, /deteccoes_acumuladas_roi/);
  assert.match(csv, /falsos_positivos/);
  assert.match(csv, /"2","2","1","1","0","0","1"/);
  assert.doesNotMatch(csv, /saudavel/);
  const excluded = await (await request("/export?from=2027-01-01")).text();
  assert.equal(excluded.trim().split("\n").length, 1);
  const sync = await (
    await request("/analyses/sync", { method: "POST" })
  ).json();
  assert.equal(sync.imported, 0);
});

test("valida o cadastro do lote, persiste as datas e preserva o contexto das análises já importadas", async () => {
  const flockProfile = {
    enabled: true,
    name: "Lote de teste",
    startDate: "2026-09-25",
    plannedEndDate: "2026-11-04",
    contextualReview: true,
  };
  const save = (value: unknown) =>
    request("/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ flockProfile: value }),
    });
  for (const invalid of [
    { ...flockProfile, startDate: null },
    { ...flockProfile, startDate: "2026-02-30" },
    { ...flockProfile, plannedEndDate: "2026-09-25" },
    { ...flockProfile, name: "" },
  ])
    assert.equal((await save(invalid)).status, 400);
  assert.equal((await save(flockProfile)).status, 200);
  await stop();
  url = "";
  await start();
  assert.deepEqual(
    (await (await request("/settings")).json()).flockProfile,
    flockProfile,
  );
  assert.deepEqual(
    (await (await request("/analysis-defaults")).json()).flockProfile,
    flockProfile,
  );
  const old = await (await request(`/analyses/${analysisId}`)).json();
  assert.equal(old.frames[0].flockContext, null);
  const report = JSON.parse(
    readFileSync(path.join(outputs, "fixture", "report.json"), "utf8"),
  );
  report.analysis_id = "flock-context-fixture";
  report.alert_policy = {
    flock_profile: flockProfile,
    rest_schedule: {
      enabled: false,
      timezone: "America/Sao_Paulo",
      periods: [],
    },
  };
  for (const frame of report.frames)
    frame.flock_context = {
      name: flockProfile.name,
      age_days: 25,
      capture_date: "2026-10-20",
      cycle_status: "in_cycle",
      age_band: "from_25_days",
      planned_cycle_days: 40,
    };
  report.tracks[0].candidate_contexts = [
    {
      priority: "priority",
      reason: "stationary_while_group_moves",
      evidence_timestamp: timestamps[1],
      frame_index: 1,
      flock_age_days: 25,
      flock_name: flockProfile.name,
      group_activity: "active",
      measured_peers: 6,
      active_peer_fraction: 1,
      experimental: true,
    },
  ];
  mkdirSync(path.join(outputs, "flock-context"), { recursive: true });
  writeFileSync(
    path.join(outputs, "flock-context", "report.json"),
    JSON.stringify(report),
  );
  writeFileSync(
    path.join(outputs, "flock-context", "tracks.csv"),
    readFileSync(path.join(outputs, "fixture", "tracks.csv")),
  );
  assert.equal(
    (await request("/analyses/sync", { method: "POST" })).status,
    200,
  );
  const events = await (
    await request("/occurrences?analysis=flock-context-fixture")
  ).json();
  assert.equal(events.length, 1);
  assert.equal(events[0].reviewContext.priority, "priority");
  assert.equal(events[0].reviewContext.flock_age_days, 25);
  assert.equal(
    (
      await save({
        ...flockProfile,
        name: "Próximo lote",
        startDate: "2026-11-26",
        plannedEndDate: "2027-01-05",
      })
    ).status,
    200,
  );
  const previous = await (
    await request("/analyses/flock-context-fixture")
  ).json();
  assert.equal(previous.alertPolicy.flock_profile.name, "Lote de teste");
  assert.equal(previous.frames[0].flockContext.age_days, 25);
  assert.equal((await save({ ...flockProfile, enabled: false })).status, 200);
});

test(
  "executa inferência Python completa pelo upload e permite cancelar um trabalho",
  {
    skip: process.env.POULTRY_INFERENCE_SMOKE !== "1",
    timeout: 120_000,
  },
  async () => {
    const source =
      process.env.POULTRY_SMOKE_SOURCE || path.join(captures, "fixture");
    const names = readdirSync(source)
      .filter((name) => /^screenshot_\d{13}_\d+\.png$/.test(name))
      .sort()
      .slice(0, 2);
    assert.equal(names.length, 2);
    const originalSettings = await (await request("/settings")).json();
    const clock = (ms: number) =>
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "America/Sao_Paulo",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(new Date(ms));
    const stamps = names.map((name) => Number(name.split("_")[1]));
    const dateParts = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date(stamps[0]));
    const field = (key: string) => dateParts.find((p) => p.type === key)!.value;
    const captureDay = `${field("year")}-${field("month")}-${field("day")}`;
    const shifted = (n: number) => {
      const day = new Date(`${captureDay}T12:00:00Z`);
      day.setUTCDate(day.getUTCDate() + n);
      return day.toISOString().slice(0, 10);
    };
    const flockProfile = {
      enabled: true,
      name: "Lote de inferência real",
      startDate: shifted(-28),
      plannedEndDate: shifted(12),
      contextualReview: true,
    };
    assert.equal(
      (
        await request("/settings", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ flockProfile }),
        })
      ).status,
      200,
    );
    const restSchedule = {
      enabled: true,
      timezone: "America/Sao_Paulo",
      periods: [
        {
          start: clock(Math.min(...stamps) - 60000),
          end: clock(Math.max(...stamps) + 60000),
        },
      ],
    };
    assert.equal(
      (
        await request("/settings", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ restSchedule }),
        })
      ).status,
      200,
    );
    const body = new FormData();
    names.forEach((name) =>
      body.append(
        "images",
        new Blob([readFileSync(path.join(source, name))], {
          type: "image/png",
        }),
        name,
      ),
    );
    body.append("name", "Teste isolado de inferência real");
    body.append("captureIntervalSeconds", "45");
    body.append(
      "flockProfile",
      JSON.stringify({ ...flockProfile, enabled: false }),
    );
    body.append(
      "restSchedule",
      JSON.stringify({ ...restSchedule, enabled: false }),
    );
    const response = await request("/jobs/upload", { method: "POST", body });
    assert.equal(
      response.status,
      202,
      JSON.stringify(await response.clone().json()),
    );
    const { id } = await response.json();
    const output = path.join(root, "outputs", `web-${id}`);
    try {
      let job: any;
      for (let attempt = 0; attempt < 600; attempt++) {
        const jobs = await (await request("/jobs")).json();
        job = jobs.find((j: any) => j.id === id);
        if (job?.status !== "running") break;
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
      assert.equal(job.status, "completed", job.error || logs);
      const details = await (
        await request(`/analyses/${job.analysis_id}`)
      ).json();
      assert.equal(details.frames.length, 2);
      assert.equal(details.kind, "real");
      assert.equal(details.originalsAvailable, true);
      assert.equal(details.classifications.dead, null);
      assert.deepEqual(details.alertPolicy.rest_schedule, restSchedule);
      assert.deepEqual(details.alertPolicy.flock_profile, flockProfile);
      assert.equal(details.frames[0].flockContext.age_days, 28);
      assert.equal(details.frames[0].flockContext.age_band, "from_25_days");
      assert.equal(details.summary.frames_with_suppressed_alerts, 2);
      assert.ok(details.frames.every((frame: any) => frame.alertsSuppressed));
      assert.equal(details.summary.candidate_events, 0);
      assert.equal(details.exclusions, null);
      assert.equal(
        (await request(`/analyses/${job.analysis_id}/exclusions`)).status,
        400,
      );
      const snapshot = JSON.parse(
        readFileSync(path.join(temp, "db", "jobs", `${id}.json`), "utf8"),
      );
      assert.ok(Array.isArray(snapshot.detectionExclusions));
      const occurrences = await (
        await request(`/occurrences?analysis=${job.analysis_id}`)
      ).json();
      assert.equal(occurrences.length, 0);
      const configured = JSON.parse(
        readFileSync(path.join(root, "config.json"), "utf8"),
      );
      assert.deepEqual(details.roi, configured.sequence.roi);
      assert.equal(
        details.parameters.stationary_minutes,
        configured.sequence.stationary_minutes,
      );
      assert.equal(
        details.parameters.nominal_interval_seconds,
        configured.sequence.nominal_interval_seconds,
      );
      assert.equal(
        details.detector.confidence,
        configured.inference.confidence,
      );
      assert.equal(details.detector.device, configured.inference.device);
      if (process.env.POULTRY_SMOKE_SOURCE)
        assert.ok(
          details.summary.raw_detections_total > 0,
          "O detector deve localizar aves nas capturas reais.",
        );
      if (process.env.POULTRY_SMOKE_SOURCE) {
        const frame = await (
          await request(`/analyses/${job.analysis_id}/frames/0`)
        ).json();
        assert.ok(frame.detections.length > 0);
        assert.ok(
          frame.detections.every(
            (d: any) => d.state === "resting" && d.stationarySeconds === 0,
          ),
        );
      }
      const csv = await request(`/analyses/${job.analysis_id}/export/tracks`);
      assert.equal(csv.status, 200);
      const json = await request(`/analyses/${job.analysis_id}/export/report`);
      assert.equal(json.status, 200);
      console.log(
        `Inferência real: ${details.frames.length} fotos; ${details.summary.raw_detections_total} detecções; ${details.processingSeconds}s.`,
      );
      const cancelled = await request("/jobs/dataset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Teste de cancelamento",
          datasetId: "fixture",
        }),
      });
      assert.equal(cancelled.status, 202);
      const cancelId = (await cancelled.json()).id;
      assert.equal(
        (await request(`/jobs/${cancelId}/cancel`, { method: "POST" })).status,
        200,
      );
      const jobs = await (await request("/jobs")).json();
      assert.equal(
        jobs.find((j: any) => j.id === cancelId).status,
        "cancelled",
      );
      const analyses = await (await request("/analyses")).json();
      assert.ok(
        !analyses.some((a: any) => a.name === "Teste de cancelamento"),
        "Um cancelamento não deve ser apresentado como análise concluída.",
      );
    } finally {
      await request("/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restSchedule: originalSettings.restSchedule,
          flockProfile: originalSettings.flockProfile,
        }),
      });
      rmSync(output, { recursive: true, force: true });
    }
  },
);

function recoveryCode() {
  const output = execFileSync(
    process.execPath,
    ["--import", "tsx", "web/backend/src/recover-access.ts"],
    {
      cwd: root,
      env: { ...process.env, POULTRY_WEB_DATA: path.join(temp, "db") },
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  assert.ok(output.includes(adminEmail));
  const code = output.match(/Código de recuperação: ([A-Za-z0-9_-]{32})/)?.[1];
  assert.ok(code);
  return code;
}
const recoverBody = (code: string, newPassword: string) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ code, newPassword }),
});
test("recupera acesso sem login, preserva os dados e rejeita códigos expirados, substituídos e reutilizados", async () => {
  const database = new DatabaseSync(path.join(temp, "db", "poultry.sqlite"));
  const snapshot = () =>
    JSON.stringify({
      analyses: database.prepare("SELECT * FROM analyses ORDER BY id").all(),
      occurrences: database
        .prepare("SELECT * FROM occurrences ORDER BY id")
        .all(),
      settings: database.prepare("SELECT * FROM settings ORDER BY key").all(),
    });
  const before = snapshot(),
    oldCookie = sessionCookie,
    oldPassword = adminPassword;
  const first = recoveryCode();
  const stored = database
    .prepare("SELECT token_hash FROM recovery_codes")
    .get() as { token_hash: string };
  assert.equal(stored.token_hash.length, 64);
  assert.ok(!stored.token_hash.includes(first));
  assert.equal((await request("/analyses")).status, 200);
  database
    .prepare("UPDATE recovery_codes SET expires_at=?")
    .run(Date.now() - 1);
  assert.equal(
    (
      await request(
        "/auth/recover",
        recoverBody(first, "Senha-recuperada-2026!"),
        false,
      )
    ).status,
    400,
  );
  const replaced = recoveryCode(),
    code = recoveryCode();
  assert.equal(
    (
      await request(
        "/auth/recover",
        recoverBody(replaced, "Senha-recuperada-2026!"),
        false,
      )
    ).status,
    400,
  );
  assert.equal(
    (await request("/auth/recover", recoverBody(code, "curta"), false)).status,
    400,
  );
  const response = await request(
    "/auth/recover",
    recoverBody(code, "Senha-recuperada-2026!"),
    false,
  );
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.user.email, adminEmail);
  assert.equal(result.user.password_hash, undefined);
  sessionCookie = response.headers.get("set-cookie")!.split(";")[0];
  adminPassword = "Senha-recuperada-2026!";
  assert.notEqual(sessionCookie, oldCookie);
  assert.equal(
    (await request("/analyses", { headers: { Cookie: oldCookie } }, false))
      .status,
    401,
  );
  assert.equal((await request("/analyses")).status, 200);
  assert.equal(
    (
      await request(
        "/auth/recover",
        recoverBody(code, "Outra-senha-recuperada!"),
        false,
      )
    ).status,
    400,
  );
  assert.equal(
    (await request("/auth/login", authBody(oldPassword))).status,
    401,
  );
  assert.equal((await request("/auth/login", authBody())).status, 200);
  assert.equal(snapshot(), before);
  assert.equal(
    (
      database.prepare("SELECT count(*) AS n FROM recovery_codes").get() as {
        n: number;
      }
    ).n,
    0,
  );
  database.close();
});
test("limita códigos incorretos após reiniciar e permite recuperação mesmo com login bloqueado", async () => {
  const code = recoveryCode();
  for (let i = 0; i < 5; i++)
    assert.equal(
      (
        await request(
          "/auth/recover",
          recoverBody("X".repeat(32), "Senha-recuperada-2026!"),
          false,
        )
      ).status,
      400,
    );
  assert.equal(
    (
      await request(
        "/auth/recover",
        recoverBody(code, "Senha-recuperada-2026!"),
        false,
      )
    ).status,
    429,
  );
  await stop();
  url = "";
  await start();
  assert.equal(
    (
      await request(
        "/auth/recover",
        recoverBody(code, "Senha-recuperada-2026!"),
        false,
      )
    ).status,
    429,
  );
  const next = recoveryCode();
  for (let i = 0; i < 5; i++)
    assert.equal(
      (await request("/auth/login", authBody("incorreta"))).status,
      401,
    );
  assert.equal((await request("/auth/login", authBody())).status, 429);
  const response = await request(
    "/auth/recover",
    recoverBody(next, "Senha-recuperada-outra-2026!"),
    false,
  );
  assert.equal(response.status, 200);
  sessionCookie = response.headers.get("set-cookie")!.split(";")[0];
  adminPassword = "Senha-recuperada-outra-2026!";
  assert.equal((await request("/auth/login", authBody())).status, 200);
});

test("troca a senha com confirmação da atual e revoga as outras sessões", async () => {
  const second = await fetch(url + "/api/auth/login", authBody());
  assert.equal(second.status, 200);
  const secondCookie = second.headers.get("set-cookie")!.split(";")[0];
  const oldCookie = sessionCookie,
    oldPassword = adminPassword;
  const pendingRecovery = recoveryCode();
  const change = (currentPassword: string, newPassword: string) => ({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  assert.equal(
    (
      await request(
        "/auth/password",
        change("incorreta", "Outra-senha-de-teste!"),
      )
    ).status,
    400,
  );
  assert.equal(
    (await request("/auth/password", change(adminPassword, "curta"))).status,
    400,
  );
  const saved = await request(
    "/auth/password",
    change(adminPassword, "Nova-senha-de-teste-2026!"),
  );
  assert.equal(saved.status, 200);
  adminPassword = "Nova-senha-de-teste-2026!";
  assert.equal(
    (
      await request(
        "/auth/recover",
        recoverBody(pendingRecovery, "Senha-nao-autorizada!"),
        false,
      )
    ).status,
    400,
  );
  assert.notEqual(sessionCookie, oldCookie);
  for (const cookie of [oldCookie, secondCookie])
    assert.equal(
      (await request("/analyses", { headers: { Cookie: cookie } }, false))
        .status,
      401,
    );
  assert.equal((await request("/analyses")).status, 200);
  assert.equal(
    (await request("/auth/login", authBody(oldPassword))).status,
    401,
  );
  assert.equal((await request("/auth/login", authBody())).status, 200);
});

test("rejeita sessão expirada ou inventada e protege alterações contra origem externa", async () => {
  assert.equal(
    (
      await request(
        "/analyses",
        { headers: { Cookie: `pm_session=${"A".repeat(43)}` } },
        false,
      )
    ).status,
    401,
  );
  const csrf = await request("/auth/password", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://external.example",
    },
    body: JSON.stringify({
      currentPassword: adminPassword,
      newPassword: "Outra-senha-de-teste!",
    }),
  });
  assert.equal(csrf.status, 403);
  assert.equal(
    (
      await request(
        "/jobs/dataset",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ datasetId: "fixture" }),
        },
        false,
      )
    ).status,
    401,
  );
  const database = new DatabaseSync(path.join(temp, "db", "poultry.sqlite"));
  database.prepare("UPDATE sessions SET expires_at=?").run(Date.now() - 1);
  database.close();
  assert.equal((await request("/analyses")).status, 401);
  assert.equal((await (await request("/auth/session")).json()).user, null);
  assert.equal((await request("/auth/login", authBody())).status, 200);
});

test("limita tentativas de senha inclusive após reiniciar o servidor", async () => {
  for (let i = 0; i < 5; i++)
    assert.equal(
      (await request("/auth/login", authBody("senha-incorreta"))).status,
      401,
    );
  const blocked = await request("/auth/login", authBody());
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get("retry-after")) > 0);
  await stop();
  url = "";
  await start();
  assert.equal((await request("/auth/login", authBody())).status, 429);
  const database = new DatabaseSync(path.join(temp, "db", "poultry.sqlite"));
  database.exec("DELETE FROM login_attempts");
  database.close();
  assert.equal((await request("/auth/login", authBody())).status, 200);
});

function deletionFixture(id: string) {
  const directory = path.join(outputs, id);
  mkdirSync(directory, { recursive: true });
  const report = JSON.parse(
    readFileSync(path.join(outputs, "fixture", "report.json"), "utf8"),
  );
  report.analysis_id = id;
  writeFileSync(path.join(directory, "report.json"), JSON.stringify(report));
  writeFileSync(
    path.join(directory, "tracks.csv"),
    readFileSync(path.join(outputs, "fixture", "tracks.csv")),
  );
  return directory;
}
const deleteBody = (ids: string[]) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ ids }),
});

test("exclui uma análise da web, protege os arquivos e não reimporta após reinício ou mudança de pasta", async () => {
  const id = "delete-single-fixture",
    directory = deletionFixture(id);
  await request("/analyses/sync", { method: "POST" });
  assert.equal((await request(`/analyses/${id}`)).status, 200);
  assert.equal((await request(`/analyses/${id}/frames/1/image`)).status, 200);
  assert.equal((await request(`/analyses/${id}/frames/1/crop/7`)).status, 200);
  const events = await (await request(`/occurrences?analysis=${id}`)).json();
  const eventId = events[0].id;
  await request(`/occurrences/${eventId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      status: "false_positive",
      note: "Revisão preservada",
    }),
  });
  const before = readFileSync(path.join(directory, "report.json"));
  const database = new DatabaseSync(path.join(temp, "db", "poultry.sqlite"));
  database
    .prepare(
      "INSERT INTO jobs(id,name,status,stage,created_at,analysis_id) VALUES(?,?,'completed','completed',?,?)",
    )
    .run("deleted-analysis-job", "Concluído", new Date().toISOString(), id);
  database
    .prepare(
      "INSERT INTO jobs(id,name,status,stage,created_at) VALUES(?,?,'running','detecting',?)",
    )
    .run("unrelated-running-job", "Em andamento", new Date().toISOString());
  assert.equal(
    (await request(`/analyses/${id}`, { method: "DELETE" }, false)).status,
    401,
  );
  assert.equal(
    (
      await request(`/analyses/${id}`, {
        method: "DELETE",
        headers: { Origin: "https://outside.example" },
      })
    ).status,
    403,
  );
  const deleted = await request(`/analyses/${id}`, { method: "DELETE" });
  assert.equal(deleted.status, 200);
  assert.equal((await deleted.json()).deleted, 1);
  for (const route of [
    `/analyses/${id}`,
    `/analyses/${id}/frames/0`,
    `/analyses/${id}/frames/1/image`,
    `/analyses/${id}/frames/1/crop/7`,
    `/analyses/${id}/export/report`,
    `/analyses/${id}/export/tracks`,
  ])
    assert.equal((await request(route)).status, 404, route);
  assert.equal(
    (
      await request(`/occurrences/${eventId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "confirmed" }),
      })
    ).status,
    404,
  );
  assert.deepEqual(
    await (await request(`/occurrences?analysis=${id}`)).json(),
    [],
  );
  assert.ok(
    !(await (await request("/analyses")).json()).some((a: any) => a.id === id),
  );
  assert.ok(
    !(await (await request("/occurrences")).json()).some(
      (a: any) => a.analysis_id === id,
    ),
  );
  assert.ok(
    !(await (await request("/jobs")).json()).some(
      (j: any) => j.id === "deleted-analysis-job",
    ),
  );
  assert.equal(
    (
      database
        .prepare("SELECT status FROM jobs WHERE id='unrelated-running-job'")
        .get() as { status: string }
    ).status,
    "running",
  );
  database.prepare("DELETE FROM jobs WHERE id='unrelated-running-job'").run();
  const retained = database
    .prepare("SELECT status,note FROM occurrences WHERE id=?")
    .get(eventId) as { status: string; note: string };
  assert.deepEqual(
    { ...retained },
    { status: "false_positive", note: "Revisão preservada" },
  );
  assert.ok(
    (
      database
        .prepare("SELECT deleted_at FROM analyses WHERE id=?")
        .get(id) as { deleted_at: string }
    ).deleted_at,
  );
  database.close();
  assert.deepEqual(readFileSync(path.join(directory, "report.json")), before);
  assert.ok(existsSync(path.join(directory, "tracks.csv")));
  assert.ok(
    existsSync(
      path.join(captures, "fixture", "screenshot_1792515544032_1.png"),
    ),
  );
  assert.equal((await request(`/analyses/${analysisId}`)).status, 200);
  const moved = path.join(outputs, "delete-single-moved");
  mkdirSync(moved);
  writeFileSync(path.join(moved, "report.json"), before);
  const sync = await (
    await request("/analyses/sync", { method: "POST" })
  ).json();
  assert.equal(sync.imported, 0);
  assert.deepEqual(sync.errors, []);
  await stop();
  url = "";
  await start();
  assert.equal((await request(`/analyses/${id}`)).status, 404);
  assert.ok(!(await (await request("/export")).text()).includes(id));
});

test("exclui várias análises atomicamente e mantém a tela vazia após reiniciar", async () => {
  const ids = ["delete-bulk-a", "delete-bulk-b"];
  ids.forEach(deletionFixture);
  await request("/analyses/sync", { method: "POST" });
  assert.equal(
    (await request("/analyses/delete", deleteBody(ids), false)).status,
    401,
  );
  assert.equal((await request("/analyses/delete", deleteBody([]))).status, 400);
  assert.equal(
    (await request("/analyses/delete", deleteBody([ids[0], "unknown-id"])))
      .status,
    404,
  );
  assert.equal((await request(`/analyses/${ids[0]}`)).status, 200);
  const deleted = await request(
    "/analyses/delete",
    deleteBody([...ids, ids[0]]),
  );
  assert.equal(deleted.status, 200);
  assert.equal((await deleted.json()).deleted, 2);
  assert.equal((await request(`/analyses/${analysisId}`)).status, 200);
  assert.equal(
    (await request(`/analyses/${ids[0]}`, { method: "DELETE" })).status,
    404,
  );
  const remaining = await (await request("/analyses")).json();
  const all = await request(
    "/analyses/delete",
    deleteBody(remaining.map((a: any) => a.id)),
  );
  assert.equal(all.status, 200);
  assert.equal((await all.json()).deleted, remaining.length);
  assert.deepEqual(await (await request("/analyses")).json(), []);
  assert.deepEqual(await (await request("/occurrences")).json(), []);
  assert.equal(
    (await (await request("/export")).text()).trim().split("\n").length,
    1,
  );
  await stop();
  url = "";
  await start();
  const sync = await (
    await request("/analyses/sync", { method: "POST" })
  ).json();
  assert.equal(sync.imported, 0);
  assert.deepEqual(sync.errors, []);
  assert.deepEqual(await (await request("/analyses")).json(), []);
  assert.deepEqual(await (await request("/occurrences")).json(), []);
  assert.ok(existsSync(path.join(outputs, "fixture", "report.json")));
});
