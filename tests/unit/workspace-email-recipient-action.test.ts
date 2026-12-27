import { beforeEach, expect, it, vi } from "vitest";
import { sendCrmEmail } from "@/features/communication/actions";

const m = vi.hoisted(() => ({
  check: vi.fn(),
  claim: vi.fn(),
  finish: vi.fn(),
  send: vi.fn(),
  rate: vi.fn(),
  from: vi.fn(),
  insert: vi.fn(),
  render: vi.fn(),
}));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("@/lib/email/resend", () => ({ sendEmail: m.send, renderTemplate: m.render }));
vi.mock("@/lib/security/rate-limit", () => ({ rateLimit: m.rate }));
vi.mock("@/lib/auth/session", () => ({
  getAccessSummary: async () => ({ full_name: "QA Agent", email: "agent@example.invalid" }),
}));
vi.mock("@/lib/auth/workspace", () => ({
  getWorkspace: async () => ({
    role: { is_superuser: false },
    accessLevel: "write",
    organization: { id: "own", name: "QA Workspace" },
    permissions: { "communication.send": "all" },
    modules: ["communication"],
    userId: "qa-agent",
  }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: (name: string, args: unknown) =>
      name === "workspace_email_attempt_claim" ? m.claim(name, args) : m.check(name, args),
    from: m.from,
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc: m.finish }) }));
vi.mock("@/lib/actions", () => {
  class ActionError extends Error {
    constructor(
      message: string,
      public code: string,
    ) {
      super(message);
    }
  }
  return {
    ActionError,
    parseInput: (schema: { parse: (i: unknown) => unknown }, input: unknown) => schema.parse(input),
    unwrap: (result: { data: unknown; error: unknown }) => result.data,
    runAction: async (fn: () => Promise<unknown>) => {
      try {
        return { ok: true, data: await fn() };
      } catch (error) {
        return { ok: false, code: error instanceof ActionError ? error.code : "unknown" };
      }
    },
  };
});
const id = "50000000-0000-4000-8000-000000000001";
const template = "50000000-0000-4000-8000-000000000002";
const request = "50000000-0000-4000-8000-000000000003";
const attempt = "50000000-0000-4000-8000-000000000004";
const draft = { to: "sender@example.invalid", subject: "Welcome", body: "Body", request_id: request };
const proof = { to: draft.to, firstName: null, lastName: null, fullName: null, company: null };
beforeEach(() => {
  vi.resetAllMocks();
  m.rate.mockResolvedValue(true);
  m.claim.mockResolvedValue({ data: { state: "claimed", attemptId: attempt }, error: null });
  m.finish.mockResolvedValue({ data: true, error: null });
  m.check.mockResolvedValue({ data: proof, error: null });
  m.from.mockReturnValue({ insert: m.insert });
  m.insert.mockResolvedValue({ error: null, data: null });
  m.render.mockImplementation((value: string) => ({ text: value, html: value }));
  m.send.mockResolvedValue({ status: "sent", id: "fake-transport-id" });
});
it("does not call transport for ambiguous, out-of-scope, suppressed or malformed recipient proofs", async () => {
  expect(await sendCrmEmail({ ...draft, lead_id: id, contact_id: id })).toMatchObject({
    ok: false,
    code: "recipient_unavailable",
  });
  expect(await sendCrmEmail({ ...draft, deal_id: id })).toMatchObject({ ok: false, code: "recipient_unavailable" });
  expect(m.check).not.toHaveBeenCalled();
  m.check.mockResolvedValueOnce({ data: null, error: null });
  expect(await sendCrmEmail({ ...draft, lead_id: id })).toMatchObject({ ok: false, code: "recipient_unavailable" });
  m.check.mockResolvedValueOnce({ data: null, error: { code: "permission" } });
  expect(await sendCrmEmail(draft)).toMatchObject({ ok: false, code: "recipient_unavailable" });
  m.check.mockResolvedValueOnce({
    data: { to: "different@example.invalid", firstName: null, lastName: null, fullName: null, company: null },
    error: null,
  });
  expect(await sendCrmEmail({ ...draft, contact_id: id })).toMatchObject({ ok: false, code: "recipient_unavailable" });
  expect(m.send).not.toHaveBeenCalled();
  expect(m.insert).not.toHaveBeenCalled();
});
it("uses a current-workspace proof before the mocked transport, using only verified metadata", async () => {
  m.check.mockResolvedValue({
    data: { to: draft.to, firstName: "Casey", lastName: "Test", fullName: "Casey Test", company: null },
    error: null,
  });
  expect(
    await sendCrmEmail({ ...draft, to: " Sender@EXAMPLE.invalid ", contact_id: id, template_id: template }),
  ).toMatchObject({ ok: true });
  expect(m.check).toHaveBeenCalledWith("workspace_email_recipient_check", {
    p_org: "own",
    p_to: draft.to,
    p_contact: id,
    p_lead: null,
    p_template: template,
  });
  expect(m.check.mock.invocationCallOrder[0]).toBeLessThan(m.send.mock.invocationCallOrder[0]!);
  expect(m.render).toHaveBeenCalledWith(
    draft.subject,
    expect.objectContaining({ first_name: "Casey", full_name: "Casey Test", company: "" }),
  );
  expect(m.send).toHaveBeenCalledWith(expect.objectContaining({ to: draft.to }), `crm-email-${attempt}`);
  expect(m.claim).toHaveBeenCalledWith(
    "workspace_email_attempt_claim",
    expect.objectContaining({ p_org: "own", p_contact: id, p_request: request }),
  );
  expect(m.finish).toHaveBeenCalledWith(
    "workspace_email_attempt_finish",
    expect.objectContaining({
      p_org: "own",
      p_attempt: attempt,
      p_state: "accepted",
      p_provider_id: "fake-transport-id",
    }),
  );
  expect(m.check.mock.invocationCallOrder[1]).toBeLessThan(m.send.mock.invocationCallOrder[0]!);
});
it("retains deliberate unlinked compose with proof and no invented recipient", async () => {
  m.check.mockResolvedValueOnce({
    data: { to: draft.to, firstName: null, lastName: null, fullName: null, company: null },
    error: null,
  });
  expect(await sendCrmEmail(draft)).toMatchObject({ ok: true });
  expect(m.check).toHaveBeenCalledWith(
    "workspace_email_recipient_check",
    expect.objectContaining({ p_contact: null, p_lead: null }),
  );
  expect(m.render).toHaveBeenCalledWith(
    draft.subject,
    expect.objectContaining({ first_name: "", last_name: "", full_name: "" }),
  );
  expect(m.from).not.toHaveBeenCalledWith("activities");
});

