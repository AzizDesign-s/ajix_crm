import { describe, expect, it } from "vitest";
import { workspaceHelpGuides } from "@/features/support/workspace-help-guides";
import type { WorkspaceContext } from "@/lib/permissions";

const ctx = (modules: string[], permissions: WorkspaceContext["permissions"]) =>
  ({ modules, permissions, role: { is_superuser: false }, accessLevel: "write" }) as WorkspaceContext;

describe("customer help guide visibility", () => {
  it("only offers guides for authorized modules, not internal platform articles", () => {
    const guides = workspaceHelpGuides(ctx(["leads", "deals"], { "leads.read": "own", "deals.read": "team" }));
    expect(guides.map((g) => g.id)).toEqual(["gettingStarted", "leads", "profile", "support"]);
    expect(guides.every((g) => g.href.startsWith("/app"))).toBe(true);
  });
  it("requires pipeline activation as well as deal permission", () => {
    const guides = workspaceHelpGuides(ctx(["deals", "pipelines"], { "deals.read": "team" }));
    expect(guides.some((g) => g.id === "deals")).toBe(true);
    expect(workspaceHelpGuides({ ...ctx([], {}), accessLevel: "none" })).toEqual([]);
  });
});
