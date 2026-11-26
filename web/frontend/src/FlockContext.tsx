import { Badge } from "./components";
import { date } from "./api";
import type { ReviewContext, FlockContext as Context } from "./types";

export function FlockContext({ value }: { value: Context | null | undefined }) {
  if (!value) return null;
  return (
    <div className="flock-context">
      <strong>{value.name}</strong>
      {value.planned_end_date && (
        <span>
          Finalização prevista:{" "}
          {value.planned_end_date.split("-").reverse().join("/")}
        </span>
      )}
      <span>
        {value.age_days < 0
          ? "Foto anterior ao início"
          : `${value.age_days} dias desde o início do lote`}
      </span>
      <Badge tone={value.cycle_status === "in_cycle" ? "neutral" : "yellow"}>
        {value.cycle_status === "before_start"
          ? "Antes do lote"
          : value.cycle_status === "after_planned_end"
            ? "Após a previsão de finalização"
            : value.age_band === "from_25_days"
              ? "Faixa a partir de 25 dias"
              : "Faixa até 24 dias"}
      </Badge>
      {value.cycle_status !== "in_cycle" && (
        <p>
          Confira se os dados do lote correspondem a estas fotos. Os alertas
          continuam ativos com as regras básicas.
        </p>
      )}
    </div>
  );
}
export const priorityOrder = (context: ReviewContext | null | undefined) =>
  context?.priority === "priority"
    ? 0
    : context?.priority === "context"
      ? 2
      : 1;
export function ReviewContextInfo({
  value,
}: {
  value: ReviewContext | null | undefined;
}) {
  if (!value?.flock_name) return null;
  const explanation =
    value.reason === "stationary_while_group_moves"
      ? "A marcação permaneceu parada enquanto parte relevante do grupo se movimentava."
      : value.reason === "older_lot_collective_inactivity"
        ? "Lote a partir de 25 dias com pouca movimentação coletiva. A ocorrência continua pendente de verificação."
        : value.reason === "outside_lot_dates"
          ? "As fotos estão fora das datas previstas para este lote; a priorização por idade não foi aplicada."
          : value.reason === "insufficient_group_observations"
            ? "Há poucas observações comparáveis do grupo para definir uma prioridade diferente."
            : "O sinal mantém os critérios habituais de verificação.";
  return (
    <div className="review-context">
      <Badge tone={value.priority === "priority" ? "yellow" : "neutral"}>
        {value.priority === "priority"
          ? "Revisão prioritária"
          : value.priority === "context"
            ? "Contexto coletivo"
            : "Revisão padrão"}
      </Badge>
      <p>
        {value.flock_name} ·{" "}
        {value.flock_age_days !== null && value.flock_age_days >= 0
          ? `${value.flock_age_days} dias desde o início`
          : "foto anterior ao início do lote"}
      </p>
      <p>{explanation}</p>
      {value.experimental && (
        <p className="small muted">
          Prioridade experimental avaliada em {date(value.evidence_timestamp)}.
          Não é diagnóstico de saúde.
        </p>
      )}
    </div>
  );
}
