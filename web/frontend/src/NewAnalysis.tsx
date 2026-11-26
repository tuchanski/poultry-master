import { useState, useRef, useEffect } from "react";
import {
  UploadCloud,
  FolderOpen,
  Images,
  X,
  Play,
  Check,
  LoaderCircle,
  TriangleAlert,
  Cpu,
  ScanLine,
  Route,
  FileCheck2,
  Clock3,
  Ban,
  Maximize2,
} from "lucide-react";
import { api, useApi, number, date } from "./api";
import { Panel, Badge, Empty, Loading, ErrorBox } from "./components";
import { PageHeading } from "./ReviewPages";
import type { Dataset, Job } from "./types";

const stages = [
  { key: "validating", name: "Validar capturas", icon: FileCheck2 },
  { key: "loading_model", name: "Carregar detector", icon: Cpu },
  { key: "detecting", name: "Detectar e contar aves", icon: ScanLine },
  { key: "tracking", name: "Associar trajetórias", icon: Route },
  { key: "annotating", name: "Gerar imagens e métricas", icon: Images },
  { key: "completed", name: "Salvar resultados", icon: Check },
];
const stageIndex = (job: Job) =>
  job.status === "completed"
    ? stages.length
    : Math.max(
        0,
        stages.findIndex((s) => s.key === job.stage),
      );
type Notify = (message: string, error?: boolean) => void;

