import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Save, Trash2 } from "lucide-react";
import { api, useApi } from "./api";
import { ErrorBox, Loading, Panel } from "./components";
import type { Analysis, Detail, ExclusionProfile } from "./types";

type Area = [number, number, number, number];
type Notify = (message: string, error?: boolean) => void;

export default function ExclusionSettings({ notify }: { notify: Notify }) {
  const analyses = useApi<Analysis[]>("/analyses", []);
  const [selected, setSelected] = useState("");
  return (
    <Panel
      className="exclusion-panel"
      title="Áreas para ignorar"
      subtitle="Evite detecções em textos da câmera e partes de equipamentos."
    >
      <div className="settings-content exclusion-settings">
        <label className="field">
          Foto de referência
          <select
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
          >
            <option value="">Escolha uma análise desta câmera</option>
            {analyses.data.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {a.source}
              </option>
            ))}
          </select>
        </label>
        {analyses.error && (
          <ErrorBox message={analyses.error} retry={analyses.refresh} />
        )}
        <p className="small muted">
          Use uma análise feita a partir de uma pasta de capturas. As áreas
          valem somente para novas análises dessa mesma pasta e enquadramento.
          Fotos enviadas por upload não recebem estas marcações automaticamente.
        </p>
        {selected && (
          <CameraEditor key={selected} id={selected} notify={notify} />
        )}
      </div>
    </Panel>
  );
}

