import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { builderScheduleState, scheduleActionInput } from "@/features/reports/workspace-builder-schedule-model";
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc }) }));
vi.mock("@/features/reports/workspace-builder-schedule-controls", () => ({
  BuilderScheduleControls: () => createElement("div", null, "schedule-controls"),
}));
import { WorkspaceBuilderSchedulePanel } from "@/features/reports/workspace-builder-schedule-panel";

const id = "ab5a9f75-ccad-4cab-a52b-a3aaadba6afe";
const state = {
  status: "active",
  frequency: "daily",
  zone: "Asia/Dubai",
  nextAt: "2026-12-24T20:00:00Z",
  expiresAt: "2027-01-24T20:00:00Z",
  history: [{ dueAt: "2026-12-23T20:00:00Z", ranAt: "2026-12-24T02:00:00Z", counts: { open: 3, won: 2, lost: 1 } }],
};
describe("Private saved report schedule", () => {
  it("accepts only bounded count-only history and strict schedule inputs", () => {
    expect(builderScheduleState.safeParse(state).success).toBe(true);
    const [first] = state.history;
    if (!first) throw new Error("Schedule history fixture is empty");
    expect(
      builderScheduleState.safeParse({
        ...state,
        history: [{ ...first, counts: { ...first.counts, value: 15000 } }],
      }).success,
    ).toBe(false);
    expect(
      builderScheduleState.safeParse({ ...state, history: [{ ...first, ranAt: "2026-12-23T19:00:00Z" }] }).success,
    ).toBe(false);
    expect(builderScheduleState.safeParse({ ...state, zone: "Invalid/Zone" }).success).toBe(false);
    expect(builderScheduleState.safeParse({ status: "off", history: state.history }).success).toBe(false);
    expect(scheduleActionInput.safeParse({ definition: id, enable: true, frequency: "hourly" }).success).toBe(false);
    expect(
      scheduleActionInput.safeParse({ definition: id, enable: true, frequency: "daily", organization: "foreign" })
        .success,
    ).toBe(false);
    expect(scheduleActionInput.safeParse({ definition: id, enable: false }).success).toBe(true);
  });
  it("renders actual history, while errors remain generic and never display raw response", async () => {
    rpc.mockResolvedValue({ data: state, error: null });
    const markup = renderToStaticMarkup(
      await WorkspaceBuilderSchedulePanel({ organization: id, definition: id, locale: "en" }),
    );
    expect(rpc).toHaveBeenCalledWith("read_workspace_builder_schedule", { p_org: id, p_definition: id });
    expect(markup).toContain("Actual scheduled runs");
    expect(markup).toContain("2026-12-24T02:00:00Z");
    expect(markup).toContain("Asia/Dubai");
    expect(markup).toContain("schedule-controls");
    rpc.mockResolvedValue({ data: { private: "forged payload" }, error: { message: "secret query" } });
    const failed = renderToStaticMarkup(
      await WorkspaceBuilderSchedulePanel({ organization: id, definition: id, locale: "en" }),
    );
    expect(failed).toContain("The schedule could not be loaded.");
    expect(failed).not.toContain("secret query");
    expect(failed).not.toContain("forged payload");
    expect(failed).not.toContain("schedule-controls");
  });
});
