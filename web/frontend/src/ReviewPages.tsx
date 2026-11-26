import { useEffect, useState } from "react";
import {
  Search,
  Download,
  SlidersHorizontal,
  ScanLine,
  Images,
  TriangleAlert,
  CheckCheck,
  RefreshCw,
  Settings2,
  Save,
  FolderOpen,
  Cpu,
  Database,
  CircleCheck,
  X,
  Check,
  Clock3,
  Maximize2,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import type { Analysis, Detail, Occurrence, Settings } from "./types";
import { api, useApi, number, date, statusLabel, percent } from "./api";
import { Panel, Badge, Empty, Loading, ErrorBox, Metric } from "./components";
import { useModal } from "./useModal";

type Notify = (message: string, error?: boolean) => void;
export function History({
  analyses,
  onSelect,
  onSync,
  notify,
}: {
  analyses: Analysis[];
  onSelect: (id: string) => void;
  onSync: () => void;
  notify: Notify;
}) {
  const [search, setSearch] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [filter, setFilter] = useState("all"),
    [syncing, setSyncing] = useState(false);
  const filtered = analyses.filter(
    (a) =>
      a.name.toLowerCase().includes(search.toLowerCase()) &&
      (!from || a.createdAt.slice(0, 10) >= from) &&
      (!to || a.createdAt.slice(0, 10) <= to) &&
      (filter === "all" ||
        (filter === "candidates"
          ? a.summary.candidate_events > 0
          : a.summary.candidate_events === 0)),
  );
  async function sync() {
    setSyncing(true);
    try {
      const result = await api<{ imported: number; errors: string[] }>(
        "/analyses/sync",
        { method: "POST" },
      );
      onSync();
      notify(
        `${result.imported} novas análises importadas.${result.errors.length ? ` ${result.errors.length} relatórios incompatíveis.` : ""}`,
      );
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setSyncing(false);
    }
  }
  return (
    <>
      <PageHeading
        eyebrow="MEMÓRIA DO GALPÃO"
        title="Cada sequência conta."
        description="Revisite análises, compare capturas e acompanhe os sinais ao longo do tempo."
        action={
          <button
            className="button secondary"
            disabled={syncing}
            onClick={sync}
          >
            <RefreshCw size={17} className={syncing ? "spin" : ""} /> Importar
            resultados locais
          </button>
        }
      />
      <div className="filter-bar">
        <label className="search-input">
          <Search size={17} />
          <input
            placeholder="Buscar análise…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Buscar análise"
          />
        </label>
        <label>
          De
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            aria-label="Análises a partir de"
          />
        </label>
        <label>
          Até
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            aria-label="Análises até"
          />
        </label>
        <label>
          <SlidersHorizontal size={16} />
          <select
            aria-label="Filtrar por candidatos"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="all">Todas as análises</option>
            <option value="candidates">Com candidatos</option>
            <option value="none">Sem candidatos</option>
          </select>
        </label>
        <span className="filter-count">{filtered.length} resultados</span>
      </div>
      {filtered.length ? (
        <div className="history-grid">
          {filtered.map((a) => (
            <button
              className="history-card"
              key={a.id}
              onClick={() => onSelect(a.id)}
            >
              <div className="history-image">
                <img
                  src={`${a.thumbnail}?thumbnail=1`}
                  alt={`Captura de ${a.source}`}
                  loading="lazy"
                />
                <Badge tone="lime">DADOS REAIS</Badge>
                <span className="history-open">
                  <Maximize2 size={19} />
                </span>
              </div>
              <div className="history-body">
                <span className="eyebrow">
                  {a.source} / {a.frames} FOTOS
                </span>
                <h2>{a.name}</h2>
                <p className="muted small">{date(a.createdAt, true)}</p>
                <div className="history-metrics">
                  <div>
                    <strong>
                      {number(a.summary.detections_after_roi_total)}
                    </strong>
                    <span>detecções acumuladas</span>
                  </div>
                  <div>
                    <strong>{a.summary.candidate_events}</strong>
                    <span>eventos candidatos</span>
                  </div>
                </div>
                <div className="history-foot">
                  <span>
                    ROI{" "}
                    {a.roi
                      ? `${Math.round((1 - a.roi[1]) * 100)}% inferiores`
                      : "imagem inteira"}
                  </span>
                  <span>Limiar {a.stationaryMinutes} min</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      ) : (
        <Panel>
          <Empty title="Nenhuma análise encontrada.">
            Ajuste os filtros ou importe os resultados locais.
          </Empty>
        </Panel>
      )}
      <p className="page-note">
        As classes de saúde não são inferidas nesta etapa. Contagens acumuladas
        incluem a mesma ave em diferentes fotos e reanálises.
      </p>
    </>
  );
}

export function PageHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="page-heading secondary-heading">
      <div>
        <div className="eyebrow">
          <span />
          {eyebrow}
        </div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action && <div className="heading-actions">{action}</div>}
    </div>
  );
}

export function Occurrences({
  analysis,
  notify,
  openEvent,
  onUpdate,
}: {
  analysis: Detail | null;
  notify: Notify;
  openEvent: (event: Occurrence) => void;
  onUpdate: () => void;
}) {
  const [scope, setScope] = useState("selected"),
    [status, setStatus] = useState("pending"),
    [search, setSearch] = useState("");
  const data = useApi<Occurrence[]>(
    scope === "selected" && analysis
      ? `/occurrences?analysis=${analysis.id}`
      : "/occurrences",
    [],
  );
  const [editing, setEditing] = useState<Occurrence | null>(null),
    [editStatus, setEditStatus] = useState<Occurrence["status"]>("pending"),
    [note, setNote] = useState(""),
    [saving, setSaving] = useState(false);
  const dialogRef = useModal(!!editing, () => {
    if (!saving) setEditing(null);
  });
  const [pageNumber, setPageNumber] = useState(0);
  useEffect(() => {
    setPageNumber(0);
  }, [scope, status, search, analysis?.id]);
  const filtered = data.data.filter(
    (e) =>
      (status === "all" || e.status === status) &&
      `${e.track_id} ${e.analysis_name}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const visible = filtered.slice(pageNumber * 12, (pageNumber + 1) * 12);
  async function save() {
    if (!editing) return;
    setSaving(true);
    try {
      await api(`/occurrences/${editing.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: editStatus, note }),
      });
      setEditing(null);
      setPageNumber(0);
      data.refresh();
      onUpdate();
      notify("Verificação humana salva.");
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <PageHeading
        eyebrow="UM SINAL. UM OLHAR MAIS ATENTO."
        title="Central de ocorrências."
        description="Revise os candidatos de imobilidade e registre o que foi verificado no galpão."
      />
      <div className="review-banner">
        <TriangleAlert size={23} />
        <p>
          <strong>Previsão do modelo ≠ confirmação de mortalidade.</strong> A
          origem de cada ocorrência é a imobilidade aparente. O status abaixo
          representa a verificação humana.
        </p>
      </div>
      <div className="filter-bar">
        <label className="search-input">
          <Search size={17} />
          <input
            aria-label="Buscar ocorrência"
            placeholder="Buscar trajetória ou análise…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <select
          aria-label="Abrangência das ocorrências"
          value={scope}
          onChange={(e) => setScope(e.target.value)}
        >
          <option value="selected">Análise selecionada</option>
          <option value="all">Todas as análises</option>
        </select>
        <select
          aria-label="Status de verificação"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="pending">Aguardando verificação</option>
          <option value="confirmed">Mortalidade confirmada</option>
          <option value="false_positive">Falsos positivos</option>
          <option value="all">Todos os status</option>
        </select>
        <span className="filter-count">{filtered.length} ocorrências</span>
      </div>
      {data.loading ? (
        <Loading />
      ) : data.error ? (
        <ErrorBox message={data.error} retry={data.refresh} />
      ) : filtered.length ? (
        <div className="occurrence-grid">
          {visible.map((event) => (
            <Panel className="occurrence-card" key={event.id}>
              <div className="occurrence-photo">
                <img
                  src={event.cropUrl}
                  alt={`Recorte da trajetória ${event.track_id}`}
                  loading="lazy"
                />
                <Badge
                  tone={
                    event.status === "pending"
                      ? "yellow"
                      : event.status === "confirmed"
                        ? "red"
                        : "lime"
                  }
                >
                  {statusLabel[event.status]}
                </Badge>
                <button
                  className="icon-btn photo-action"
                  aria-label={`Abrir trajetória ${event.track_id} no visualizador`}
                  onClick={() => openEvent(event)}
                >
                  <Maximize2 size={18} />
                </button>
              </div>
              <div className="occurrence-body">
                <div className="eyebrow">CANDIDATO DE IMOBILIDADE</div>
                <h2>Trajetória #{event.track_id}</h2>
                <p className="small muted">{event.analysis_name}</p>
                <p className="small">
                  <Clock3 size={14} /> {date(event.timestamp, true)}
                </p>
                <div className="occurrence-evidence">
                  <span>
                    Confiança do detector
                    <strong>{percent(event.detection_confidence)}</strong>
                  </span>
                  <span>
                    Imobilidade aparente
                    <strong>
                      {event.stationary_seconds === null
                        ? "—"
                        : `${(event.stationary_seconds / 60).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} min`}
                    </strong>
                  </span>
                </div>
                {event.note && <blockquote>{event.note}</blockquote>}
                <div className="occurrence-actions">
                  <button
                    className="button secondary"
                    onClick={() => openEvent(event)}
                  >
                    Ver imagem de origem <ScanLine size={16} />
                  </button>
                  <button
                    className="button primary"
                    onClick={() => {
                      setEditing(event);
                      setNote(event.note);
                      setEditStatus(event.status);
                    }}
                  >
                    Registrar verificação <CheckCheck size={16} />
                  </button>
                </div>
              </div>
            </Panel>
          ))}
        </div>
      ) : (
        <Panel>
          <Empty title="Tudo revisado por aqui?">
            Nenhuma ocorrência corresponde aos filtros selecionados.
          </Empty>
        </Panel>
      )}
      {filtered.length > 12 && (
        <div className="pagination">
          <button
            className="button secondary"
            disabled={pageNumber === 0}
            onClick={() => setPageNumber((n) => n - 1)}
          >
            Anterior
          </button>
          <span>
            Página {pageNumber + 1} de {Math.ceil(filtered.length / 12)}
          </span>
          <button
            className="button secondary"
            disabled={(pageNumber + 1) * 12 >= filtered.length}
            onClick={() => setPageNumber((n) => n + 1)}
          >
            Próxima
          </button>
        </div>
      )}
      {editing && (
        <div
          className="modal-backdrop"
          onClick={() => !saving && setEditing(null)}
        >
          <section
            ref={dialogRef}
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="review-title"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Escape" && !saving) setEditing(null);
            }}
          >
            <div className="panel-header">
              <h2 id="review-title">
                Verificação · trajetória #{editing.track_id}
              </h2>
              <button
                className="icon-btn"
                aria-label="Fechar verificação"
                disabled={saving}
                onClick={() => setEditing(null)}
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-content">
              <p>
                Registre apenas o que você verificou. A confirmação é uma
                observação humana.
              </p>
              <label className="field">
                Resultado
                <select
                  value={editStatus}
                  onChange={(e) =>
                    setEditStatus(e.target.value as Occurrence["status"])
                  }
                >
                  <option value="pending">Aguardando verificação</option>
                  <option value="confirmed">
                    Mortalidade confirmada por verificação humana
                  </option>
                  <option value="false_positive">Falso positivo</option>
                </select>
              </label>
              <label className="field">
                Observações
                <textarea
                  maxLength={2000}
                  rows={4}
                  placeholder="O que foi observado no galpão?"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <button
                className="button primary full-width"
                disabled={saving}
                onClick={save}
              >
                <Save size={17} />
                {saving ? "Salvando…" : "Salvar verificação"}
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}

