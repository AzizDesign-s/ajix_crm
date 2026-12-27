import { describe, expect, it } from "vitest";
import type { NavGroup } from "@/config/navigation";
import { workspaceParentRoute } from "@/components/layouts/workspace-shell-controls-model";

const group: NavGroup = {
  key: "sales",
  labelKey: "sales",
  items: [
    { key: "dashboard", labelKey: "dashboard", href: "/app", icon: "dashboard" },
    { key: "leads", labelKey: "leads", href: "/app/leads", icon: "leads" },
    { key: "team", labelKey: "team", href: "/app/settings/team", icon: "team" },
    { key: "settings", labelKey: "settings", href: "/app/settings", icon: "settings" },
  ],
};
describe("workspace return destination", () => {
  it("selects the deepest currently available parent module", () => {
    expect(workspaceParentRoute("/app/leads/record-id/edit", [group])?.key).toBe("leads");
    expect(workspaceParentRoute("/app/settings/team/employee", [group])?.key).toBe("team");
  });
  it("does not invent a destination for restricted, exact or unrelated routes", () => {
    expect(workspaceParentRoute("/app/leads", [group])).toBeUndefined();
    expect(workspaceParentRoute("/app/leads-archive/record", [group])).toBeUndefined();
    expect(workspaceParentRoute("/admin/leads/record", [group])).toBeUndefined();
    expect(
      workspaceParentRoute("/app/leads/record", [{ ...group, items: group.items.filter((x) => x.key !== "leads") }]),
    ).toBeUndefined();
  });
});
