import { describe, expect, it } from "vitest";
import { integrationHealthState } from "@/features/platform/integration-health-model";

const empty = {
  as_of: "2027-01-01T00:00:00+00:00",
  worker: null,
  jobs: { total: 0, queued: 0, due: 0, oldest_due: null, failed: 0, dead: 0, latest_success: null },
  webhooks: { latest_received: null, recent: 0, failed: 0, rejected: 0 },
};

describe("integration health snapshot", () => {
  it("distinguishes an empty snapshot from a fetch or schema error", () => {
    expect(integrationHealthState(empty, false).state).toBe("empty");
    expect(integrationHealthState(empty, true).state).toBe("error");
    expect(integrationHealthState({ ...empty, jobs: { due: -1 } }, false).state).toBe("error");
  });
  it("shows a recorded worker run even with no jobs or webhooks", () => {
    const worker = { last_finished_at: empty.as_of, last_success_at: null, outcome: "degraded" };
    const result = integrationHealthState({ ...empty, worker }, false);
    if (result.state !== "data") throw new Error("Expected worker activity");
    expect(result.snapshot.worker).toEqual(worker);
  });
  it("does not treat an old webhook as current or a recorded job as a heartbeat", () => {
    const result = integrationHealthState(
      {
        ...empty,
        jobs: { ...empty.jobs, total: 1, latest_success: empty.as_of, heartbeat: empty.as_of },
        webhooks: { ...empty.webhooks, latest_received: "2026-12-26T00:00:00Z" },
      },
      false,
    );
    if (result.state !== "data") throw new Error("Expected recorded activity");
    expect(result.snapshot.webhooks.recent).toBe(0);
    expect(result.snapshot.jobs.latest_success).toBe(empty.as_of);
    expect(result.snapshot.jobs).not.toHaveProperty("heartbeat");
  });
});
