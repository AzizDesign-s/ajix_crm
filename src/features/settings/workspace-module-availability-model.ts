import { z } from "zod";

const row = z.strictObject({
  key: z.string(),
  name: z.string(),
  name_ar: z.string().nullable(),
  description: z.string().nullable(),
  category: z.enum(["base", "optional"]),
  available: z.boolean(),
  entitled: z.boolean(),
  configured: z.boolean(),
  enabled: z.boolean(),
  missing: z.array(z.string()),
  dependents: z.array(z.string()),
});
export const workspaceModuleAvailability = z.array(row).max(50);
export type WorkspaceModuleAvailability = z.infer<typeof row>;

export function canToggleWorkspaceModule(module: WorkspaceModuleAvailability, writable: boolean) {
  if (!writable) return false;
  return module.configured
    ? module.dependents.length === 0
    : module.available && module.entitled && module.missing.length === 0;
}