function CameraEditor({ id, notify }: { id: string; notify: Notify }) {
  const detail = useApi<Detail | null>(`/analyses/${id}`, null);
  const saved = useApi<
    (ExclusionProfile & { dimensionsMatch: boolean }) | null
  >(`/analyses/${id}/exclusions`, null);
  const [areas, setAreas] = useState<Area[]>([]),
    [enabled, setEnabled] = useState(false);
  const [draft, setDraft] = useState<Area | null>(null),
    [saving, setSaving] = useState(false);
  const [error, setError] = useState(""),
    [imageReady, setImageReady] = useState(false);
  const [manual, setManual] = useState([0, 0, 5, 5]);
  const anchor = useRef<[number, number] | null>(null);
  useEffect(() => {
    if (saved.data) {
      setAreas(saved.data.dimensionsMatch ? saved.data.areas : []);
      setEnabled(saved.data.dimensionsMatch && saved.data.enabled);
    }
  }, [saved.data]);
  function point(e: PointerEvent<HTMLDivElement>): [number, number] {
    const box = e.currentTarget.getBoundingClientRect();
    return [
      Math.max(
        0,
        Math.min(
          1,
          (e.clientX - box.left - e.currentTarget.clientLeft) /
            e.currentTarget.clientWidth,
        ),
      ),
      Math.max(
        0,
        Math.min(
          1,
          (e.clientY - box.top - e.currentTarget.clientTop) /
            e.currentTarget.clientHeight,
        ),
      ),
    ];
  }
  function add(area: Area) {
    if (area[2] - area[0] < 0.001 || area[3] - area[1] < 0.001) return;
    setAreas((previous) =>
      previous.length < 20 ? [...previous, area] : previous,
    );
  }
  async function save() {
    setSaving(true);
    setError("");
    try {
      await api(`/analyses/${id}/exclusions`, {
        method: "PUT",
        body: JSON.stringify({ enabled, areas }),
      });
      saved.refresh();
      notify("Áreas salvas para novas análises desta câmera.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  if (detail.loading || saved.loading) return <Loading />;
  if (detail.error || saved.error)
    return <ErrorBox message={detail.error || saved.error} />;
  if (!detail.data || !saved.data) return null;
  if (!detail.data.originalsAvailable)
    return (
      <ErrorBox message="A foto original não está disponível. Escolha outra análise ou restaure a pasta das capturas." />
    );
  return (
    <div>
      {!saved.data.dimensionsMatch && (
        <ErrorBox message="As dimensões desta foto são diferentes da configuração salva. Marque novamente as áreas antes de salvar." />
      )}
      <label className="rest-toggle">
        <input
          type="checkbox"
          checked={enabled}
          disabled={saving}
          onChange={(e) => setEnabled(e.target.checked)}
        />{" "}
        Ignorar as áreas marcadas nesta câmera
      </label>
      <p className="small muted">
        Arraste sobre a foto para marcar uma área. Use marcações pequenas: aves
        cujo centro estiver dentro delas também serão ignoradas. Se a câmera
        mudar de posição, remova e marque as áreas novamente.
      </p>
      <div
        className="exclusion-canvas"
        aria-label="Foto para marcar áreas ignoradas"
        onPointerDown={(e) => {
          if (e.button !== 0 || saving || !imageReady || areas.length >= 20)
            return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          anchor.current = point(e);
          setDraft([...anchor.current, ...anchor.current]);
        }}
        onPointerMove={(e) => {
          if (!anchor.current) return;
          const [x, y] = point(e),
            [sx, sy] = anchor.current;
          setDraft([
            Math.min(x, sx),
            Math.min(y, sy),
            Math.max(x, sx),
            Math.max(y, sy),
          ]);
        }}
        onPointerUp={(e) => {
          if (!anchor.current) return;
          const [x, y] = point(e),
            [sx, sy] = anchor.current;
          add([
            Math.min(x, sx),
            Math.min(y, sy),
            Math.max(x, sx),
            Math.max(y, sy),
          ]);
          anchor.current = null;
          setDraft(null);
        }}
        onPointerCancel={() => {
          anchor.current = null;
          setDraft(null);
        }}
      >
        <img
          src={detail.data.frames[0].imageUrl}
          alt="Foto original da câmera"
          draggable={false}
          onLoad={() => setImageReady(true)}
          onError={() => {
            setImageReady(false);
            setError("Não foi possível carregar a foto original.");
          }}
        />
        <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
          {[...areas, ...(draft ? [draft] : [])].map(([x1, y1, x2, y2], i) => (
            <rect key={i} x={x1} y={y1} width={x2 - x1} height={y2 - y1} />
          ))}
        </svg>
        {areas.map(([x, y], i) => (
          <span
            className="exclusion-number"
            key={i}
            style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
          >
            {i + 1}
          </span>
        ))}
      </div>
      <div className="exclusion-list">
        {areas.map((_, i) => (
          <button
            type="button"
            className="button"
            key={i}
            disabled={saving}
            onClick={() =>
              setAreas((previous) => previous.filter((_, index) => index !== i))
            }
          >
            <Trash2 size={15} /> Remover área {i + 1}
          </button>
        ))}
      </div>
      <details>
        <summary>Marcar área pelo teclado</summary>
        <div className="exclusion-measures">
          {["Esquerda (%)", "Topo (%)", "Direita (%)", "Base (%)"].map(
            (label, i) => (
              <label className="field" key={label}>
                {label}
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  value={manual[i]}
                  disabled={saving}
                  onChange={(e) =>
                    setManual((previous) =>
                      previous.map((v, index) =>
                        index === i ? Number(e.target.value) : v,
                      ),
                    )
                  }
                />
              </label>
            ),
          )}
        </div>
        <button
          type="button"
          className="button"
          disabled={
            saving ||
            areas.length >= 20 ||
            manual.some((v) => !Number.isFinite(v) || v < 0 || v > 100) ||
            manual[0] >= manual[2] ||
            manual[1] >= manual[3]
          }
          onClick={() => add(manual.map((v) => v / 100) as Area)}
        >
          Adicionar área
        </button>
      </details>
      <p className="small muted">
        {areas.length} de 20 áreas. As análises e verificações anteriores são
        preservadas. Para atualizar um resultado, analise novamente as capturas.
      </p>
      {error && <ErrorBox message={error} />}
      <button
        type="button"
        className="button primary"
        disabled={saving || !imageReady}
        onClick={save}
      >
        <Save size={17} />
        {saving ? "Salvando…" : "Salvar áreas desta câmera"}
      </button>
    </div>
  );
}
