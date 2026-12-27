import { z } from "zod";
import { can, canWrite, fieldAccess, scopeOf, type WorkspaceContext } from "@/lib/permissions";

export const productCategoryName = z.string().trim().min(1).max(100);
export function mayCreateProductCategory(ctx: WorkspaceContext) {
  return (
    can(ctx, "products.read") &&
    scopeOf(ctx, "products.read") === "all" &&
    canWrite(ctx, "products.update") &&
    scopeOf(ctx, "products.update") === "all" &&
    fieldAccess(ctx, "product", "category_id") === "edit"
  );
}

export const categoryLifecycleInput = z.discriminatedUnion("operation", [
  z.strictObject({
    id: z.uuid(),
    expected: z.iso.datetime({ offset: true }),
    operation: z.literal("rename"),
    name: productCategoryName,
  }),
  z.strictObject({
    id: z.uuid(),
    expected: z.iso.datetime({ offset: true }),
    operation: z.enum(["archive", "restore"]),
  }),
]);
export const categoryLifecycleResult = z.object({
  status: z.enum(["saved", "invalid", "duplicate", "stale", "in_use", "unavailable"]),
});
export const categoryManagementRows = z
  .array(
    z.object({
      id: z.uuid(),
      name: z.string().min(1),
      archived_at: z.iso.datetime({ offset: true }).nullable(),
      updated_at: z.iso.datetime({ offset: true }),
    }),
  )
  .max(500);
export type CategoryManagementRow = z.infer<typeof categoryManagementRows>[number];
