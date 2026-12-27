import { expect, it } from "vitest";
import {
  changeNamedWorkspaceViews,
  namedViewLimit,
  namedWorkspaceViewsKey,
  readNamedWorkspaceViews,
  type NamedWorkspaceView,
} from "@/components/data-table/workspace-named-views-model";
import {
  applyWorkspaceListView,
  captureWorkspaceListView,
  workspaceListViewKey,
} from "@/components/data-table/workspace-list-view-model";

const value = captureWorkspaceListView(
  "leads",
  new URLSearchParams("priority=high&owner=123&q=customer"),
  "score",
  "desc",
);
const fixture = (i: number): NamedWorkspaceView => ({ id: "p-" + i, name: "Pipeline " + i, view: value });

it("preserves a different tenant/user/table and legacy/account preference namespace", () => {
  expect(
    new Set(
      ["lead:tenant:alice", "lead:tenant:bob", "lead:other:alice", "product:tenant:alice"].map(namedWorkspaceViewsKey),
    ).size,
  ).toBe(4);
  expect(namedWorkspaceViewsKey("scoped")).not.toBe(workspaceListViewKey("scoped"));
  expect(readNamedWorkspaceViews("leads", null)).toEqual([]);
  expect(readNamedWorkspaceViews("leads", "damaged")).toBeNull();
});

it("retains only allowlisted static fields and never overwrites unrelated navigation state", () => {
  const snapshot = JSON.stringify([
    {
      ...fixture(1),
      view: {
        sort: "owner_id",
        direction: "asc",
        filters: { priority: "high", owner: "private-id", q: "private text" },
      },
    },
  ]);
  const [parsed] = readNamedWorkspaceViews("leads", snapshot) ?? [];
  expect(parsed?.view).toEqual({ sort: null, direction: null, filters: { priority: "high" } });
  const next = applyWorkspaceListView("leads", new URLSearchParams("q=kept&owner=kept&page=7"), parsed!.view);
  expect(Object.fromEntries(next)).toEqual({ q: "kept", priority: "high", page: "1" });
});

it("supports save, rename, duplication and removal without overwriting other entries", () => {
  const initial = [fixture(1)];
  const saved = changeNamedWorkspaceViews("leads", initial, { kind: "save", id: "p-2", name: "المبيعات", view: value });
  expect(saved.rows).toHaveLength(2);
  const renamed = changeNamedWorkspaceViews("leads", saved.rows!, { kind: "rename", id: "p-2", name: "Follow up" });
  expect(renamed.rows?.map(({ name }) => name)).toEqual(["Pipeline 1", "Follow up"]);
  expect(
    changeNamedWorkspaceViews("leads", renamed.rows!, { kind: "rename", id: "p-2", name: " pipeline 1 " }).error,
  ).toBe("duplicate");
  expect(changeNamedWorkspaceViews("leads", renamed.rows!, { kind: "remove", id: "p-2" }).rows).toEqual(initial);
  expect(
    changeNamedWorkspaceViews("leads", initial, { kind: "save", id: "p-2", name: "bad@example.test", view: value })
      .error,
  ).toBe("name");
  expect(
    changeNamedWorkspaceViews(
      "leads",
      Array.from({ length: namedViewLimit }, (_, i) => fixture(i)),
      { kind: "save", id: "p-9", name: "Sixth", view: value },
    ).error,
  ).toBe("limit");
});
