import { expect, test } from "vitest";
import { normalizeSidebarWidth } from "@/components/layouts/sidebar-width-model";
test("safely bounds and snaps persisted desktop width, leaving old/default layouts alone", () => {
  expect(normalizeSidebarWidth(undefined)).toBeNull();
  expect(normalizeSidebarWidth(null)).toBeNull();
  expect(normalizeSidebarWidth("320")).toBeNull();
  expect(normalizeSidebarWidth(NaN)).toBeNull();
  expect(normalizeSidebarWidth(10)).toBe(240);
  expect(normalizeSidebarWidth(900)).toBe(336);
  expect(normalizeSidebarWidth(279)).toBe(280);
  expect(normalizeSidebarWidth(272)).toBe(272);
});
