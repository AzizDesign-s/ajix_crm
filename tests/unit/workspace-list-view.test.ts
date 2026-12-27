import { describe, expect, it } from "vitest";
import {
  captureWorkspaceListView,
  readWorkspaceListView,
  applyWorkspaceListView,
  workspaceListViewKey,
} from "@/components/data-table/workspace-list-view-model";

describe("workspace saved view", () => {
  it("stores only allowlisted values, without search, IDs, or record labels", () => {
    const params = new URLSearchParams(
      "q=example&owner=user-id&company=account&view=archived&priority=urgent&status=config-id&source=config-id&category=custom",
    );
    expect(captureWorkspaceListView("leads", params, "created_at", "desc")).toEqual({
      sort: "created_at",
      direction: "desc",
      filters: { view: "archived", priority: "urgent" },
    });
    expect(captureWorkspaceListView("contacts", params, "email", "asc")).toEqual({
      sort: null,
      direction: null,
      filters: {},
    });
    expect(
      captureWorkspaceListView(
        "products",
        new URLSearchParams("type=service&status=active&category=secret"),
        "sku",
        "asc",
      ).filters,
    ).toEqual({ type: "service", status: "active" });
    expect(
      captureWorkspaceListView("companies", new URLSearchParams("size=11-50&segment=custom"), "industry", "asc")
        .filters,
    ).toEqual({ size: "11-50" });
  });

  it("revalidates stored material before applying and preserves live query/private filters", () => {
    const view = readWorkspaceListView(
      "products",
      JSON.stringify({
        sort: "sku",
        direction: "asc",
        filters: { status: "active", type: "invalid", q: "don't store", category: "private" },
      }),
    );
    if (!view) throw Error("Expected a sanitized view");
    const next = applyWorkspaceListView(
      "products",
      new URLSearchParams("q=live&category=manual&status=inactive&type=service&size=25&page=3"),
      view,
    );
    expect(Object.fromEntries(next)).toEqual({
      q: "live",
      status: "active",
      sort: "sku",
      dir: "asc",
      size: "25",
      page: "1",
    });
    expect(readWorkspaceListView("products", "x".repeat(513))).toBeNull();
    expect(readWorkspaceListView("products", '{"sort":"sku","filters":[]}')).toBeNull();
  });

  it("stores distinct keys for separate account, tenant, and directory scopes", () => {
    const scopes = ["leads:one:user-one", "leads:two:user-one", "leads:one:user-two", "products:one:user-one"];
    expect(new Set(scopes.map(workspaceListViewKey)).size).toBe(4);
  });
});
