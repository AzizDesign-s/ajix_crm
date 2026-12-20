import { beforeEach, expect, test, vi } from "vitest";
import { sendEmail } from "@/lib/email/resend";
import { runScheduledWork } from "@/lib/jobs/runner";

const m = vi.hoisted(() => ({
  integrations: { email: true },
  send: vi.fn(),
  rpc: vi.fn(),
  insert: vi.fn(),
  eq: vi.fn(),
  terminal: vi.fn(),
}));
vi.mock("@/config/server-env", () => ({
  integrations: m.integrations,
  serverEnv: { RESEND_API_KEY: "mock-only", EMAIL_FROM: "robot@example.test" },
}));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: m.send };
  },
}));
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: m.rpc,
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: (field: string, value: unknown) => {
          m.eq(table, field, value);
          return query;
        },
        maybeSingle: () => m.terminal(table),
        single: () => m.terminal(table),
        insert: m.insert,
      };
      return query;
    },
  }),
}));

const message = { to: "recipient@example.test", subject: "Local check", text: "Test only" };
const job = {
  id: "mock-job-1",
  type: "email.send",
  organization_id: "workspace-1",
  payload: { organization_id: "workspace-1", template_id: "template-1", entity_type: "lead", entity_id: "lead-1" },
};

beforeEach(() => {
  vi.clearAllMocks();
  m.integrations.email = true;
  m.send.mockResolvedValue({ data: { id: "mock-message" }, error: null });
  m.rpc.mockImplementation(async (rpc: string) => ({ data: rpc === "claim_jobs" ? [job] : null, error: null }));
  m.insert.mockResolvedValue({ error: null });
  m.terminal.mockImplementation(async (table: string) => ({
    data: {
      email_templates: { id: "template-1", is_active: true, subject: "Hello {{name}}", body: "{{organization}}" },
      organizations: { name: "QA only" },
      leads: { email: message.to, full_name: "QA Person" },
    }[table],
  }));
});

test("unconfigured sender and worker never contact Resend", async () => {
  m.integrations.email = false;
  await expect(sendEmail(message)).resolves.toEqual({ status: "not_configured" });
  const result = await runScheduledWork("qa");
  expect(result.jobs).toEqual({ claimed: 1, succeeded: 0, failed: 1, unrecorded: 0 });
  expect(m.send).not.toHaveBeenCalled();
  expect(m.terminal).not.toHaveBeenCalled();
  expect(m.rpc).toHaveBeenCalledWith("complete_job", expect.objectContaining({ p_job_id: job.id, p_ok: false }));
});

test("provider rejection and transport exceptions do not report delivery", async () => {
  m.send.mockResolvedValueOnce({ data: null, error: { message: "Mock rejection" } });
  const result = await runScheduledWork("qa");
  expect(result.jobs).toEqual({ claimed: 1, succeeded: 0, failed: 1, unrecorded: 0 });
  expect(m.insert).toHaveBeenCalledWith(expect.objectContaining({ status: "failed", provider_message_id: null }));
  m.send.mockRejectedValueOnce(new Error("Mock network timeout"));
  await expect(sendEmail(message)).resolves.toEqual({ status: "failed", error: "Email provider unavailable" });
});

test("repeat claims reuse the same provider idempotency key, unlike direct sends", async () => {
  await runScheduledWork("qa");
  await runScheduledWork("qa");
  expect(m.eq).toHaveBeenCalledWith("leads", "organization_id", job.organization_id);
  expect(m.send).toHaveBeenNthCalledWith(1, expect.objectContaining({ to: [message.to] }), {
    idempotencyKey: "ajix-job/" + job.id,
  });
  expect(m.send).toHaveBeenNthCalledWith(2, expect.anything(), { idempotencyKey: "ajix-job/" + job.id });
  expect(m.rpc).toHaveBeenCalledWith("complete_job", { p_job_id: job.id, p_ok: true });
  await sendEmail(message);
  expect(m.send).toHaveBeenLastCalledWith(expect.anything(), undefined);
});
