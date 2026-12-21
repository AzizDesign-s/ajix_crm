import { Pool } from "pg";
import { expect, it, vi } from "vitest";
import { platformStatusFromSnapshot } from "@/features/platform/platform-status-model";

const adapter = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/config/server-env", () => ({ integrations: { email: false } }));
vi.mock("@/lib/email/resend", () => ({
  renderTemplate: vi.fn(),
  sendEmail: () => {
    throw new Error("Providers are disabled in this test");
  },
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => adapter }));
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }));

const statements: Record<string, string> = {
  run_maintenance: "select public.run_maintenance() as result",
  mark_support_response_escalations: "select public.mark_support_response_escalations($1) as result",
  process_automation: "select public.process_automation($1) as result",
  evaluate_platform_automation_schedule: "select public.evaluate_platform_automation_schedule() as result",
  run_platform_analytics_refresh: "select public.run_platform_analytics_refresh() as result",
  claim_jobs: "select coalesce(jsonb_agg(j), '[]'::jsonb) as result from public.claim_jobs($1, $2) j",
  capture_platform_usage_snapshot: "select public.capture_platform_usage_snapshot() as result",
  record_platform_worker_run: "select public.record_platform_worker_run($1) as result",
};

it.runIf(process.env.AJIX_DISPOSABLE_HEALTH_TEST === "1")(
  "records a real successful maintenance heartbeat and turns the badge operational",
  async () => {
    const url = new URL(process.env.TEST_DATABASE_URL ?? "");
    if (
      !["postgres:", "postgresql:"].includes(url.protocol) ||
      url.hostname !== "127.0.0.1" ||
      !url.port ||
      url.pathname !== "/ajix_disposable" ||
      url.search ||
      url.hash
    ) {
      throw new Error("An isolated AJIX loopback test database is required.");
    }
    const pool = new Pool({ connectionString: url.href, ssl: false, connectionTimeoutMillis: 4000 });
    try {
      const db = await pool.connect();
      try {
        await db.query("begin");
        const actor = (await db.query("select id from auth.users where email='admin@ajix.dev'")).rows[0]?.id;
        expect(actor).toBeTruthy();
        const snapshot = async () => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims', $1, true)", [
            JSON.stringify({ role: "authenticated", sub: actor, aal: "aal2" }),
          ]);
          const { rows } = await db.query("select public.platform_integration_health() as result");
          await db.query("reset role");
          return rows[0].result;
        };
        expect(platformStatusFromSnapshot(await snapshot(), false)).toBe("no_activity");
        await db.query("set local role service_role");
        await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ role: "service_role" })]);
        adapter.rpc.mockImplementation(async (name: string, args?: Record<string, unknown>) => {
          const sql = statements[name];
          if (!sql) throw new Error("Unexpected worker RPC: " + name);
          const values =
            name === "claim_jobs"
              ? [args?.p_worker, args?.p_limit]
              : name === "record_platform_worker_run"
                ? [args?.p_outcome]
                : sql.includes("$1")
                  ? [args?.p_limit]
                  : [];
          const { rows } = await db.query(sql, values);
          return { data: rows[0]?.result, error: null };
        });
        const { runScheduledWork } = await import("@/lib/jobs/runner");
        const result = await runScheduledWork("disposable-health");
        expect(result.jobs).toEqual({ claimed: 0, succeeded: 0, failed: 0, unrecorded: 0 });
        await db.query("reset role");
        const health = await snapshot();
        expect(health.worker).toMatchObject({ outcome: "succeeded" });
        expect(platformStatusFromSnapshot(health, false)).toBe("operational");
      } finally {
        await db.query("rollback").catch(() => {});
        db.release();
      }
    } finally {
      await pool.end();
    }
  },
);
