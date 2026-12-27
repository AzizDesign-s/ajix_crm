import { expect, it } from "vitest";
import {
  productCategoryName,
  mayCreateProductCategory,
  categoryLifecycleInput,
  categoryManagementRows,
} from "@/features/products/category-model";
import type { WorkspaceContext } from "@/lib/permissions";
const ctx = {
  role: { is_superuser: false },
  modules: ["products"],
  accessLevel: "write",
  permissions: { "products.read": "all", "products.update": "all" },
  fieldPermissions: [],
} as unknown as WorkspaceContext;

it("normalizes a category name and requires a nonempty bounded name", () => {
  expect(productCategoryName.parse("  Design Services  ")).toBe("Design Services");
  expect(productCategoryName.safeParse("   ").success).toBe(false);
  expect(productCategoryName.safeParse("x".repeat(101)).success).toBe(false);
});
it("allows organization-wide writable catalog category management", () => {
  expect(mayCreateProductCategory(ctx)).toBe(true);
  expect(mayCreateProductCategory({ ...ctx, permissions: { "products.read": "all", "products.update": "own" } })).toBe(
    false,
  );
  expect(
    mayCreateProductCategory({
      ...ctx,
      fieldPermissions: [{ entity: "product", field: "category_id", access: "read" }],
    }),
  ).toBe(false);
});

it("validates strict category lifecycle requests and bounds management reads", () => {
  const id = "4be4aff0-b611-454c-a407-2178c47a842e";
  const expected = "2026-12-26T06:00:00.000Z";
  expect(categoryLifecycleInput.parse({ id, expected, operation: "rename", name: "  Design  " })).toMatchObject({
    name: "Design",
  });
  expect(categoryLifecycleInput.safeParse({ id, expected, operation: "archive", name: "ignored" }).success).toBe(false);
  expect(categoryLifecycleInput.safeParse({ id, expected: "invalid", operation: "restore" }).success).toBe(false);
  expect(
    categoryManagementRows.safeParse(Array(501).fill({ id, name: "Category", updated_at: expected, archived_at: null }))
      .success,
  ).toBe(false);
});
