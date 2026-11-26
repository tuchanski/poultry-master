import { useState, useEffect, useRef, useId } from "react";
import {
  Eye,
  EyeOff,
  ZoomIn,
  ZoomOut,
  Maximize,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  ChevronLeft,
  ChevronRight,
  ScanLine,
  Tag,
  Crosshair,
  SlidersHorizontal,
  Move,
  ImageOff,
  Focus,
  X,
  Layers2,
} from "lucide-react";
import { api, number, percent, time } from "./api";
import { Badge, ErrorBox } from "./components";
import type { Detail, Detection, FrameData } from "./types";

export default function Viewer({
  analysis,
  initialFrame,
  onFrameChange,
  compact = false,
}: {
  analysis: Detail;
  initialFrame?: number;
  onFrameChange?: (n: number) => void;
  compact?: boolean;
}) {
  const [index, setIndex] = useState(initialFrame ?? 0);
  const [frameData, setFrameData] = useState<FrameData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [imageError, setImageError] = useState(false);
  const [loadedImage, setLoadedImage] = useState("");
  const [annotations, setAnnotations] = useState(true);
  const [labels, setLabels] = useState(false);
  const [showRoi, setShowRoi] = useState(false);
  const [filter, setFilter] = useState("candidates");
  const [playing, setPlaying] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [selected, setSelected] = useState<Detection | null>(null);
  const [compare, setCompare] = useState(false);
  const [split, setSplit] = useState(50);
  const [full, setFull] = useState(false);
  const [speed, setSpeed] = useState(900);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const clipId = useId().replaceAll(":", "");
  const frame = analysis.frames[index] || analysis.frames[0];
  const { width, height } = analysis.dimensions;

  useEffect(() => {
    setIndex(initialFrame ?? 0);
    setPlaying(false);
    setSelected(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [analysis.id, initialFrame]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setFrameData(null);
    setSelected(null);
    setImageError(false);
    api<FrameData>(`/analyses/${analysis.id}/frames/${index}`, {
      signal: controller.signal,
    })
      .then(setFrameData)
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    onFrameChange?.(index);
    return () => controller.abort();
  }, [analysis.id, index]);
  useEffect(() => {
    if (!playing || loading || loadedImage !== frame.imageUrl) return;
    const timer = setTimeout(
      () =>
        setIndex((i) => {
          if (i >= analysis.frames.length - 1) {
            setPlaying(false);
            return i;
          }
          return i + 1;
        }),
      speed,
    );
    return () => clearTimeout(timer);
  }, [
    playing,
    loading,
    index,
    analysis.frames.length,
    speed,
    loadedImage,
    frame.imageUrl,
  ]);
  useEffect(() => {
    if (!full) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFull(false);
    };
    document.addEventListener("keydown", handler);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handler);
      document.body.style.overflow = previous;
    };
  }, [full]);

  const birds = (frameData?.detections || []).filter(
    (d) =>
      filter === "all" ||
      (filter === "candidates"
        ? d.state === "stationary_candidate"
        : d.state !== "stationary_candidate"),
  );
  function zoomTo(value: number) {
    setZoom(Math.max(1, Math.min(5, value)));
    if (value <= 1) setPan({ x: 0, y: 0 });
  }
  const candidateFrame = analysis.frames.findIndex((f) => f.candidates > 0);
  function go(value: number) {
    setPlaying(false);
    setIndex(Math.max(0, Math.min(analysis.frames.length - 1, value)));
  }

  return (
    <div
      ref={container}
      className={`viewer ${compact ? "viewer-compact" : ""} ${full ? "viewer-fullscreen" : ""}`}
    >
      <div className="viewer-top">
        <div className="viewer-title">
          <ScanLine size={18} />
          <strong>VISÃO DO GALPÃO</strong>
          <Badge tone="lime">SEQUÊNCIA REAL</Badge>
        </div>
        <button
          className="icon-btn light"
          aria-label={full ? "Sair da tela cheia" : "Ampliar visualizador"}
          onClick={() => setFull(!full)}
        >
          {full ? <X size={18} /> : <Maximize size={18} />}
        </button>
      </div>
      <div className="viewer-tools">
        <div className="tool-group">
          <button
            className={`tool ${annotations ? "active" : ""}`}
            title="Ativar ou desativar anotações"
            aria-label="Anotações"
            aria-pressed={annotations}
            onClick={() => setAnnotations(!annotations)}
          >
            {annotations ? <Eye size={16} /> : <EyeOff size={16} />}
            <span>Anotações</span>
          </button>
          <button
            className={`tool ${labels ? "active" : ""}`}
            title="Identificadores das trajetórias"
            aria-label="Exibir identificadores"
            aria-pressed={labels}
            onClick={() => setLabels(!labels)}
          >
            <Tag size={16} />
          </button>
          <button
            className={`tool ${showRoi ? "active" : ""}`}
            title="Mostrar região analisada"
            aria-label="Exibir região de interesse"
            aria-pressed={showRoi}
            onClick={() => setShowRoi(!showRoi)}
          >
            <Crosshair size={16} />
            <span>ROI</span>
          </button>
          <button
            className={`tool ${compare ? "active" : ""}`}
            aria-pressed={compare}
            onClick={() => {
              setCompare(!compare);
              setAnnotations(true);
            }}
          >
            <Layers2 size={16} />
            <span>Comparar</span>
          </button>
        </div>
        <label className="viewer-filter">
          <SlidersHorizontal size={14} />
          <select
            aria-label="Filtrar detecções"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="candidates">Candidatos</option>
            <option value="all">Todas as detecções</option>
            <option value="tracking">Em acompanhamento</option>
          </select>
        </label>
      </div>
      <div
        className={`viewer-body ${selected && !compact ? "with-inspector" : ""}`}
      >
        <div
          className={`image-viewport ${zoom > 1 ? "draggable" : ""}`}
          tabIndex={0}
          aria-label="Imagem da granja. Use as setas do teclado para navegar entre capturas."
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") {
              e.preventDefault();
              go(index + 1);
            }
            if (e.key === "ArrowLeft") {
              e.preventDefault();
              go(index - 1);
            }
            if (e.key === " ") {
              e.preventDefault();
              setPlaying(!playing);
            }
          }}
          onPointerDown={(e) => {
            if (zoom > 1) {
              drag.current = { x: e.clientX, y: e.clientY };
              e.currentTarget.setPointerCapture(e.pointerId);
            }
          }}
          onPointerMove={(e) => {
            if (drag.current) {
              const dx = e.clientX - drag.current.x,
                dy = e.clientY - drag.current.y;
              drag.current = { x: e.clientX, y: e.clientY };
              setPan((p) => ({
                x: Math.max(-width, Math.min(width, p.x + dx)),
                y: Math.max(-height, Math.min(height, p.y + dy)),
              }));
            }
          }}
          onPointerUp={() => {
            drag.current = null;
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
        >
          <div
            className="image-stage"
            style={{
              aspectRatio: `${width}/${height}`,
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            }}
          >
            <img
              key={frame.imageUrl}
              className="farm-image"
              src={frame.imageUrl}
              alt={`Captura ${index + 1} da granja às ${time(frame.timestamp)}`}
              draggable={false}
              onLoad={() => setLoadedImage(frame.imageUrl)}
              onError={() => {
                setImageError(true);
                setPlaying(false);
              }}
            />
            {annotations &&
              frameData?.index === index &&
              loadedImage === frame.imageUrl &&
              !imageError && (
                <svg
                  className="boxes"
                  viewBox={`0 0 ${width} ${height}`}
                  aria-label="Caixas de detecção"
                  role="group"
                >
                  <defs>
                    <clipPath id={clipId}>
                      <rect
                        x="0"
                        y="0"
                        width={compare ? (width * split) / 100 : width}
                        height={height}
                      />
                    </clipPath>
                  </defs>
                  <g clipPath={`url(#${clipId})`}>
                    {birds.map((d) => {
                      const [x1, y1, x2, y2] = d.box,
                        candidate = d.state === "stationary_candidate";
                      const active = selected?.trackId === d.trackId;
                      return (
                        <g
                          key={d.trackId}
                          className="bird-box"
                          role="button"
                          tabIndex={0}
                          aria-label={`Trajetória ${d.trackId}, ${candidate ? "candidato de imobilidade" : "em acompanhamento"}, confiança ${percent(d.confidence)}`}
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => setSelected(d)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setSelected(d);
                            }
                          }}
                        >
                          <rect
                            x={x1}
                            y={y1}
                            width={x2 - x1}
                            height={y2 - y1}
                            fill={
                              active
                                ? "#bdf55033"
                                : candidate
                                  ? "#ef444417"
                                  : "transparent"
                            }
                            stroke={
                              active
                                ? "#bdf550"
                                : candidate
                                  ? "#ff675e"
                                  : "#a8d5fa"
                            }
                            strokeWidth={active ? 3 : candidate ? 2.5 : 1.2}
                            vectorEffect="non-scaling-stroke"
                          />
                          {(labels || active) && (
                            <>
                              <rect
                                x={x1}
                                y={Math.max(0, y1 - 34)}
                                width={Math.min(
                                  width - x1,
                                  Math.max(128, x2 - x1),
                                )}
                                height={34}
                                fill={
                                  active
                                    ? "#bdf550"
                                    : candidate
                                      ? "#ff675e"
                                      : "#a8d5fa"
                                }
                              />
                              <text
                                x={x1 + 8}
                                y={Math.max(25, y1 - 10)}
                                fontSize={22}
                                fontFamily="monospace"
                                fontWeight="bold"
                                fill="#171717"
                              >
                                #{d.trackId} · {Math.round(d.confidence * 100)}%
                              </text>
                            </>
                          )}
                        </g>
                      );
                    })}
                  </g>
                  {showRoi && analysis.roi && (
                    <rect
                      x={analysis.roi[0] * width}
                      y={analysis.roi[1] * height}
                      width={(analysis.roi[2] - analysis.roi[0]) * width}
                      height={(analysis.roi[3] - analysis.roi[1]) * height}
                      fill="#bdf5500a"
                      stroke="#bdf550"
                      strokeWidth={2}
                      strokeDasharray="8 6"
                      vectorEffect="non-scaling-stroke"
                      pointerEvents="none"
                    />
                  )}
                </svg>
              )}
            {compare && (
              <div className="compare-line" style={{ left: `${split}%` }}>
                <span>ANOTADA / ORIGINAL</span>
              </div>
            )}
          </div>
          {imageError && (
            <div className="image-error">
              <ImageOff size={32} />
              <strong>Imagem original não encontrada</strong>
              <p>Confira a pasta de capturas em Configurações.</p>
            </div>
          )}
          <div className="hud hud-left">
            <span className="hud-square" />
            {time(frame.timestamp)}
            <span className="hud-divider" />
            {width} × {height}
          </div>
          <div className="hud hud-bottom">
            <span className="legend-square candidate" />
            {frame.candidates} candidatos
            <span className="hud-divider" />
            <span className="legend-square tracking" />
            {number(frame.detections)} detecções no ROI
          </div>
          {(loading || loadedImage !== frame.imageUrl) && !imageError && (
            <div className="viewer-busy" role="status">
              Carregando quadro…
            </div>
          )}
          {zoom > 1 && (
            <div className="pan-hint">
              <Move size={13} /> Arraste para mover
            </div>
          )}
          {!loading &&
            !error &&
            !imageError &&
            annotations &&
            birds.length === 0 && (
              <div className="no-candidates">
                Nenhum {filter === "candidates" ? "candidato" : "resultado"}{" "}
                neste quadro
                {candidateFrame >= 0 && filter === "candidates" && (
                  <button onClick={() => go(candidateFrame)}>
                    Ir ao primeiro evento
                  </button>
                )}
              </div>
            )}
          <div className="zoom-controls">
            <button
              aria-label="Reduzir zoom"
              disabled={zoom <= 1}
              onClick={() => zoomTo(zoom - 0.5)}
            >
              <ZoomOut size={17} />
            </button>
            <span>{Math.round(zoom * 100)}%</span>
            <button
              aria-label="Aumentar zoom"
              disabled={zoom >= 5}
              onClick={() => zoomTo(zoom + 0.5)}
            >
              <ZoomIn size={17} />
            </button>
            <button
              aria-label="Restaurar enquadramento"
              onClick={() => zoomTo(1)}
            >
              <Focus size={17} />
            </button>
          </div>
        </div>
        {selected && (
          <aside className="bird-inspector">
            <div className="inspector-heading">
              <strong>Trajetória #{selected.trackId}</strong>
              <button
                className="icon-btn"
                onClick={() => setSelected(null)}
                aria-label="Fechar seleção"
              >
                <X size={17} />
              </button>
            </div>
            <img
              src={`/api/analyses/${analysis.id}/frames/${index}/crop/${selected.trackId}`}
              alt={`Recorte da ave na trajetória ${selected.trackId}`}
            />
            <Badge
              tone={selected.state === "stationary_candidate" ? "red" : "blue"}
            >
              {selected.state === "stationary_candidate"
                ? "Imobilidade aparente"
                : "Em acompanhamento"}
            </Badge>
            <dl>
              <div>
                <dt>Confiança do detector</dt>
                <dd>{percent(selected.confidence)}</dd>
              </div>
              <div>
                <dt>Tempo aparente parado</dt>
                <dd>
                  {(selected.stationarySeconds / 60).toLocaleString("pt-BR", {
                    maximumFractionDigits: 1,
                  })}{" "}
                  min
                </dd>
              </div>
              <div>
                <dt>Captura</dt>
                <dd>{time(frame.timestamp)}</dd>
              </div>
            </dl>
            <p className="small muted">
              ID temporário de uma trajetória. A classificação de saúde não é
              executada nesta análise.
            </p>
          </aside>
        )}
      </div>
      {error && <ErrorBox message={error} />}
      {compare && (
        <label className="compare-control">
          Comparar anotações com original
          <input
            aria-label="Divisão entre anotada e original"
            type="range"
            min="0"
            max="100"
            value={split}
            onChange={(e) => setSplit(Number(e.target.value))}
          />
        </label>
      )}
      <div className="timeline">
        <div className="timeline-line">
          <input
            aria-label="Quadro da sequência"
            type="range"
            min="0"
            max={analysis.frames.length - 1}
            value={index}
            onChange={(e) => go(Number(e.target.value))}
          />
          <div className="event-marks">
            {analysis.frames
              .filter(
                (f) =>
                  f.candidates > 0 &&
                  (f.index === 0 ||
                    analysis.frames[f.index - 1].candidates === 0),
              )
              .map((f) => (
                <button
                  key={f.index}
                  style={{
                    left: `${(f.index / Math.max(1, analysis.frames.length - 1)) * 100}%`,
                  }}
                  title={`Evento às ${time(f.timestamp)}`}
                  aria-label={`Ir para evento no quadro ${f.index + 1}`}
                  onClick={() => go(f.index)}
                />
              ))}
          </div>
        </div>
        <div className="playback">
          <span className="sequence-clock">
            {time(analysis.frames[0].timestamp)} <span>—</span>{" "}
            {time(analysis.frames.at(-1)!.timestamp)}
          </span>
          <div className="playback-buttons">
            <button
              className="icon-btn"
              aria-label="Primeiro quadro"
              onClick={() => go(0)}
              disabled={index === 0}
            >
              <SkipBack size={16} />
            </button>
            <button
              className="icon-btn"
              aria-label="Quadro anterior"
              onClick={() => go(index - 1)}
              disabled={index === 0}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              className="play-button"
              aria-label={playing ? "Pausar sequência" : "Reproduzir sequência"}
              onClick={() => {
                if (index === analysis.frames.length - 1) setIndex(0);
                setPlaying(!playing);
              }}
            >
              {playing ? <Pause size={17} /> : <Play size={17} />}
            </button>
            <button
              className="icon-btn"
              aria-label="Próximo quadro"
              onClick={() => go(index + 1)}
              disabled={index === analysis.frames.length - 1}
            >
              <ChevronRight size={18} />
            </button>
            <button
              className="icon-btn"
              aria-label="Último quadro"
              onClick={() => go(analysis.frames.length - 1)}
              disabled={index === analysis.frames.length - 1}
            >
              <SkipForward size={16} />
            </button>
          </div>
          <span className="frame-counter">
            {String(index + 1).padStart(3, "0")}{" "}
            <span>/ {String(analysis.frames.length).padStart(3, "0")}</span>
            <select
              aria-label="Velocidade de reprodução"
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
            >
              <option value={1800}>0,5×</option>
              <option value={900}>1×</option>
              <option value={450}>2×</option>
            </select>
          </span>
        </div>
      </div>
    </div>
  );
}
