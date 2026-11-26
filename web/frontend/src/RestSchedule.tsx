import { useEffect, useState, type FormEvent } from "react";
import { Moon, Plus, Save, Trash2, LoaderCircle } from "lucide-react";
import { api } from "./api";
import { Badge, ErrorBox, Panel } from "./components";
import type { RestSchedule as Schedule } from "./types";

const zones = [
  ["America/Sao_Paulo", "Brasília (São Paulo)"],
  ["America/Manaus", "Manaus"],
  ["America/Cuiaba", "Cuiabá"],
  ["America/Rio_Branco", "Rio Branco"],
  ["America/Noronha", "Fernando de Noronha"],
];
export default function RestSchedule({
  value,
  onSaved,
  notify,
}: {
  value: Schedule;
  onSaved: () => void;
  notify: (message: string, error?: boolean) => void;
}) {
  const [enabled, setEnabled] = useState(value.enabled),
    [timezone, setTimezone] = useState(value.timezone);
  const [periods, setPeriods] = useState(
    value.periods.length ? value.periods : [{ start: "23:00", end: "" }],
  );
  const [saving, setSaving] = useState(false),
    [error, setError] = useState("");
  const serialized = JSON.stringify(value);
  useEffect(() => {
    const next: Schedule = JSON.parse(serialized);
    setEnabled(next.enabled);
    setTimezone(next.timezone);
    setPeriods(
      next.periods.length ? next.periods : [{ start: "23:00", end: "" }],
    );
  }, [serialized]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (enabled && periods.some((p) => !p.start || !p.end)) {
      setError(
        "Informe o início e o fim de cada período para ativar o descanso.",
      );
      return;
    }
    if (periods.some((p) => p.start && p.start === p.end)) {
      setError("O início e o fim precisam ser diferentes.");
      return;
    }
    setSaving(true);
    try {
      await api("/settings", {
        method: "PUT",
        body: JSON.stringify({
          restSchedule: {
            enabled,
            timezone,
            periods: periods.filter((p) => p.start && p.end),
          },
        }),
      });
      onSaved();
      notify(
        enabled
          ? "Horário de descanso salvo para as próximas análises."
          : "Pausa de alertas desativada para as próximas análises.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <Panel
      title="Horário de descanso"
      subtitle="Pausa dos alertas de imobilidade nos períodos informados."
    >
      <form className="settings-content rest-form" onSubmit={submit}>
        <fieldset disabled={saving}>
          <div className="rest-status">
            <Moon size={21} />
            <Badge tone={value.enabled ? "blue" : "neutral"}>
              {value.enabled ? "Pausa configurada" : "Pausa desativada"}
            </Badge>
          </div>
          <label className="rest-toggle">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
            />
            <span>Pausar alertas durante o descanso programado</span>
          </label>
          <p className="small muted">
            As fotos continuam sendo analisadas e salvas. Quando esta opção está
            ativada, não são geradas novas ocorrências de imobilidade nos
            períodos informados. A contagem recomeça após o descanso.
          </p>
          <label className="field">
            Fuso horário da granja
            <select
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
            >
              {!zones.some(([id]) => id === timezone) && (
                <option value={timezone}>{timezone}</option>
              )}
              {zones.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <div className="rest-periods">
            {periods.map((period, index) => (
              <div className="rest-period" key={index}>
                <label className="field">
                  Início
                  <input
                    type="time"
                    required={enabled}
                    value={period.start}
                    onChange={(e) =>
                      setPeriods((items) =>
                        items.map((p, i) =>
                          i === index ? { ...p, start: e.target.value } : p,
                        ),
                      )
                    }
                  />
                </label>
                <label className="field">
                  Retorno das atividades
                  <input
                    type="time"
                    required={enabled}
                    value={period.end}
                    onChange={(e) =>
                      setPeriods((items) =>
                        items.map((p, i) =>
                          i === index ? { ...p, end: e.target.value } : p,
                        ),
                      )
                    }
                  />
                </label>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Remover período ${index + 1}`}
                  disabled={periods.length === 1}
                  onClick={() =>
                    setPeriods((items) => items.filter((_, i) => i !== index))
                  }
                >
                  <Trash2 size={18} />
                </button>
              </div>
            ))}
          </div>
          <button
            type="button"
            className="text-button"
            disabled={periods.length >= 8}
            onClick={() =>
              setPeriods((items) => [...items, { start: "", end: "" }])
            }
          >
            <Plus size={16} /> Adicionar período
          </button>
          <p className="small muted">
            O início às 23h é apenas uma sugestão baseada na estimativa
            informada. Confirme os horários do timer antes de ativar. Se o
            retorno for antes do início, o descanso termina no dia seguinte.
          </p>
          <p className="small muted">
            A configuração vale para novas análises. Para aplicar a um resultado
            antigo, analise novamente as fotos; o histórico e as verificações
            existentes são preservados.
          </p>
          {error && <ErrorBox message={error} />}
          <button type="submit" className="button primary">
            {saving ? (
              <LoaderCircle size={17} className="spin" />
            ) : (
              <Save size={17} />
            )}{" "}
            {saving ? "Salvando…" : "Salvar horário de descanso"}
          </button>
        </fieldset>
      </form>
    </Panel>
  );
}
