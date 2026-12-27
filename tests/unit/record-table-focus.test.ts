import { expect, it } from "vitest";
import { shouldExitTableFocus, tableFocusMode } from "@/components/data-table/record-table-focus-model";

const ordinary = {
  transform: "none",
  perspective: "none",
  filter: "none",
  backdropFilter: "none",
  contain: "none",
  containerType: "normal",
  willChange: "auto",
};
it("only uses viewport mode when position:fixed is actually viewport-relative", () => {
  expect(tableFocusMode([ordinary, ordinary])).toBe("viewport");
  expect(tableFocusMode([{ ...ordinary, transform: "matrix(1,0,0,1,0,0)" }])).toBe("expanded");
  expect(tableFocusMode([{ ...ordinary, contain: "layout paint" }])).toBe("expanded");
  expect(tableFocusMode([{ ...ordinary, backdropFilter: "blur(4px)" }])).toBe("expanded");
  expect(tableFocusMode([{ ...ordinary, containerType: "inline-size" }])).toBe("expanded");
  expect(tableFocusMode([{ ...ordinary, willChange: "transform, opacity" }])).toBe("expanded");
  expect(tableFocusMode([{ ...ordinary, contain: "size" }])).toBe("viewport");
});

it("closes with Escape only when table focus is active and no inner overlay consumed it", () => {
  const escape = { key: "Escape", defaultPrevented: false, isComposing: false };
  expect(shouldExitTableFocus(escape, true)).toBe(true);
  expect(shouldExitTableFocus(escape, false)).toBe(false);
  expect(shouldExitTableFocus({ ...escape, defaultPrevented: true }, true)).toBe(false);
  expect(shouldExitTableFocus({ ...escape, isComposing: true }, true)).toBe(false);
  expect(shouldExitTableFocus({ ...escape, key: "Tab" }, true)).toBe(false);
});
