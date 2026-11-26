import {
  ScanLine,
  Images,
  TriangleAlert,
  Crosshair,
  Plus,
  Maximize2,
  Clock3,
  ShieldCheck,
  Activity,
  Download,
  CircleCheck,
} from "lucide-react";
import type { Analysis, Detail, Occurrence, Page } from "./types";
import { number, percent, date, time } from "./api";
import { Metric, Panel, Badge, Empty } from "./components";
import Viewer from "./Viewer";
import { EvolutionChart, Distribution } from "./Charts";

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
  const pending = occurrences.filter((o) => o.status === "pending");
  const eventFrame = analysis.frames.findIndex((f) => f.candidates > 0);
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            <span /> INTELIGÊNCIA NO CAMPO
          </div>
          <h1>
            Olhos no galpão.
            <br />
            <span>Dados para agir.</span>
          </h1>
          <p>Acompanhe a sequência. Encontre sinais. Verifique com precisão.</p>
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
      <div className="metric-grid">
        <Metric
          label="Detecções no último quadro"
          value={number(last.detections)}
          detail="Aves detectadas na região analisada"
          icon={ScanLine}
          tone="metric-lime"
        />
        <Metric
          label="Capturas processadas"
          value={number(analysis.frames.length)}
          detail={`${time(analysis.frames[0].timestamp)} a ${time(last.timestamp)} · horário de São Paulo`}
          icon={Images}
        />
        <Metric
          label="Candidatos de imobilidade"
          value={number(analysis.summary.candidate_events)}
          detail={`${pending.length} aguardando verificação humana`}
          icon={TriangleAlert}
          tone={analysis.summary.candidate_events ? "metric-alert" : ""}
          tag="REVISAR"
        />
        <Metric
          label="Confiança média do detector"
          value={percent(analysis.averageConfidence)}
          detail="Média das observações dentro do ROI"
          icon={Crosshair}
        />
      </div>
      <div className="dashboard-main">
        <Panel
          className="monitor-panel"
          title="O galpão, quadro a quadro"
          subtitle={`${record?.source || analysis.name} · câmera fixa · ${analysis.parameters.nominal_interval_seconds}s de intervalo nominal`}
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
          title="Atenção no galpão"
          subtitle="Sinais para olhar de perto"
          action={<span className="count-tag">{pending.length}</span>}
        >
          <div className="attention-notice">
            <TriangleAlert size={18} />
            <p>
              Imobilidade é um sinal.
              <br />
              <strong>A confirmação é humana.</strong>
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
                      alt={`Recorte da trajetória ${event.track_id}`}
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
                      <h3>Trajetória #{event.track_id}</h3>
                      <p>{time(event.timestamp)} · imobilidade aparente</p>
                    </div>
                    <Maximize2 size={15} />
                  </button>
                ))}
            </div>
          ) : (
            <Empty title="Sem candidatos nesta sequência.">
              Nenhum evento atingiu o tempo configurado.
            </Empty>
          )}
          <div className="attention-footer">
            <p>
              <Clock3 size={15} /> Limiar desta análise:{" "}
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
          title="O movimento dos números"
          subtitle="Detecções por captura na região de interesse"
          action={<Badge>SEQUÊNCIA ATUAL</Badge>}
        >
          <EvolutionChart analysis={analysis} />
          <div className="chart-note">
            <span className="legend-line" /> Detecções no ROI{" "}
            <span className="legend-line red" /> Candidatos{" "}
            <span className="muted">
              Contagens por imagem; não representam animais únicos.
            </span>
          </div>
        </Panel>
        <Panel
          title="Leitura do último quadro"
          subtitle="Estados das detecções, sem diagnóstico de saúde"
        >
          <Distribution tracking={last.tracking} candidates={last.candidates} />
          <div className="health-note">
            <ShieldCheck size={18} />
            <p>
              Saudáveis, doentes e mortas: <strong>não classificados</strong>{" "}
              pelo pipeline sequencial.
            </p>
          </div>
        </Panel>
      </div>
      <div className="bottom-strip">
        <span>
          <Activity size={16} /> YOLO + associação temporal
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
