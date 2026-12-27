import { dashboardWidgetLayout } from "./workspace-widget-layout";

export const dashboardPresetLimit = 5;
export type DashboardLayout = ReturnType<typeof dashboardWidgetLayout>;
export type DashboardPreset = { name: string; layout: DashboardLayout };
export const dashboardPresetKey = (scope: string) => "ajix-dashboard-presets:v1:" + scope;
export function dashboardPresetName(input: unknown) {
  if (typeof input !== "string") return null;
  const name = input.normalize("NFC").trim().replace(/ +/g, " ");
  return name.length <= 40 && /^[\p{L}\p{M}][\p{L}\p{M}\p{N} _-]*$/u.test(name) ? name : null;
}
export function readDashboardPresets(raw: string | null, permitted: readonly string[]): DashboardPreset[] | null {
  if (raw === null) return [];
  if (raw.length > 49152) return null;
  try {
    const input: unknown = JSON.parse(raw);
    if (!Array.isArray(input) || input.length > dashboardPresetLimit) return null;
    const seen = new Set<string>();
    const presets: DashboardPreset[] = [];
    for (const entry of input) {
      if (!entry || typeof entry !== "object") return null;
      const name = dashboardPresetName(entry.name);
      if (
        !name ||
        seen.has(name.toLowerCase()) ||
        !Array.isArray(entry.layout?.order) ||
        !Array.isArray(entry.layout?.hidden)
      )
        return null;
      seen.add(name.toLowerCase());
      presets.push({ name, layout: dashboardWidgetLayout(JSON.stringify(entry.layout), permitted) });
    }
    return presets;
  } catch {
    return null;
  }
}

export function addDashboardPreset(
  presets: DashboardPreset[],
  input: string,
  layout: DashboardLayout,
  permitted: readonly string[],
) {
  const name = dashboardPresetName(input);
  if (!name) return { error: "name" } as const;
  if (presets.some((preset) => preset.name.toLowerCase() === name.toLowerCase()))
    return { error: "duplicate" } as const;
  if (presets.length >= dashboardPresetLimit) return { error: "limit" } as const;
  return { presets: [...presets, { name, layout: dashboardWidgetLayout(JSON.stringify(layout), permitted) }] } as const;
}

export function changeDashboardPreset(
  presets: DashboardPreset[],
  expected: DashboardPreset,
  operation: "rename" | "duplicate" | "delete",
  input: string,
  permitted: readonly string[],
) {
  const index = presets.findIndex((row) => row.name === expected.name);
  if (index < 0 || JSON.stringify(presets[index]?.layout) !== JSON.stringify(expected.layout))
    return { error: "conflict" } as const;
  if (operation === "delete") return { presets: presets.filter((_, i) => i !== index), selected: "" } as const;
  const name = dashboardPresetName(input);
  if (!name) return { error: "name" } as const;
  if (operation === "duplicate") {
    const result = addDashboardPreset(presets, name, expected.layout, permitted);
    return result.presets ? ({ presets: result.presets, selected: name } as const) : ({ error: result.error } as const);
  }
  if (presets.some((preset, i) => i !== index && preset.name.toLowerCase() === name.toLowerCase()))
    return { error: "duplicate" } as const;
  return { presets: presets.map((preset, i) => (i === index ? { ...preset, name } : preset)), selected: name } as const;
}
