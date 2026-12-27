import { z } from "zod";

export const presetKinds = ["leads", "contacts", "companies", "products", "deals", "dashboard", "reports"] as const;
export type PresetKind = (typeof presetKinds)[number];

const choice = { is_default: z.boolean(), is_pinned: z.boolean() };
const option = z.object({ id: z.uuid(), name: z.string() });
export const presetList = z.object({
  can_share: z.boolean(),
  own: z.array(z.object({ id: z.uuid(), name: z.string(), available: z.boolean(), ...choice })).max(10),
  shared: z
    .array(
      z.object({
        id: z.uuid(),
        name: z.string(),
        available: z.boolean(),
        audience: z.enum(["organization", "team", "role"]),
        audience_name: z.string().nullable(),
        settings: z.record(z.string(), z.unknown()).nullable(),
        /** Opens first for its whole audience. Missing until the database supports it. */
        is_standard: z.boolean().default(false),
        ...choice,
      }),
    )
    .max(20),
  teams: z.array(option).nullable(),
  roles: z.array(option).nullable(),
});
export type PresetList = z.infer<typeof presetList>;

const audience = {
  audience: z.enum(["organization", "team", "role"]),
  target: z.uuid().nullable(),
};
export const reportPresetSettings = z.union([
  z.strictObject({ report: z.string().max(40), days: z.number().int() }),
  z.strictObject({ report: z.string().max(40), from: z.iso.date(), to: z.iso.date() }),
]);
export const presetRequest = z.discriminatedUnion("op", [
  z.strictObject({ op: z.enum(["list", "load_default", "clear_default"]) }),
  z.strictObject({
    op: z.enum(["load", "default", "pin", "unpin", "unshare", "set_standard", "clear_standard"]),
    id: z.uuid(),
  }),
  z.strictObject({ op: z.literal("share"), id: z.uuid(), ...audience }),
  z.strictObject({
    op: z.literal("shareReport"),
    name: z.string().trim().min(1).max(40),
    settings: reportPresetSettings,
    ...audience,
  }),
]);
export type PresetRequest = z.infer<typeof presetRequest>;
export type PresetFailure = "unavailable" | "duplicate" | "limit" | "name";

/** Pinned presets for the toolbar, own ones first. */
export function pinnedPresets(list: PresetList | null) {
  return list ? [...list.own, ...list.shared].filter((row) => row.is_pinned && row.available) : [];
}

/** A default opens only on a plain visit, never over filters somebody chose or followed a link to. */
export function shouldOpenDefault(list: PresetList | null, query: string) {
  return (
    !query &&
    Boolean(
      list &&
      ([...list.own, ...list.shared].some((row) => row.is_default && row.available) ||
        list.shared.some((row) => row.is_standard && row.available)),
    )
  );
}
