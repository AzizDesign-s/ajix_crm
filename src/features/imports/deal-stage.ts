type ImportStage = { id: string; name: string; name_ar: string | null; kind: string; required_fields: string[] };
type ImportPipeline = {
  id: string;
  name: string;
  is_default: boolean;
  archived_at?: string | null;
  stages: ImportStage[];
};
export type DealPlace =
  { ok: true; pipeline_id: string; stage_id: string; required: string[] } | { ok: false; reason: "pipeline" | "stage" };

const same = (a: string | null, b: unknown) => Boolean(a) && a!.trim().toLowerCase() === String(b).trim().toLowerCase();
const given = (value: unknown) => value !== undefined && value !== null && String(value).trim() !== "";

/** Finds where an imported deal belongs. Only open stages: won and lost deals go through the normal close steps. */
export function resolveDealPlace(pipelines: ImportPipeline[], pipelineName: unknown, stageName: unknown): DealPlace {
  const active = pipelines.filter((pipeline) => !pipeline.archived_at);
  const named = active.filter((pipeline) => same(pipeline.name, pipelineName));
  // Two pipelines with one name never pick a side.
  const pipeline = given(pipelineName)
    ? named.length === 1
      ? named[0]
      : undefined
    : (active.find((item) => item.is_default) ?? active[0]);
  if (!pipeline) return { ok: false, reason: "pipeline" };
  const open = pipeline.stages.filter((stage) => stage.kind === "open");
  const matches = open.filter((stage) => same(stage.name, stageName) || same(stage.name_ar, stageName));
  const stage = given(stageName) ? (matches.length === 1 ? matches[0] : undefined) : open[0];
  if (!stage) return { ok: false, reason: "stage" };
  return { ok: true, pipeline_id: pipeline.id, stage_id: stage.id, required: stage.required_fields ?? [] };
}

const sources: Record<string, string> = { contact_id: "contact_email", company_id: "company" };
/** Fields the stage asks for that this row leaves empty. */
export function missingStageFields(required: readonly string[], data: Record<string, unknown>) {
  return required.filter((field) => {
    const value = data[sources[field] ?? field];
    return field === "value" ? !(Number(value) > 0) : !given(value);
  });
}
