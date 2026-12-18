import { z } from "zod";

export const releaseModes = ["off", "all", "allowlist"] as const;
export const releaseMode = z.enum(releaseModes);
export const releaseState = z.object({
  mode: releaseMode,
  targets: z.array(z.uuid()).max(50),
  previous_mode: releaseMode.nullable(),
  previous_targets: z.array(z.uuid()).max(50),
  revision: z.number().int().nonnegative(),
  changed_by: z.uuid().nullable(),
  changed_at: z.iso.datetime({ offset: true }).nullable(),
  registry: z.array(z.object({ key: z.string(), is_enabled: z.boolean() })).max(100),
});

export function parseReleaseInput(form: FormData) {
  const rollback = form.get("intent") === "rollback";
  const revision = z
    .string()
    .regex(/^\d{1,10}$/)
    .transform(Number)
    .pipe(z.number().int().min(0).max(2147483647))
    .parse(form.get("revision"));
  const mode = rollback ? "off" : releaseMode.parse(form.get("mode"));
  const confirm = form.get("confirm") === "yes";
  if ((rollback || mode === "all") && !confirm) throw new Error("confirmation required");
  const targets =
    mode === "allowlist"
      ? z
          .array(z.uuid())
          .min(1)
          .max(50)
          .parse([
            ...new Set(
              z
                .string()
                .max(2500)
                .parse(form.get("targets"))
                .trim()
                .toLowerCase()
                .split(/[\s,]+/)
                .filter(Boolean),
            ),
          ])
          .sort()
      : [];
  return { p_revision: revision, p_mode: mode, p_targets: targets, p_rollback: rollback, p_confirm: confirm };
}
