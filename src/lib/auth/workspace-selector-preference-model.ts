import { z } from "zod";
import type { WorkspaceChoice } from "./workspace-selector";
const schema = z.strictObject({ default_org: z.uuid().nullable(), recent: z.array(z.uuid()).max(5) });
export type WorkspaceSelectorPreference = z.infer<typeof schema>;
export const emptySelectorPreference: WorkspaceSelectorPreference = { default_org: null, recent: [] };
export function selectorPreference(raw: unknown, allowed: readonly { id: string }[]): WorkspaceSelectorPreference {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return emptySelectorPreference;
  const ids = new Set(allowed.map((o) => o.id));
  return {
    default_org: parsed.data.default_org && ids.has(parsed.data.default_org) ? parsed.data.default_org : null,
    recent: [...new Set(parsed.data.recent.filter((id) => ids.has(id)))],
  };
}
export function chooseWorkspace<T extends { id: string; access_level: unknown }>(
  orgs: readonly T[],
  cookie: string | undefined,
  preferences: WorkspaceSelectorPreference,
) {
  const allowed = orgs.filter((o) => o.access_level === "read" || o.access_level === "write");
  const ids = [cookie, preferences.default_org, ...preferences.recent];
  return ids.flatMap((id) => allowed.filter((o) => o.id === id))[0] ?? allowed[0] ?? orgs[0];
}
export type SelectorChoice = WorkspaceChoice & { logoUrl?: string | null; isDefault: boolean; isRecent: boolean };
export function orderedSelectorChoices(
  choices: readonly WorkspaceChoice[],
  preference: WorkspaceSelectorPreference,
  logos: ReadonlyMap<string, string>,
): SelectorChoice[] {
  const p = selectorPreference(preference, choices);
  const ordered = [...new Set([...(p.default_org ? [p.default_org] : []), ...p.recent, ...choices.map((x) => x.id)])];
  const lookup = new Map(choices.map((x) => [x.id, x]));
  return ordered.flatMap((id) => {
    const choice = lookup.get(id);
    return choice
      ? [
          {
            ...choice,
            logoUrl: logos.get(id) ?? null,
            isDefault: id === p.default_org,
            isRecent: p.recent.includes(id),
          },
        ]
      : [];
  });
}