export default function NewAnalysis({
  jobs,
  refreshJobs,
  onComplete,
  notify,
}: {
  jobs: Job[];
  refreshJobs: () => void;
  onComplete: (id: string) => void;
  notify: Notify;
}) {
  const datasets = useApi<Dataset[]>("/datasets", []);
  const [source, setSource] = useState<"local" | "upload">("local");
  const [datasetId, setDatasetId] = useState("");
  const [name, setName] = useState("Nova sequência");
  const [stationary, setStationary] = useState(15),
    [roi, setRoi] = useState(0.4),
    [confidence, setConfidence] = useState(0.25),
    [interval, setIntervalValue] = useState(30);
  const [start, setStart] = useState("");
  const [files, setFiles] = useState<File[]>([]),
    [previews, setPreviews] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false),
    [submitting, setSubmitting] = useState(false),
    [error, setError] = useState("");
  const [jobId, setJobId] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const active = jobs.find((j) => j.status === "running");
  const current = jobs.find((j) => j.id === jobId) || active;
  const selected = datasets.data.find((d) => d.id === datasetId);
  const validTimestamps =
    files.length > 0 &&
    files.every((f) => /^screenshot_\d{13}_\d+\.(png|jpe?g)$/i.test(f.name));
  const total = source === "local" ? selected?.count || 0 : files.length;
  useEffect(() => {
    const urls = files.slice(0, 6).map((f) => URL.createObjectURL(f));
    setPreviews(urls);
    return () => urls.forEach(URL.revokeObjectURL);
  }, [files]);
  function addFiles(next: FileList | File[] | null) {
    if (!next) return;
    const added = Array.from(next);
    if (
      added.some(
        (f) =>
          !["image/png", "image/jpeg"].includes(f.type) ||
          !/\.(png|jpe?g)$/i.test(f.name),
      )
    ) {
      setError("Use somente imagens PNG ou JPEG.");
      return;
    }
    if (added.some((f) => f.size > 15 * 1024 * 1024)) {
      setError("Cada imagem deve ter no máximo 15 MB.");
      return;
    }
    if (
      added.length > 600 ||
      added.reduce((n, f) => n + f.size, 0) > 512 * 1024 * 1024
    ) {
      setError("Envie até 600 fotos, totalizando no máximo 512 MB.");
      return;
    }
    setFiles(
      added.sort((a, b) =>
        a.name.localeCompare(b.name, "pt-BR", { numeric: true }),
      ),
    );
    setError("");
  }
  async function submit() {
    setError("");
    setSubmitting(true);
    try {
      const config = {
        name,
        stationaryMinutes: stationary,
        roiTop: roi,
        confidence,
        intervalSeconds: interval,
        startTimestamp: start ? new Date(start).toISOString() : undefined,
      };
      let result: { id: string };
      if (source === "local") {
        if (!datasetId) throw new Error("Selecione uma sequência local.");
        result = await api("/jobs/dataset", {
          method: "POST",
          body: JSON.stringify({ ...config, datasetId }),
        });
      } else {
        if (files.length < 2)
          throw new Error(
            "Selecione pelo menos duas capturas da mesma câmera.",
          );
        if (!validTimestamps && !start)
          throw new Error(
            "Informe o horário inicial para as capturas sem timestamp.",
          );
        const body = new FormData();
        files.forEach((f) => body.append("images", f));
        Object.entries(config).forEach(([key, value]) => {
          if (value !== undefined) body.append(key, String(value));
        });
        result = await api("/jobs/upload", { method: "POST", body });
      }
      setJobId(result.id);
      refreshJobs();
      notify("Análise iniciada no pipeline Python.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  }
  async function cancel(id: string) {
    try {
      await api(`/jobs/${id}/cancel`, { method: "POST" });
      refreshJobs();
      notify("Cancelamento solicitado.");
    } catch (e) {
      notify((e as Error).message, true);
    }
  }

  return (
    <>
      <PageHeading
        eyebrow="UMA NOVA LEITURA DO GALPÃO"
        title="Da captura à atenção."
        description="Escolha fotos da mesma câmera e acompanhe a análise sequencial real."
      />
      <div className="new-grid">
        <div className="new-main">
          <Panel
            title="Selecione a sequência"
            subtitle="Mesmo enquadramento, mesma resolução, horários conhecidos"
          >
            <div className="source-tabs">
              <button
                className={source === "local" ? "active" : ""}
                onClick={() => setSource("local")}
              >
                <FolderOpen size={17} /> Lotes deste computador
              </button>
              <button
                className={source === "upload" ? "active" : ""}
                onClick={() => setSource("upload")}
              >
                <UploadCloud size={17} /> Enviar capturas
              </button>
            </div>
            {source === "local" ? (
              <div className="dataset-list">
                {datasets.loading ? (
                  <Loading />
                ) : datasets.error ? (
                  <ErrorBox message={datasets.error} retry={datasets.refresh} />
                ) : datasets.data.length ? (
                  datasets.data.map((d) => (
                    <button
                      key={d.id}
                      className={`dataset-choice ${datasetId === d.id ? "selected" : ""}`}
                      onClick={() => {
                        setDatasetId(d.id);
                        setName(`Análise ${d.name}`);
                      }}
                    >
                      <img src={d.thumbnail} alt={`Prévia do lote ${d.name}`} />
                      <div>
                        <strong>{d.name}</strong>
                        <span>{number(d.count)} capturas com timestamp</span>
                      </div>
                      <span className="radio-mark">
                        {datasetId === d.id && <Check size={14} />}
                      </span>
                    </button>
                  ))
                ) : (
                  <Empty title="Nenhuma sequência encontrada.">
                    Configure a pasta das capturas em Configurações ou envie
                    arquivos.
                  </Empty>
                )}
              </div>
            ) : (
              <div className="upload-content">
                <div
                  role="button"
                  tabIndex={0}
                  className={`dropzone ${dragging ? "dragging" : ""}`}
                  onClick={() => input.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      input.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    addFiles(e.dataTransfer.files);
                  }}
                >
                  <UploadCloud size={38} strokeWidth={1.5} />
                  <h3>Solte suas capturas aqui.</h3>
                  <p>Ou clique para selecionar as imagens da sequência.</p>
                  <span>
                    PNG ou JPEG · até 15 MB por foto · 512 MB por lote
                  </span>
                  <input
                    ref={input}
                    type="file"
                    accept="image/png,image/jpeg"
                    multiple
                    hidden
                    onChange={(e) => addFiles(e.target.files)}
                  />
                </div>
                {files.length > 0 && (
                  <>
                    <div className="upload-summary">
                      <span>
                        <Images size={16} />
                        {files.length} capturas selecionadas ·{" "}
                        {(
                          files.reduce((n, f) => n + f.size, 0) /
                          1024 /
                          1024
                        ).toFixed(1)}{" "}
                        MB
                      </span>
                      <button
                        className="text-button"
                        onClick={() => setFiles([])}
                      >
                        <X size={15} />
                        Limpar
                      </button>
                    </div>
                    <div className="upload-previews">
                      {previews.map((url, i) => (
                        <figure key={url}>
                          <img src={url} alt={files[i]?.name} />
                          <figcaption title={files[i]?.name}>
                            {files[i]?.name}
                          </figcaption>
                        </figure>
                      ))}
                    </div>
                    {validTimestamps ? (
                      <div className="inline-notice">
                        <Clock3 size={17} /> Horários serão extraídos dos nomes
                        das capturas.
                      </div>
                    ) : (
                      <label className="field">
                        Horário da primeira captura
                        <input
                          required
                          type="datetime-local"
                          value={start}
                          onChange={(e) => setStart(e.target.value)}
                        />
                        <small>
                          Horário local do navegador. A ordem natural dos nomes
                          e o intervalo informado definem os próximos horários.
                          Use o intervalo real de captura.
                        </small>
                      </label>
                    )}
                  </>
                )}
              </div>
            )}
          </Panel>
          {current && (
            <Panel
              className="progress-panel"
              title={
                current.status === "completed"
                  ? "Sequência pronta para revisão."
                  : current.status === "failed"
                    ? "A análise precisa de atenção."
                    : current.status === "cancelled"
                      ? "Execução cancelada."
                      : "O pipeline está trabalhando."
              }
              subtitle={current.name}
              action={
                <Badge
                  tone={
                    current.status === "completed"
                      ? "lime"
                      : current.status === "failed"
                        ? "red"
                        : "yellow"
                  }
                >
                  {current.status === "running"
                    ? "EM PROCESSAMENTO"
                    : current.status === "completed"
                      ? "CONCLUÍDA"
                      : current.status === "cancelled"
                        ? "CANCELADA"
                        : "ERRO"}
                </Badge>
              }
            >
              <div className="progress-content">
                <div className="pipeline-steps">
                  {stages.map((stage, i) => {
                    const done = i < stageIndex(current),
                      running =
                        current.status === "running" &&
                        i === stageIndex(current);
                    return (
                      <div
                        key={stage.key}
                        className={`pipeline-step ${done ? "done" : ""} ${running ? "current" : ""}`}
                      >
                        <span>
                          {done ? (
                            <Check size={17} />
                          ) : running ? (
                            <LoaderCircle size={17} className="spin" />
                          ) : (
                            <stage.icon size={17} />
                          )}
                        </span>
                        <div>
                          <strong>{stage.name}</strong>
                          {running && (
                            <small>
                              {["detecting", "annotating"].includes(
                                current.stage,
                              )
                                ? `${current.processed} de ${current.total} quadros`
                                : "Em andamento"}
                            </small>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {current.status === "running" && (
                  <>
                    <div className="real-progress">
                      <progress
                        value={
                          ["detecting", "annotating"].includes(current.stage)
                            ? current.processed
                            : undefined
                        }
                        max={current.total || 1}
                      />
                      <span>
                        {["detecting", "annotating"].includes(current.stage)
                          ? `${current.processed}/${current.total} quadros nesta etapa`
                          : "Aguardando a conclusão da etapa atual…"}
                      </span>
                    </div>
                    <p className="small muted">
                      Contadores informados pelo Python. O tempo de
                      processamento varia com o lote e o computador.
                    </p>
                    <button
                      className="button secondary"
                      onClick={() => cancel(current.id)}
                    >
                      <Ban size={16} /> Cancelar execução
                    </button>
                  </>
                )}
                {current.error && <ErrorBox message={current.error} />}{" "}
                {current.status === "completed" && current.analysis_id && (
                  <button
                    className="button primary"
                    onClick={() => onComplete(current.analysis_id!)}
                  >
                    <Maximize2 size={17} /> Abrir resultado no visualizador
                  </button>
                )}
              </div>
            </Panel>
          )}
        </div>
        <aside className="new-aside">
          <Panel
            title="Ajustes da análise"
            subtitle="Parâmetros para esta execução"
          >
            <div className="analysis-form">
              <label className="field">
                Nome da análise
                <input
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </label>
              <label className="field">
                Tempo mínimo de imobilidade
                <div className="input-unit">
                  <input
                    type="number"
                    min={0.1}
                    max={120}
                    step={0.5}
                    value={stationary}
                    onChange={(e) => setStationary(Number(e.target.value))}
                  />
                  <span>minutos</span>
                </div>
                <small>Tempo aparente parado para gerar um candidato.</small>
              </label>
              <label className="field">
                Região analisada{" "}
                <strong>{Math.round((1 - roi) * 100)}% inferiores</strong>
                <input
                  type="range"
                  min="0"
                  max=".95"
                  step=".05"
                  value={roi}
                  onChange={(e) => setRoi(Number(e.target.value))}
                />
                <small>
                  Exclui os {Math.round(roi * 100)}% superiores. O detector
                  ainda vê a imagem inteira.
                </small>
              </label>
              <label className="field">
                Confiança mínima do detector
                <div className="range-label">
                  <input
                    type="range"
                    min=".05"
                    max=".95"
                    step=".05"
                    value={confidence}
                    onChange={(e) => setConfidence(Number(e.target.value))}
                  />
                  <strong>{Math.round(confidence * 100)}%</strong>
                </div>
              </label>
              <label className="field">
                Intervalo nominal entre capturas
                <div className="input-unit">
                  <input
                    type="number"
                    min={1}
                    max={3600}
                    value={interval}
                    onChange={(e) => setIntervalValue(Number(e.target.value))}
                  />
                  <span>segundos</span>
                </div>
              </label>
              <div className="analysis-total">
                <span>Capturas selecionadas</span>
                <strong>{number(total)}</strong>
              </div>
              {error && <ErrorBox message={error} />}
              <button
                className="button primary full-width"
                disabled={submitting || !!active || !total || !name.trim()}
                onClick={submit}
              >
                {submitting ? (
                  <LoaderCircle size={18} className="spin" />
                ) : (
                  <Play size={17} />
                )}{" "}
                {submitting
                  ? "Validando e enviando…"
                  : active
                    ? "Análise em andamento"
                    : "Iniciar análise"}
              </button>
              <p className="small muted">
                <Cpu size={14} /> Inferência real, executada localmente na CPU.
              </p>
            </div>
          </Panel>
          <div className="scope-card">
            <TriangleAlert size={22} />
            <h3>O que será analisado?</h3>
            <p>
              Detecção de aves, contagem por captura, associação das caixas e
              estimativa de imobilidade.
            </p>
            <p>
              O classificador de saúde não participa deste fluxo. Os recortes
              ficam disponíveis para revisão no visualizador.
            </p>
          </div>
        </aside>
      </div>
      {jobs.length > 0 && (
        <Panel className="recent-jobs" title="Execuções pela interface">
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Execução</th>
                  <th>Início</th>
                  <th>Status</th>
                  <th>Resultado</th>
                </tr>
              </thead>
              <tbody>
                {jobs.slice(0, 8).map((job) => (
                  <tr key={job.id}>
                    <td>{job.name}</td>
                    <td>{date(job.created_at)}</td>
                    <td>
                      <Badge
                        tone={
                          job.status === "completed"
                            ? "lime"
                            : job.status === "failed"
                              ? "red"
                              : "neutral"
                        }
                      >
                        {job.status === "completed"
                          ? "Concluída"
                          : job.status === "running"
                            ? "Em andamento"
                            : job.status === "cancelled"
                              ? "Cancelada"
                              : "Falhou"}
                      </Badge>
                    </td>
                    <td>
                      {job.analysis_id ? (
                        <button
                          className="text-button"
                          onClick={() => onComplete(job.analysis_id!)}
                        >
                          Abrir resultado <Maximize2 size={14} />
                        </button>
                      ) : (
                        <button
                          className="text-button"
                          onClick={() => setJobId(job.id)}
                        >
                          Ver detalhes
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </>
  );
}
