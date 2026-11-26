import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { ROOT, getSetting } from "./store.js";

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use uma data válida.")
  .refine((value) => {
    const ms = Date.parse(`${value}T12:00:00Z`);
    return (
      Number(value.slice(0, 4)) >= 1 &&
      Number.isFinite(ms) &&
      new Date(ms).toISOString().slice(0, 10) === value
    );
  }, "Data inválida.")
  .nullable();
export const flockProfileSchema = z
  .object({
    enabled: z.boolean(),
    name: z.string().trim().max(100),
    startDate: day,
    plannedEndDate: day,
    contextualReview: z.boolean(),
  })
  .strict()
  .refine(
    (value) =>
      !value.enabled ||
      !!(value.name && value.startDate && value.plannedEndDate),
    "Informe nome, início e previsão de finalização do lote.",
  )
  .refine(
    (value) =>
      !value.startDate ||
      !value.plannedEndDate ||
      value.plannedEndDate > value.startDate,
    "A previsão deve ser posterior ao início do lote.",
  );
export type FlockProfile = z.infer<typeof flockProfileSchema>;
export function getFlockProfile(): FlockProfile {
  const config = JSON.parse(
    readFileSync(path.join(ROOT, "config.json"), "utf8"),
  );
  const fallback = {
    enabled: false,
    name: "",
    startDate: null,
    plannedEndDate: null,
    contextualReview: true,
    ...config.alerting?.flock_profile,
  };
  return flockProfileSchema.parse(
    JSON.parse(getSetting("flockProfile", JSON.stringify(fallback))),
  );
}