it("never retries an unresolved submission after a provider receipt or logging failure", async () => {
  m.finish.mockRejectedValueOnce(new Error("database unavailable"));
  expect(await sendCrmEmail(draft)).toMatchObject({ ok: false, code: "submission_unknown" });
  expect(m.send).toHaveBeenCalledTimes(1);
  m.claim.mockResolvedValueOnce({ data: { state: "unknown" }, error: null });
  expect(await sendCrmEmail(draft)).toMatchObject({ ok: false, code: "submission_unknown" });
  expect(m.send).toHaveBeenCalledTimes(1);
  m.claim.mockResolvedValueOnce({ data: { state: "accepted" }, error: null });
  expect(await sendCrmEmail(draft)).toMatchObject({ ok: true, data: { reused: true } });
  expect(m.send).toHaveBeenCalledTimes(1);
});

it("holds provider error as unknown, without exposing provider error or retrying", async () => {
  m.send.mockResolvedValueOnce({ status: "failed", error: "simulated timeout" });
  expect(await sendCrmEmail(draft)).toMatchObject({ ok: false, code: "submission_unknown" });
  expect(m.finish).toHaveBeenCalledWith(
    "workspace_email_attempt_finish",
    expect.objectContaining({ p_state: "unknown", p_provider_id: null }),
  );
});

it("revalidates recipient rendered fields after claim and cancels before transport on change", async () => {
  m.check.mockResolvedValueOnce({ data: proof, error: null });
  m.check.mockResolvedValueOnce({ data: { ...proof, firstName: "Changed" }, error: null });
  expect(await sendCrmEmail(draft)).toMatchObject({ ok: false, code: "recipient_unavailable" });
  expect(m.send).not.toHaveBeenCalled();
  expect(m.finish).toHaveBeenCalledWith(
    "workspace_email_attempt_finish",
    expect.objectContaining({ p_state: "cancelled" }),
  );
});

it("does not call transport if the DB journal is unavailable or request is conflicting", async () => {
  m.claim.mockResolvedValueOnce({ data: null, error: { code: "missing" } });
  expect(await sendCrmEmail(draft)).toMatchObject({ ok: false, code: "submission_unavailable" });
  m.claim.mockResolvedValueOnce({ data: { state: "conflict" }, error: null });
  expect(await sendCrmEmail(draft)).toMatchObject({ ok: false, code: "submission_conflict" });
  expect(m.send).not.toHaveBeenCalled();
});

it("records known not-configured outcome without claiming receipt", async () => {
  m.send.mockResolvedValueOnce({ status: "not_configured" });
  expect(await sendCrmEmail(draft)).toMatchObject({ ok: false, code: "not_configured" });
  expect(m.finish).toHaveBeenCalledWith(
    "workspace_email_attempt_finish",
    expect.objectContaining({ p_state: "not_configured", p_provider_id: null }),
  );
});
