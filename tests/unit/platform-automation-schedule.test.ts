import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/config/server-env", () => ({ integrations: {} }));
vi.mock("@/lib/email/resend", () => ({ renderTemplate: vi.fn(), sendEmail: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc }) }));

import { runScheduledWork } from "@/lib/jobs/runner";
import { sendEmail } from "@/lib/email/resend";

describe("platform deadline evaluation in maintenance worker", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each(["paused", "recorded", "already_recorded"])("reports %s without enqueueing or sending", async (status) => {
    rpc.mockImplementation(async (name: string) => ({
      data:
        name === "evaluate_platform_automation_schedule"
          ? status
          : name === "claim_jobs" || name === "release_expired_support_document_uploads"
            ? []
            : null,
      error: null,
    }));
    expect((await runScheduledWork("test")).platformAutomation).toBe(status);
    expect(rpc.mock.calls.filter(([name]) => name === "evaluate_platform_automation_schedule")).toHaveLength(1);
    expect(sendEmail).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledWith("release_expired_support_document_uploads", { p_limit: 20 });
    expect(rpc).toHaveBeenCalledWith("record_platform_worker_run", { p_outcome: "succeeded" });
  });

  it("reports an unavailable evaluation without leaking backend errors or interrupting ordinary jobs", async () => {
    rpc.mockImplementation(async (name: string) => ({
      data: name === "claim_jobs" || name === "release_expired_support_document_uploads" ? [] : null,
      error: name === "evaluate_platform_automation_schedule" ? { message: "internal detail" } : null,
    }));
    const result = await runScheduledWork("test");
    expect(result.platformAutomation).toEqual({ error: "Evaluation unavailable" });
    expect(result.jobs).toMatchObject({ claimed: 0 });
    expect(rpc).toHaveBeenCalledWith("record_platform_worker_run", { p_outcome: "degraded" });
  });
  it("reports a cleanup failure independently without interrupting queue processing", async () => {
    rpc.mockImplementation(async (name: string) => ({
      data: name === "claim_jobs" ? [] : name === "evaluate_platform_automation_schedule" ? "recorded" : null,
      error:
        name === "release_expired_support_document_uploads" ? { message: "private Storage backend details" } : null,
    }));
    const result = await runScheduledWork("test");
    expect(result.supportDocuments).toEqual({ error: "Support attachment cleanup unavailable" });
    expect(result.platformAutomation).toBe("recorded");
    expect(result.jobs).toMatchObject({ claimed: 0 });
    expect(sendEmail).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledWith("record_platform_worker_run", { p_outcome: "degraded" });
  });
});
