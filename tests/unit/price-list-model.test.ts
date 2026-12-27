import { expect, it } from "vitest";
import {
  priceListInput,
  priceListAccess,
  currentListPrice,
  priceListPrecision,
} from "@/features/products/price-list-model";
import type { WorkspaceContext } from "@/lib/permissions";
const ctx = {
  role: { is_superuser: false },
  modules: ["products"],
  accessLevel: "write",
  permissions: { "products.read": "all", "products.update": "all" },
  fieldPermissions: [],
} as unknown as WorkspaceContext;
it("requires organization-wide product scope and writable visible price fields", () => {
  expect(priceListAccess(ctx)).toEqual({ view: true, edit: true });
  expect(priceListAccess({ ...ctx, permissions: { "products.read": "own", "products.update": "all" } })).toEqual({
    view: false,
    edit: false,
  });
  expect(
    priceListAccess({ ...ctx, fieldPermissions: [{ entity: "product", field: "unit_price", access: "read" }] }),
  ).toEqual({ view: true, edit: false });
});
it("preserves exact decimals and requires confirmed archive", () => {
  const data = new FormData();
  const id = "78fb8f23-5964-4128-b07b-d0f13efa286c";
  data.set("list", id);
  data.set("product", id);
  data.set("intent", "entry");
  data.set("price", "123.450");
  expect(priceListInput(data).p_price).toBe("123.450");
  data.set("intent", "archive");
  expect(() => priceListInput(data)).toThrow();
});

it("loads only the selected item's exact stored list price and respects currency precision", () => {
  const entries = [
    { product_id: "one", price: "123.450" },
    { product_id: "two", price: "0.000" },
    { product_id: "three", price: "0.123" },
  ];
  expect(currentListPrice(entries, "one", "AED")).toBe("123.45");
  expect(currentListPrice(entries, "two", "AED")).toBe("0.00");
  expect(currentListPrice(entries, "three", "KWD")).toBe("0.123");
  expect(currentListPrice(entries, "missing", "AED")).toBe("");
  expect(priceListPrecision("AED")).toBe(2);
  expect(priceListPrecision("OMR")).toBe(3);
});
