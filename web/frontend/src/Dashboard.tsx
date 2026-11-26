import {
  ScanLine,
  Images,
  TriangleAlert,
  Plus,
  Maximize2,
  Clock3,
  ShieldCheck,
  Activity,
  Download,
  CircleCheck,
} from "lucide-react";
import type { Analysis, Detail, Occurrence, Page } from "./types";
import { number, date, time } from "./api";
import { Metric, Panel, Badge, Empty } from "./components";
import Viewer from "./Viewer";
import { EvolutionChart, Distribution } from "./Charts";
import { FlockContext, priorityOrder } from "./FlockContext";

interface Props {
  analysis: Detail;
  record?: Analysis;
  occurrences: Occurrence[];
  navigate: (page: Page) => void;
  openEvent: (event: Occurrence) => void;
}
export default function Dashboard({
  analysis,
  record,
  occurrences,
  navigate,
  openEvent,
}: Props) {
  const last = analysis.frames.at(-1)!;
  const pending = occurrences
    .filter((o) => o.status === "pending")
    .sort(
      (a, b) => priorityOrder(a.reviewContext) - priorityOrder(b.reviewContext),
    );
  const eventFrame = analysis.frames.findIndex((f) => f.candidates > 0);
  return (
    <>
      <div className="page-heading secondary-heading">
        <div>
          <h1>Visão geral</h1>
          <p>Resumo da análise selecionada.</p>
        </div>
        <div className="heading-actions">
          <button className="button primary" onClick={() => navigate("new")}>
            <Plus size={18} /> Nova análise
          </button>
          <span className="last-analysis">
            <Clock3 size={14} /> Análise de {date(analysis.createdAt)}
          </span>
        </div>
      </div>
      <FlockContext value={last.flockContext} />
      <div className="metric-grid">
        <Metric
          label="Aves na última foto"
          value={number(last.detections)}
          detail="Aves identificadas na área monitorada"
          icon={ScanLine}
          tone="metric-lime"
        />
        <Metric
          label="Fotos analisadas"
          value={number(analysis.frames.length)}
          detail={`${time(analysis.frames[0].timestamp)} a ${time(last.timestamp)} · horário de São Paulo`}
          icon={Images}
        />
        <Metric
          label="Sinais de imobilidade"
          value={number(analysis.summary.candidate_events)}
          detail={`${pending.length} aguardando verificação humana`}
          icon={TriangleAlert}
          tone={analysis.summary.candidate_events ? "metric-alert" : ""}
          tag="REVISAR"
        />
        <Metric
          label="Tempo observado"
          value={`${Math.round((new Date(last.timestamp).getTime() - new Date(analysis.frames[0].timestamp).getTime()) / 60000)} min`}
          detail="Período entre a primeira e a última foto"
          icon={Clock3}
        />
      </div>
      <div className="dashboard-main">
        <Panel
          className="monitor-panel"
          title="Fotos da análise"
          subtitle={`${record?.source || analysis.name} · câmera fixa · fotos em ordem de horário`}
          action={
            <button className="text-button" onClick={() => navigate("viewer")}>
              Abrir visualizador <Maximize2 size={15} />
            </button>
          }
        >
          <Viewer
            key={analysis.id}
            analysis={analysis}
            initialFrame={eventFrame >= 0 ? eventFrame : 0}
            compact
          />
        </Panel>
        <Panel
          className="attention-panel"
          title="Ocorrências para verificar"
          subtitle="Sinais de imobilidade identificados nas fotos"
          action={<span className="count-tag">{pending.length}</span>}
        >
          <div className="attention-notice">
            <TriangleAlert size={18} />
            <p>
              Confira os sinais de imobilidade antes de registrar uma
              confirmação.
            </p>
          </div>
          {occurrences.length ? (
            <div className="attention-list">
              {[
                ...pending,
                ...occurrences.filter((o) => o.status !== "pending"),
              ]
                .slice(0, 3)
                .map((event) => (
                  <button
                    key={event.id}
                    className="event-preview"
                    onClick={() => openEvent(event)}
                  >
                    <img
                      src={event.cropUrl}
                      alt={`Recorte da registro ${event.track_id}`}
                      loading="lazy"
                    />
                    <div>
                      <Badge
                        tone={
                          event.status === "pending"
                            ? "yellow"
                            : event.status === "confirmed"
                              ? "red"
                              : "lime"
                        }
                      >
                        {event.status === "pending"
                          ? "VERIFICAR"
                          : event.status === "confirmed"
                            ? "CONFIRMADA"
                            : "REVISADA"}
                      </Badge>
                      <h3>Registro #{event.track_id}</h3>
                      <p>{time(event.timestamp)} · imobilidade aparente</p>
                    </div>
                    <Maximize2 size={15} />
                  </button>
                ))}
            </div>
          ) : (
            <Empty title="Sem sinais de imobilidade nesta sequência.">
              Nenhum evento atingiu o tempo configurado.
            </Empty>
          )}
          <div className="attention-footer">
            <p>
              <Clock3 size={15} /> Verificar após:{" "}
              <strong>{analysis.parameters.stationary_minutes} min</strong>
            </p>
            <button
              className="button secondary full-width"
              onClick={() => navigate("occurrences")}
            >
              Central de ocorrências <TriangleAlert size={16} />
            </button>
          </div>
        </Panel>
      </div>
      <div className="dashboard-bottom">
        <Panel
          title="Detecções por foto"
          subtitle="Aves identificadas em cada foto"
          action={<Badge>SEQUÊNCIA ATUAL</Badge>}
        >
          <EvolutionChart analysis={analysis} />
          <div className="chart-note">
            <span className="legend-line" /> Aves na área monitorada{" "}
            <span className="legend-line red" /> Sinais de imobilidade{" "}
            <span className="muted">
              Contagens por imagem; não representam animais únicos.
            </span>
          </div>
        </Panel>
        <Panel
          title="Resumo da última foto"
          subtitle="Aves identificadas e sinais para conferir"
        >
          <Distribution
            tracking={last.tracking}
            candidates={last.candidates}
            resting={last.resting}
          />
          <div className="health-note">
            <ShieldCheck size={18} />
            <p>
              As fotos mostram sinais para conferir. A saúde das aves precisa
              ser avaliada no galpão.
            </p>
          </div>
        </Panel>
      </div>
      {!!analysis.summary.frames_with_suppressed_alerts && (
        <div className="review-banner neutral">
          <Clock3 size={19} />
          <p>
            Em {analysis.summary.frames_with_suppressed_alerts} fotos desta
            análise, os alertas de imobilidade foram pausados por descanso
            programado. A contagem recomeça após o descanso.
          </p>
        </div>
      )}
      <div className="bottom-strip">
        <span>
          <Activity size={16} /> Monitoramento automático por fotos
        </span>
        <span>
          <CircleCheck size={16} /> Resultados reais · inferência local
        </span>
        <a href={`/api/export?analysis=${analysis.id}`}>
          <Download size={15} /> Exportar resumo CSV
        </a>
      </div>
    </>
  );
}
