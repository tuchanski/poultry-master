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
  Save,
  FolderOpen,
  Database,
  X,
  Check,
  Clock3,
  Maximize2,
  Trash2,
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
import type { Analysis, Detail, Occurrence, Settings, User } from "./types";
import {
  api,
  useApi,
  number,
  date,
  statusLabel,
  percent,
  analysisLabel,
} from "./api";
import { Panel, Badge, Empty, Loading, ErrorBox, Metric } from "./components";
import { useModal } from "./useModal";
import { AccountSettings } from "./Auth";
import RestSchedule from "./RestSchedule";
import FlockSettings from "./FlockSettings";
import ExclusionSettings from "./ExclusionSettings";
import { ReviewContextInfo, priorityOrder } from "./FlockContext";

type Notify = (message: string, error?: boolean) => void;
export function History({
  analyses,
  onSelect,
  onSync,
  onDeleted,
  notify,
}: {
  analyses: Analysis[];
  onSelect: (id: string) => void;
  onSync: () => void;
  onDeleted: (ids: string[]) => void;
  notify: Notify;
}) {
  const [search, setSearch] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [filter, setFilter] = useState("all"),
    [syncing, setSyncing] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pendingDelete, setPendingDelete] = useState<Analysis[]>([]);
  const [deleting, setDeleting] = useState(false),
    [deleteError, setDeleteError] = useState("");
  const deleteRef = useModal(pendingDelete.length > 0, () => {
    if (!deleting) setPendingDelete([]);
  });
  useEffect(() => {
    const available = new Set(analyses.map((a) => a.id));
    setSelected(
      (previous) => new Set([...previous].filter((id) => available.has(id))),
    );
  }, [analyses]);
  const filtered = analyses.filter(
    (a) =>
      (analysisLabel(a.name) + " " + a.name)
        .toLowerCase()
        .includes(search.toLowerCase()) &&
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
  function askDelete(items: Analysis[]) {
    setDeleteError("");
    setPendingDelete(items);
  }
  async function remove() {
    setDeleting(true);
    setDeleteError("");
    const ids = pendingDelete.map((a) => a.id);
    try {
      const result =
        ids.length === 1
          ? await api<{ deleted: number }>(
              `/analyses/${encodeURIComponent(ids[0])}`,
              { method: "DELETE" },
            )
          : await api<{ deleted: number }>("/analyses/delete", {
              method: "POST",
              body: JSON.stringify({ ids }),
            });
      setPendingDelete([]);
      setSelected(new Set());
      onDeleted(ids);
      notify(
        result.deleted === 1
          ? "Análise excluída da web."
          : `${result.deleted} análises excluídas da web.`,
      );
    } catch (e) {
      setDeleteError((e as Error).message);
    } finally {
      setDeleting(false);
    }
  }
  return (
    <>
      <PageHeading
        title="Histórico de análises"
        description="Abra uma análise para conferir as fotos e os alertas."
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
            aria-label="Filtrar por sinais de imobilidade"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="all">Todas as análises</option>
            <option value="candidates">Com sinais de imobilidade</option>
            <option value="none">Sem sinais de imobilidade</option>
          </select>
        </label>
        <span className="filter-count">{filtered.length} resultados</span>
      </div>
      {(filtered.length > 0 || selected.size > 0) && (
        <div className="history-selection">
          <label>
            <input
              type="checkbox"
              disabled={filtered.length === 0}
              checked={
                filtered.length > 0 && filtered.every((a) => selected.has(a.id))
              }
              onChange={(e) => {
                const checked = e.target.checked;
                setSelected((previous) => {
                  const next = new Set(previous);
                  filtered.forEach((a) =>
                    checked ? next.add(a.id) : next.delete(a.id),
                  );
                  return next;
                });
              }}
            />{" "}
            Selecionar exibidas ({filtered.length})
          </label>
          {selected.size > 0 && (
            <button
              className="button danger"
              onClick={() =>
                askDelete(analyses.filter((a) => selected.has(a.id)))
              }
            >
              <Trash2 size={16} /> Excluir selecionadas ({selected.size})
            </button>
          )}
        </div>
      )}
      {filtered.length ? (
        <div className="history-grid">
          {filtered.map((a) => (
            <article className="history-card" key={a.id}>
              <button
                className="history-card-main"
                onClick={() => onSelect(a.id)}
                aria-label={`Abrir análise ${analysisLabel(a.name)}`}
              >
                <div className="history-image">
                  <img
                    src={`${a.thumbnail}?thumbnail=1`}
                    alt={`Captura de ${a.source}`}
                    loading="lazy"
                  />
                  <span className="history-open">
                    <Maximize2 size={19} />
                  </span>
                </div>
                <div className="history-body">
                  <span className="eyebrow">
                    {a.source} / {a.frames} FOTOS
                  </span>
                  <h2>{analysisLabel(a.name)}</h2>
                  <p className="muted small">{date(a.createdAt, true)}</p>
                  <div className="history-metrics">
                    <div>
                      <strong>{number(a.frames)}</strong>
                      <span>fotos analisadas</span>
                    </div>
                    <div>
                      <strong>{a.pending}</strong>
                      <span>alertas pendentes</span>
                    </div>
                  </div>
                  <div className="history-foot">
                    <span>
                      Observação de imobilidade: {a.stationaryMinutes} min
                    </span>
                  </div>
                </div>
              </button>
              <div className="history-card-actions">
                <label>
                  <input
                    type="checkbox"
                    checked={selected.has(a.id)}
                    aria-label={`Selecionar análise ${analysisLabel(a.name)}`}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setSelected((previous) => {
                        const next = new Set(previous);
                        checked ? next.add(a.id) : next.delete(a.id);
                        return next;
                      });
                    }}
                  />{" "}
                  Selecionar
                </label>
                <button
                  className="text-button delete-analysis"
                  aria-label={`Excluir análise ${analysisLabel(a.name)}`}
                  onClick={() => askDelete([a])}
                >
                  <Trash2 size={16} /> Excluir
                </button>
              </div>
            </article>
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
        Os alertas indicam pouca movimentação e precisam de verificação no
        galpão.
      </p>
      {pendingDelete.length > 0 && (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (!deleting) setPendingDelete([]);
          }}
        >
          <section
            ref={deleteRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-analysis-title"
            aria-describedby="delete-analysis-description"
            className="modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panel-header">
              <h2 id="delete-analysis-title">
                {pendingDelete.length === 1
                  ? "Excluir análise?"
                  : `Excluir ${pendingDelete.length} análises?`}
              </h2>
              <button
                className="icon-btn"
                disabled={deleting}
                aria-label="Cancelar exclusão"
                onClick={() => setPendingDelete([])}
              >
                <X size={19} />
              </button>
            </div>
            <div className="modal-content">
              {pendingDelete.length === 1 && (
                <p className="delete-analysis-name">
                  <strong>{analysisLabel(pendingDelete[0].name)}</strong>
                </p>
              )}
              {pendingDelete.length > 1 && (
                <ul className="delete-analysis-list">
                  {pendingDelete.map((item) => (
                    <li key={item.id}>
                      {analysisLabel(item.name)} · {date(item.createdAt)}
                    </li>
                  ))}
                </ul>
              )}
              <p id="delete-analysis-description">
                As análises e seus alertas sairão da web e dos relatórios. As
                fotos e os arquivos de resultados continuarão no computador.
              </p>
              <p>
                As análises excluídas não voltarão ao atualizar a página,
                reiniciar o sistema ou importar os resultados locais.
              </p>
              {deleteError && <ErrorBox message={deleteError} />}
              <div className="delete-analysis-actions">
                <button
                  className="button secondary"
                  disabled={deleting}
                  onClick={() => setPendingDelete([])}
                >
                  Cancelar
                </button>
                <button
                  className="button danger"
                  disabled={deleting}
                  onClick={remove}
                >
                  <Trash2 size={17} />
                  {deleting ? "Excluindo…" : "Excluir da web"}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </>
  );
}

export function PageHeading({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="page-heading secondary-heading">
      <div>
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
  const filtered = [...data.data]
    .sort(
      (a, b) => priorityOrder(a.reviewContext) - priorityOrder(b.reviewContext),
    )
    .filter(
      (e) =>
        (status === "all" || e.status === status) &&
        `${e.track_id} ${analysisLabel(e.analysis_name)} ${e.analysis_name}`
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
        title="Alertas"
        description="Confira as fotos e registre a verificação feita no galpão."
      />
      <div className="review-banner">
        <TriangleAlert size={23} />
        <p>
          Pouca movimentação nas fotos pede uma inspeção no galpão. Registre uma
          confirmação somente após a verificação pela equipe.
        </p>
      </div>
      <div className="filter-bar">
        <label className="search-input">
          <Search size={17} />
          <input
            aria-label="Buscar ocorrência"
            placeholder="Buscar registro ou análise…"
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
        <span className="filter-count">{filtered.length} alertas</span>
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
                  alt={`Recorte do alerta ${event.track_id}`}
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
                  aria-label={`Abrir registro ${event.track_id} no visualizador`}
                  onClick={() => openEvent(event)}
                >
                  <Maximize2 size={18} />
                </button>
              </div>
              <div className="occurrence-body">
                <h2>Alerta #{event.track_id}</h2>
                <p className="small muted">
                  {analysisLabel(event.analysis_name)}
                </p>
                <p className="small">
                  <Clock3 size={14} /> {date(event.timestamp, true)}
                </p>
                <div className="occurrence-evidence">
                  <span>
                    Confiança da detecção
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
                <ReviewContextInfo value={event.reviewContext} />
                {event.reviewContext &&
                  event.reviewContext.frame_index !== event.frame_index && (
                    <button
                      className="text-button"
                      onClick={() =>
                        openEvent({
                          ...event,
                          frame_index: event.reviewContext!.frame_index,
                        })
                      }
                    >
                      Ver foto usada na prioridade <Maximize2 size={14} />
                    </button>
                  )}
                <div className="occurrence-actions">
                  <button
                    className="button secondary"
                    onClick={() => openEvent(event)}
                  >
                    Abrir foto <ScanLine size={16} />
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
          <Empty title="Nenhum alerta encontrado">
            Nenhum alerta corresponde aos filtros selecionados.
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
                Verificação · registro #{editing.track_id}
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
    "sinais de imobilidade": a.summary.candidate_events,
    aguardando: a.pending,
  }));
  return (
    <>
      <PageHeading
        title="Relatórios"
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
          label="Detecções acumuladas nas fotos"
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
        subtitle="Sinais de imobilidade do modelo e pendências de verificação humana"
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
                <Bar
                  dataKey="sinais de imobilidade"
                  fill="#bdf550"
                  stroke="#171717"
                />
                <Bar dataKey="aguardando" fill="#facc15" stroke="#171717" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <Empty>Nenhum resultado neste período.</Empty>
        )}
        <div className="chart-note">
          <span className="legend-square lime" />
          Sinais de imobilidade <span className="legend-square yellow" />{" "}
          Aguardando verificação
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
                <th>Detecções nas fotos</th>
                <th>Sinais de imobilidade</th>
                <th>Arquivos</th>
              </tr>
            </thead>
            <tbody>
              {selected.map((a) => (
                <tr key={a.id}>
                  <td>
                    <strong>{analysisLabel(a.name)}</strong>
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
          incluir as mesmas fotos várias vezes. Esses totais não permitem
          concluir a saúde de uma ave. Confira os sinais no galpão.
        </p>
      </div>
    </>
  );
}

export function SettingsPage({
  user,
  notify,
  onSaved,
}: {
  notify: Notify;
  onSaved: () => void;
  user: User;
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
      notify("Pasta das fotos atualizada.");
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <PageHeading
        title="Configurações"
        description="Organize as fotos e ajuste o contexto da granja."
      />
      {settings.loading ? (
        <Loading />
      ) : settings.error ? (
        <ErrorBox message={settings.error} retry={settings.refresh} />
      ) : (
        settings.data && (
          <div className="settings-sections">
            <Panel
              title="Pasta das fotos"
              subtitle="Local onde os grupos de fotos estão organizados."
            >
              <div className="settings-content">
                <label className="field">
                  <span>
                    <FolderOpen size={17} /> Local das fotos
                  </span>
                  <input
                    value={directory ?? settings.data.datasetRoot}
                    onChange={(e) => setDirectory(e.target.value)}
                  />
                </label>
                <button
                  className="button primary"
                  disabled={
                    saving || !(directory ?? settings.data.datasetRoot).trim()
                  }
                  onClick={save}
                >
                  <Save size={17} />
                  {saving ? "Salvando…" : "Salvar pasta"}
                </button>
              </div>
            </Panel>
            <details className="simple-disclosure settings-group">
              <summary>Lote e horário de descanso</summary>
              <div className="disclosure-content settings-grid">
                <FlockSettings
                  value={settings.data.flockProfile}
                  onSaved={settings.refresh}
                  notify={notify}
                />
                <RestSchedule
                  value={settings.data.restSchedule}
                  onSaved={settings.refresh}
                  notify={notify}
                />
              </div>
            </details>
            <details className="simple-disclosure settings-group">
              <summary>Áreas para ignorar nas fotos</summary>
              <div className="disclosure-content">
                <ExclusionSettings notify={notify} />
              </div>
            </details>
            <details className="simple-disclosure settings-group">
              <summary>Minha conta e senha</summary>
              <div className="disclosure-content">
                <AccountSettings user={user} notify={notify} />
              </div>
            </details>
            <details
              className="simple-disclosure settings-group"
              open={
                !settings.data.pythonAvailable ||
                !settings.data.detectorAvailable
              }
            >
              <summary>
                Disponibilidade do sistema
                {(!settings.data.pythonAvailable ||
                  !settings.data.detectorAvailable) &&
                  " · Precisa de atenção"}
              </summary>
              <div className="disclosure-content">
                <p>
                  {settings.data.pythonAvailable &&
                  settings.data.detectorAvailable
                    ? "Os arquivos necessários para a análise estão disponíveis. Os critérios de detecção são aplicados automaticamente."
                    : "Peça ao responsável pela instalação para conferir o Python e os arquivos do detector."}
                </p>
              </div>
            </details>
          </div>
        )
      )}
    </>
  );
}
