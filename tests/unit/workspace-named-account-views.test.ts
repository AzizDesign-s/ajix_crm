import { describe, expect, it } from "vitest";
import { namedAccountViewName, readNamedAccountRows } from "@/components/data-table/workspace-named-views-model";

describe("named account list views", () => {
  it("normalizes general labels and rejects identifier-shaped or unsupported names", () => {
    expect(namedAccountViewName("  Active    leads ")).toBe("Active leads");
    expect(namedAccountViewName("عروض الفريق")).toBe("عروض الفريق");
    expect(namedAccountViewName("b08fee19-dcbf-4111-add8-123456789abc")).toBeNull();
    expect(namedAccountViewName("bob@example.com")).toBeNull();
  });
  it("expects metadata-only rows and never accepts filters in account list metadata", () => {
    const row = { id: "b08fee19-dcbf-4111-add8-123456789abc", name: "Current leads", available: false };
    expect(readNamedAccountRows([row])).toEqual([row]);
    expect(readNamedAccountRows([{ ...row, view: { filters: { q: "synthetic client" } } }])).toBeNull();
    expect(readNamedAccountRows([row, row])).toBeNull();
  });
});
