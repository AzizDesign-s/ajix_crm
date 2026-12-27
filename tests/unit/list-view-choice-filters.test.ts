import { describe, expect, it } from "vitest";
import { applyWorkspaceListView, captureWorkspaceListView } from "@/components/data-table/workspace-list-view-model";

const id = "718722a0-b720-4a88-b53f-4edc0e5d06f4";
describe("workspace choices in saved views", () => {
  it("keeps the status, source and owner filters and restores them", () => {
    const view = captureWorkspaceListView(
      "leads",
      new URLSearchParams({ status: id, source: id, owner: "me", view: "all", company: id, q: "client" }),
      undefined,
      undefined,
    );
    expect(view.filters).toEqual({ status: id, source: id, owner: "me", view: "all" });
    const next = applyWorkspaceListView("leads", new URLSearchParams("q=kept&owner=unassigned"), view);
    expect(Object.fromEntries(next)).toMatchObject({ q: "kept", owner: "me", status: id, source: id });
  });
  it("keeps only choices that belong to the list", () => {
    const from = (entity: "contacts" | "deals" | "products", input: Record<string, string>) =>
      captureWorkspaceListView(entity, new URLSearchParams(input), undefined, undefined).filters;
    expect(from("contacts", { owner: "unassigned", company: id })).toEqual({});
    expect(from("deals", { pipeline: id, stage: id, owner: id, status: id })).toEqual({
      pipeline: id,
      stage: id,
      owner: id,
    });
    expect(from("products", { category: id, owner: id })).toEqual({ category: id });
    expect(from("products", { category: "' or 1=1" })).toEqual({});
  });
});