export function Reports({ analyses }: { analyses: Analysis[] }) {
  const events = useApi<Occurrence[]>("/occurrences", []);
  const [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const selected = analyses.filter(
    (a) =>
      (!from || a.createdAt.slice(0, 10) >= from) &&
      (!to || a.createdAt.slice(0, 10) <= to),
  );
  const ids = new Set(selected.map((a) => a.id)),
    allEvents = events.data.filter((e) => ids.has(e.analysis_id));
  const total = selected.reduce(
      (n, a) => n + a.summary.detections_after_roi_total,
      0,
    ),
    photos = selected.reduce((n, a) => n + a.frames, 0);
  const chart = [...selected].reverse().map((a) => ({
    name: `${a.source.replace("granja", "G")} · ${a.stationaryMinutes} min${a.name.endsWith("-v2") ? " v2" : ""}`,
    candidatos: a.summary.candidate_events,
    aguardando: a.pending,
  }));
  return (
    <>
      <PageHeading
        eyebrow="DO DADO À DECISÃO"
        title="Relatórios do galpão."
        description="Indicadores consolidados das execuções e do trabalho de verificação humana."
        action={
          <a
            className="button primary"
            href={`/api/export?from=${from}&to=${to}`}
          >
            <Download size={17} /> Exportar CSV
          </a>
        }
      />
      <div className="filter-bar">
        <label>
          De
          <input
            type="date"
            aria-label="Relatórios a partir de"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label>
          Até
          <input
            type="date"
            aria-label="Relatórios até"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
        <span className="filter-count">
          {selected.length} execuções selecionadas
        </span>
      </div>
      {events.error && (
        <ErrorBox message={events.error} retry={events.refresh} />
      )}
      <div className="metric-grid">
        <Metric
          label="Detecções acumuladas no ROI"
          value={number(total)}
          detail="Observações repetidas entre fotos e execuções"
          icon={ScanLine}
          tone="metric-lime"
        />
        <Metric
          label="Fotos analisadas"
          value={number(photos)}
          detail={`${selected.length} execuções no período`}
          icon={Images}
        />
        <Metric
          label="Mortalidade confirmada"
          value={
            events.loading || events.error
              ? "—"
              : number(allEvents.filter((e) => e.status === "confirmed").length)
          }
          detail="Eventos confirmados por verificação humana"
          icon={CheckCheck}
        />
        <Metric
          label="Falsos positivos"
          value={
            events.loading || events.error
              ? "—"
              : number(
                  allEvents.filter((e) => e.status === "false_positive").length,
                )
          }
          detail="Eventos descartados na revisão humana"
          icon={TriangleAlert}
        />
      </div>
      <Panel
        title="Ocorrências por execução"
        subtitle="Candidatos do modelo e pendências de verificação humana"
      >
        {chart.length ? (
          <div className="report-chart">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={chart}
                margin={{ top: 20, right: 25, bottom: 90, left: 0 }}
              >
                <CartesianGrid strokeDasharray="3 4" vertical={false} />
                <XAxis
                  dataKey="name"
                  interval={0}
                  angle={-28}
                  textAnchor="end"
                  tick={{ fontSize: 11 }}
                />
                <YAxis />
                <Tooltip
                  contentStyle={{
                    border: "2px solid #171717",
                    borderRadius: 0,
                  }}
                />
                <Bar dataKey="candidatos" fill="#bdf550" stroke="#171717" />
                <Bar dataKey="aguardando" fill="#facc15" stroke="#171717" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <Empty>Nenhum resultado neste período.</Empty>
        )}
        <div className="chart-note">
          <span className="legend-square lime" />
          Candidatos <span className="legend-square yellow" /> Aguardando
          verificação
        </div>
      </Panel>
      <Panel
        className="report-table-panel"
        title="Execuções em detalhe"
        subtitle="Os números representam detecções e eventos; não animais únicos."
      >
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Análise</th>
                <th>Data</th>
                <th>Fotos</th>
                <th>Detecções no ROI</th>
                <th>Candidatos</th>
                <th>Arquivos</th>
              </tr>
            </thead>
            <tbody>
              {selected.map((a) => (
                <tr key={a.id}>
                  <td>
                    <strong>{a.name}</strong>
                  </td>
                  <td>{date(a.createdAt)}</td>
                  <td>{number(a.frames)}</td>
                  <td>{number(a.summary.detections_after_roi_total)}</td>
                  <td>{a.summary.candidate_events}</td>
                  <td>
                    <a
                      className="text-button"
                      href={`/api/analyses/${a.id}/export/tracks`}
                    >
                      <Download size={14} /> CSV
                    </a>{" "}
                    <a
                      className="text-button"
                      href={`/api/analyses/${a.id}/export/report`}
                    >
                      JSON
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <div className="review-banner neutral">
        <Database size={22} />
        <p>
          Reanálises do mesmo lote são execuções independentes. Os totais podem
          incluir as mesmas capturas várias vezes. A distribuição de saúde não
          está disponível no pipeline atual.
        </p>
      </div>
    </>
  );
}

export function SettingsPage({
  notify,
  onSaved,
}: {
  notify: Notify;
  onSaved: () => void;
}) {
  const settings = useApi<Settings | null>("/settings", null);
  const [directory, setDirectory] = useState<string | null>(null),
    [saving, setSaving] = useState(false);
  async function save() {
    setSaving(true);
    try {
      await api("/settings", {
        method: "PUT",
        body: JSON.stringify({
          datasetRoot: directory ?? settings.data?.datasetRoot,
        }),
      });
      settings.refresh();
      onSaved();
      notify("Pasta das capturas atualizada.");
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <PageHeading
        eyebrow="TUDO NO SEU LUGAR"
        title="Configurações."
        description="Conecte as capturas locais e confira o ambiente de análise."
      />
      {settings.loading ? (
        <Loading />
      ) : settings.error ? (
        <ErrorBox message={settings.error} retry={settings.refresh} />
      ) : (
        settings.data && (
          <div className="settings-grid">
            <Panel
              title="Onde estão as capturas?"
              subtitle="Pasta que contém os lotes granja, granja2, granja3…"
            >
              <div className="settings-content">
                <label className="field">
                  <span>
                    <FolderOpen size={17} /> Pasta principal das sequências
                  </span>
                  <input
                    value={directory ?? settings.data.datasetRoot}
                    onChange={(e) => setDirectory(e.target.value)}
                  />
                </label>
                <p className="small muted">
                  Os caminhos antigos registrados nos relatórios são resolvidos
                  nesta pasta pelo nome do lote e do arquivo. As fotos originais
                  são preservadas.
                </p>
                <button
                  className="button primary"
                  disabled={saving}
                  onClick={save}
                >
                  <Save size={17} />
                  {saving ? "Salvando…" : "Salvar configuração"}
                </button>
              </div>
            </Panel>
            <Panel
              title="Motor de visão computacional"
              subtitle="Execução local · pipeline Python existente"
            >
              <div className="settings-content">
                <div className="system-status">
                  <Cpu size={23} />
                  <div>
                    <strong>Detector YOLO</strong>
                    <p>{settings.data.inference.detector}</p>
                  </div>
                  <Badge
                    tone={settings.data.detectorAvailable ? "lime" : "red"}
                  >
                    {settings.data.detectorAvailable
                      ? "PESO DISPONÍVEL"
                      : "AUSENTE"}
                  </Badge>
                </div>
                <div className="system-status">
                  <Settings2 size={23} />
                  <div>
                    <strong>Ambiente Python</strong>
                    <p className="path-text">{settings.data.python}</p>
                  </div>
                  <Badge tone={settings.data.pythonAvailable ? "lime" : "red"}>
                    {settings.data.pythonAvailable ? "DISPONÍVEL" : "AUSENTE"}
                  </Badge>
                </div>
                <dl className="settings-dl">
                  <div>
                    <dt>Dispositivo da interface</dt>
                    <dd>CPU</dd>
                  </div>
                  <div>
                    <dt>Entrada do detector</dt>
                    <dd>{settings.data.inference.detector_imgsz} px</dd>
                  </div>
                  <div>
                    <dt>Persistência</dt>
                    <dd>SQLite local</dd>
                  </div>
                </dl>
                <p className="small muted path-text">
                  Banco: {settings.data.database}
                </p>
              </div>
            </Panel>
            <Panel
              title="Como interpretar os resultados"
              subtitle="Escopo científico da versão atual"
            >
              <div className="settings-content">
                <ul className="interpret-list">
                  <li>
                    <ScanLine size={18} />
                    <span>
                      O detector localiza aves e calcula a confiança de cada
                      caixa.
                    </span>
                  </li>
                  <li>
                    <Clock3 size={18} />
                    <span>
                      A associação temporal estima imobilidade aparente entre
                      capturas.
                    </span>
                  </li>
                  <li>
                    <TriangleAlert size={18} />
                    <span>
                      Um candidato pede verificação; não confirma doença ou
                      óbito.
                    </span>
                  </li>
                  <li>
                    <Check size={18} />
                    <span>
                      As classes saudável, doente e morta não são executadas
                      nesta integração.
                    </span>
                  </li>
                </ul>
              </div>
            </Panel>
            <Panel
              title="Pronto para a apresentação"
              subtitle="Uma demonstração com os resultados que você já tem"
            >
              <div className="settings-content">
                <p>
                  Selecione uma execução no topo da tela e abra o visualizador.
                  Use a linha do tempo para encontrar um candidato, selecione
                  sua caixa e confira o recorte.
                </p>
                <p>
                  Você pode apresentar os resultados existentes sem executar uma
                  nova inferência. As fotos e os relatórios precisam estar
                  disponíveis neste computador.
                </p>
                <Badge tone="lime">
                  <CircleCheck size={14} /> SEM DADOS SIMULADOS
                </Badge>
              </div>
            </Panel>
          </div>
        )
      )}
    </>
  );
}
