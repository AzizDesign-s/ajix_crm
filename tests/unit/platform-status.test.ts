import { describe, expect, it } from "vitest";
import { platformStatusFromSnapshot } from "@/features/platform/platform-status-model";

const now = "2026-12-21T06:00:00Z";
const healthy = {
  as_of: now,
  worker: { last_finished_at: now, last_success_at: now, outcome: "succeeded" },
  jobs: { total: 2, queued: 1, due: 0, oldest_due: null, failed: 0, dead: 0, latest_success: now },
  webhooks: { recent: 2, failed: 0, rejected: 0, latest_received: now },
};

describe("top-bar platform status", () => {
  it("shows operational only with a recent successful worker run and no failures", () => {
    expect(platformStatusFromSnapshot(healthy, false)).toBe("operational");
    expect(platformStatusFromSnapshot({ ...healthy, webhooks: { ...healthy.webhooks, rejected: 1 } }, false)).toBe(
      "operational",
    );
  });
  it("flags failed or dead jobs, failed hooks, and degraded worker runs", () => {
    for (const record of [
      { ...healthy, jobs: { ...healthy.jobs, failed: 1 } },
      { ...healthy, jobs: { ...healthy.jobs, dead: 1 } },
      { ...healthy, webhooks: { ...healthy.webhooks, failed: 1 } },
      { ...healthy, worker: { ...healthy.worker, outcome: "degraded" } },
    ])
      expect(platformStatusFromSnapshot(record, false)).toBe("issues");
  });
  it("does not treat job activity without a worker, or a stale heartbeat, as operational", () => {
    expect(platformStatusFromSnapshot({ ...healthy, worker: null }, false)).toBe("worker_unverified");
    expect(platformStatusFromSnapshot({ ...healthy, as_of: "2026-12-22T12:00:00Z" }, false)).toBe("operational");
    expect(platformStatusFromSnapshot({ ...healthy, as_of: "2026-12-22T12:00:01Z" }, false)).toBe("worker_unverified");
  });
  it("never assumes health when the check failed or returned no activity", () => {
    expect(platformStatusFromSnapshot(healthy, true)).toBe("unknown");
    expect(platformStatusFromSnapshot({}, false)).toBe("unknown");
    expect(
      platformStatusFromSnapshot(
        {
          ...healthy,
          worker: null,
          jobs: { ...healthy.jobs, total: 0, queued: 0, latest_success: null },
          webhooks: { ...healthy.webhooks, recent: 0, latest_received: null },
        },
        false,
      ),
    ).toBe("no_activity");
  });
});
