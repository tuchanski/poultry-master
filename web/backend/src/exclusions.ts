import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { ROOT, getSetting } from "./store.js";

const coordinate = z.number().finite().min(0).max(1);
export const exclusionAreasSchema = z
  .object({
    enabled: z.boolean(),
    areas: z
      .array(
        z
          .tuple([coordinate, coordinate, coordinate, coordinate])
          .refine(
            ([x1, y1, x2, y2]) => x1 < x2 && y1 < y2,
            "Marque uma área com largura e altura.",
          ),
      )
      .max(20),
  })
  .strict();
const profileSchema = exclusionAreasSchema.extend({
  source: z.string().min(1).max(2000).refine(path.isAbsolute),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});
export type ExclusionProfile = z.infer<typeof profileSchema>;
export function getExclusionProfiles(): ExclusionProfile[] {
  const config = JSON.parse(
    readFileSync(path.join(ROOT, "config.json"), "utf8"),
  );
  return z
    .array(profileSchema)
    .max(100)
    .refine(
      (profiles) =>
        new Set(profiles.map((p) => path.resolve(p.source))).size ===
        profiles.length,
      "Configuração duplicada para a mesma câmera.",
    )
    .parse(
      JSON.parse(
        getSetting(
          "detectionExclusions",
          JSON.stringify(config.detection_exclusions || []),
        ),
      ),
    );
}
