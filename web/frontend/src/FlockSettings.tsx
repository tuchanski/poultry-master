import { useEffect, useState, type FormEvent } from "react";
import { CalendarDays, Save, LoaderCircle } from "lucide-react";
import { api } from "./api";
import { Panel, Badge, ErrorBox } from "./components";
import type { FlockProfile } from "./types";

function addDays(value: string, days: number) {
  if (!value) return "";
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}
export default function FlockSettings({
  value,
  onSaved,
  notify,
}: {
  value: FlockProfile;
  onSaved: () => void;
  notify: (message: string, error?: boolean) => void;
}) {
  const [enabled, setEnabled] = useState(value.enabled),
    [name, setName] = useState(value.name),
    [start, setStart] = useState(value.startDate || ""),
    [end, setEnd] = useState(value.plannedEndDate || ""),
    [contextual, setContextual] = useState(value.contextualReview);
  const [endEdited, setEndEdited] = useState(false),
    [saving, setSaving] = useState(false),
    [error, setError] = useState("");
  const serialized = JSON.stringify(value);
  useEffect(() => {
    const next: FlockProfile = JSON.parse(serialized);
    setEnabled(next.enabled);
    setName(next.name);
    setStart(next.startDate || "");
    setEnd(next.plannedEndDate || "");
    setContextual(next.contextualReview);
    setEndEdited(
      !!next.plannedEndDate &&
        next.plannedEndDate !== addDays(next.startDate || "", 40),
    );
  }, [serialized]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await api("/settings", {
        method: "PUT",
        body: JSON.stringify({
          flockProfile: {
            enabled,
            name,
            startDate: start || null,
            plannedEndDate: end || null,
            contextualReview: contextual,
          },
        }),
      });
      onSaved();
      notify("Dados do lote salvos para as próximas análises.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  const length =
    start && end
      ? Math.round(
          (Date.parse(`${end}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)) /
            86400000,
        )
      : null;
  return (
    <Panel
      title="Dados do lote"
      subtitle="Início, previsão de finalização e contexto de idade das fotos."
    >
      <form className="settings-content rest-form" onSubmit={submit}>
        <fieldset disabled={saving}>
          <div className="rest-status">
            <CalendarDays size={21} />
            <Badge tone={value.enabled ? "lime" : "neutral"}>
              {value.enabled ? "Lote configurado" : "Sem lote ativo"}
            </Badge>
          </div>
          <label className="rest-toggle">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
            />
            <span>Usar os dados deste lote nas novas análises</span>
          </label>
          <label className="field">
            Nome do lote
            <input
              required={enabled}
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Lote do galpão 1"
            />
          </label>
          <label className="field">
            Data de início / alojamento
            <input
              type="date"
              required={enabled}
              value={start}
              onChange={(e) => {
                setStart(e.target.value);
                if (!endEdited) setEnd(addDays(e.target.value, 40));
              }}
            />
          </label>
          <label className="field">
            Previsão de finalização
            <input
              type="date"
              required={enabled}
              min={start ? addDays(start, 1) : undefined}
              value={end}
              onChange={(e) => {
                setEndEdited(true);
                setEnd(e.target.value);
              }}
            />
            <small>
              A sugestão inicial é de 40 dias após o início. Ajuste conforme o
              planejamento real da granja.
            </small>
          </label>
          {length !== null && length > 0 && (
            <p className="small muted">
              Ciclo previsto: {length} dias. A data de início é o dia zero da
              contagem.
            </p>
          )}
          <label className="rest-toggle">
            <input
              type="checkbox"
              checked={contextual}
              onChange={(e) => setContextual(e.target.checked)}
            />
            <span>
              Priorizar a revisão usando idade e movimentação do grupo
              (experimental)
            </span>
          </label>
          <p className="small muted">
            Uma ave parada enquanto as demais se movimentam ganha prioridade. A
            partir de 25 dias, a pouca movimentação coletiva é indicada como
            contexto de revisão. Nenhuma ocorrência é apagada ou confirmada como
            normal por causa da idade.
          </p>
          <p className="small muted">
            A idade é calculada pelo dia em que cada foto foi tirada. A previsão
            de finalização não encerra o monitoramento. Novos dados do lote não
            alteram resultados antigos.
          </p>
          {error && <ErrorBox message={error} />}
          <button className="button primary" type="submit">
            {saving ? (
              <LoaderCircle size={17} className="spin" />
            ) : (
              <Save size={17} />
            )}{" "}
            {saving ? "Salvando…" : "Salvar dados do lote"}
          </button>
        </fieldset>
      </form>
    </Panel>
  );
}
