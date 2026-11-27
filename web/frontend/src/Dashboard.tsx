import { useState } from "react";
import {
  ScanLine,
  Images,
  TriangleAlert,
  Plus,
  Maximize2,
  Clock3,
} from "lucide-react";
import type { Analysis, Detail, Occurrence, Page } from "./types";
import { number, date, time } from "./api";
import { Metric, Panel, Empty } from "./components";
import Viewer from "./Viewer";
import { EvolutionChart } from "./Charts";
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
  const [showEvolution, setShowEvolution] = useState(false);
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
          <h1>Início</h1>
          <p>Análise de {date(analysis.createdAt, true)}.</p>
        </div>
        <button className="button primary" onClick={() => navigate("new")}>
          <Plus size={18} /> Nova análise
        </button>
      </div>
      <FlockContext value={last.flockContext} />
      <div className="metric-grid overview-metrics">
        <Metric
          label="Aves na última foto"
          value={number(last.detections)}
          detail="Na área monitorada"
          icon={ScanLine}
          tone="metric-lime"
        />
        <Metric
          label="Alertas para verificar"
          value={number(pending.length)}
          detail={
            pending.length
              ? "Confira as fotos e verifique no galpão"
              : "Nenhum alerta pendente nesta análise"
          }
          icon={TriangleAlert}
          tone={pending.length ? "metric-alert" : ""}
        />
        <Metric
          label="Fotos analisadas"
          value={number(analysis.frames.length)}
          detail={`${time(analysis.frames[0].timestamp)} a ${time(last.timestamp)}`}
          icon={Images}
        />
      </div>
      <div className="dashboard-main">
        <Panel
          className="monitor-panel"
          title="Fotos da análise"
          subtitle={record?.source || analysis.name}
          action={
            <button className="text-button" onClick={() => navigate("viewer")}>
              Abrir fotos <Maximize2 size={15} />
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
          title="Precisa verificar"
          action={<span className="count-tag">{pending.length}</span>}
        >
          {pending.length ? (
            <div className="attention-list">
              {pending.slice(0, 3).map((event) => (
                <button
                  key={event.id}
                  className="event-preview"
                  onClick={() => openEvent(event)}
                >
                  <img
                    src={event.cropUrl}
                    alt={`Recorte do alerta ${event.track_id}`}
                    loading="lazy"
                  />
                  <div>
                    <h3>Alerta #{event.track_id}</h3>
                    <p>{time(event.timestamp)} · pouca movimentação</p>
                  </div>
                  <Maximize2 size={15} />
                </button>
              ))}
            </div>
          ) : (
            <Empty title="Nenhum alerta pendente">
              {occurrences.length
                ? "As verificações desta análise já foram registradas."
                : "Nenhuma marcação atingiu o tempo de imobilidade configurado."}
            </Empty>
          )}
          <div className="attention-footer">
            <p>
              Um alerta indica pouca movimentação nas fotos. Confira a situação
              no galpão.
            </p>
            <button
              className="button secondary full-width"
              onClick={() => navigate("occurrences")}
            >
              Ver alertas <TriangleAlert size={16} />
            </button>
          </div>
        </Panel>
      </div>
      <details
        className="simple-disclosure overview-chart"
        onToggle={(e) => setShowEvolution(e.currentTarget.open)}
      >
        <summary>Ver evolução das fotos</summary>
        {showEvolution && (
          <div className="disclosure-content">
            <EvolutionChart analysis={analysis} />
            <p className="small muted">
              Contagens por foto; a mesma ave pode aparecer em várias imagens.
            </p>
          </div>
        )}
      </details>
      {!!analysis.summary.frames_with_suppressed_alerts && (
        <div className="review-banner neutral">
          <Clock3 size={19} />
          <p>
            Descanso programado: alertas pausados em{" "}
            {analysis.summary.frames_with_suppressed_alerts} fotos. A contagem
            recomeça após o descanso.
          </p>
        </div>
      )}
    </>
  );
}
