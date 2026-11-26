import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { ROOT, getSetting } from "./store.js";

const clock = z
  .string()
  .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Use horários no formato HH:MM.");
export const restScheduleSchema = z
  .object({
    enabled: z.boolean(),
    timezone: z
      .string()
      .min(1)
      .max(100)
      .regex(
        /^(?:[A-Za-z_]+\/[A-Za-z0-9_+./-]+|UTC)$/,
        "Informe um fuso horário da base IANA.",
      )
      .refine((value) => {
        try {
          new Intl.DateTimeFormat("pt-BR", { timeZone: value });
          return true;
        } catch {
          return false;
        }
      }, "Fuso horário inválido."),
    periods: z
      .array(
        z
          .object({ start: clock, end: clock })
          .strict()
          .refine(
            (period) => period.start !== period.end,
            "O início e o fim do descanso precisam ser diferentes.",
          ),
      )
      .max(8),
  })
  .strict()
  .refine(
    (schedule) => !schedule.enabled || schedule.periods.length > 0,
    "Informe início e fim para ativar o descanso.",
  );
export type RestSchedule = z.infer<typeof restScheduleSchema>;
export function getRestSchedule(): RestSchedule {
  const config = JSON.parse(
    readFileSync(path.join(ROOT, "config.json"), "utf8"),
  );
  const fallback = {
    enabled: false,
    timezone: "America/Sao_Paulo",
    periods: [],
    ...config.alerting?.rest_schedule,
  };
  return restScheduleSchema.parse(
    JSON.parse(getSetting("restSchedule", JSON.stringify(fallback))),
  );
}
