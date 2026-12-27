import { beforeEach, expect, it, vi } from "vitest";
import { emailQuotationAction } from "@/features/quotations/actions";

const m = vi.hoisted(() => ({
  rpc: vi.fn(),
  claim: vi.fn(),
  track: vi.fn(),
  receipt: vi.fn(),
  insert: vi.fn(),
  send: vi.fn(),
  pdf: vi.fn(),
  render: vi.fn(),
  revalidate: vi.fn(),
}));
vi.mock("next-intl/server", () => ({ getLocale: async () => "en", getTranslations: async () => (key: string) => key }));
vi.mock("next/cache", () => ({ revalidatePath: m.revalidate }));
vi.mock("@/features/quotations/pdf", () => ({ buildQuotationPdf: m.pdf }));
vi.mock("@/lib/email/resend", () => ({ renderTemplate: m.render, sendEmail: m.send }));
vi.mock("@/lib/security/rate-limit", () => ({ rateLimit: async () => true }));
vi.mock("@/lib/auth/session", () => ({
  getAccessSummary: async () => ({ full_name: "QA sender", email: "agent@example.invalid" }),
}));
vi.mock("@/lib/auth/workspace", () => ({
  getWorkspace: async () => ({
    role: { is_superuser: false },
    accessLevel: "write",
    organization: { id: "workspace-qa", name: "QA Workspace" },
    permissions: { "quotations.send": "own" },
    modules: ["quotations"],
    userId: "qa-sender",
  }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: (name: string, args: unknown) =>
      name === "workspace_quotation_email_attempt"
        ? m.claim(name, args)
        : name === "workspace_quotation_email_track"
          ? m.track(name, args)
          : m.rpc(name, args),
    from: () => ({ insert: m.insert }),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc: m.receipt }) }));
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
    unwrap: (result: { data: unknown }) => result.data,
    runAction: async (fn: () => Promise<unknown>) => {
      try {
        return { ok: true, data: await fn() };
      } catch (error) {
        return { ok: false, code: error instanceof ActionError ? error.code : "unknown" };
      }
    },
  };
});
const quote = "60000000-0000-4000-8000-000000000001";
const versionId = "60000000-0000-4000-8000-000000000002";
const request = "60000000-0000-4000-8000-000000000003";
const attempt = "60000000-0000-4000-8000-000000000004";
const draft = {
  request_id: request,
  to: "customer@example.invalid",
  subject: "Quotation",
  message: "QA",
  locale: "en",
  versionId,
  manual: false,
};
const yes = { data: { to: draft.to, versionId, fullName: "QA Customer" }, error: null };
beforeEach(() => {
  vi.resetAllMocks();
  m.pdf.mockResolvedValue({
    buffer: Buffer.from("qa"),
    fileName: "scope.pdf",
    quote: { internal_status: "approved", current_version_id: versionId },
    version: { status: "approved" },
  });
  m.rpc.mockResolvedValue(yes);
  m.claim.mockImplementation(async (_name: string, args: { p_render_hash: string | null }) => ({
    data: args.p_render_hash ? { state: "claimed", attemptId: attempt } : { state: "ready" },
    error: null,
  }));
  m.track.mockResolvedValue({ data: true, error: null });
  m.receipt.mockResolvedValue({ data: true, error: null });
  m.render.mockReturnValue({ text: "QA", html: "QA" });
  m.insert.mockResolvedValue({ error: null });
  m.send.mockResolvedValue({ status: "sent", id: "mock-provider" });
});
it("does not render or call transport without an exact current-scope approval proof", async () => {
  m.rpc.mockResolvedValueOnce({ data: null, error: null });
  expect(await emailQuotationAction(quote, draft)).toMatchObject({ ok: false, code: "recipient_unavailable" });
  expect(m.pdf).not.toHaveBeenCalled();
  expect(m.send).not.toHaveBeenCalled();
});
it("refuses provider call if recipient/version becomes stale during PDF creation", async () => {
  m.rpc.mockResolvedValueOnce(yes).mockResolvedValueOnce({ data: null, error: null });
  expect(await emailQuotationAction(quote, draft)).toMatchObject({ ok: false, code: "recipient_unavailable" });
  expect(m.pdf).toHaveBeenCalledWith(expect.anything(), quote, "en", versionId);
  expect(m.send).not.toHaveBeenCalled();
  expect(m.insert).not.toHaveBeenCalled();
});
it("uses the current verified address and exact rendered PDF, receipt then workflow tracking", async () => {
  expect(await emailQuotationAction(quote, draft)).toMatchObject({ ok: true, data: { reused: false } });
  expect(m.send).toHaveBeenCalledWith(
    expect.objectContaining({ to: draft.to, attachments: [{ filename: "scope.pdf", content: Buffer.from("qa") }] }),
    `quotation-email-${attempt}`,
  );
  expect(m.rpc).toHaveBeenCalledTimes(3);
  expect(m.rpc.mock.invocationCallOrder[2]).toBeLessThan(m.send.mock.invocationCallOrder[0]!);
  expect(m.claim).toHaveBeenNthCalledWith(
    1,
    "workspace_quotation_email_attempt",
    expect.objectContaining({ p_request: request, p_render_hash: null }),
  );
  expect(m.claim).toHaveBeenNthCalledWith(
    2,
    "workspace_quotation_email_attempt",
    expect.objectContaining({ p_render_hash: expect.stringMatching(/^[a-f0-9]{64}$/) }),
  );
  expect(m.receipt).toHaveBeenCalledWith(
    "workspace_quotation_email_receipt",
    expect.objectContaining({
      p_attempt: attempt,
      p_state: "accepted_untracked",
      p_provider_id: "mock-provider",
      p_render_hash: m.claim.mock.calls[1]?.[1].p_render_hash,
    }),
  );
  expect(m.receipt.mock.invocationCallOrder[0]).toBeLessThan(m.track.mock.invocationCallOrder[0]!);
  expect(m.track).toHaveBeenCalledWith(
    "workspace_quotation_email_track",
    expect.objectContaining({
      p_org: "workspace-qa",
      p_quote: quote,
      p_version: versionId,
      p_to: draft.to,
      p_manual: false,
      p_attempt: attempt,
    }),
  );
  expect(m.insert).not.toHaveBeenCalled();
});

it("does not mark a quote sent after uncertain provider failure or retry an unresolved submission", async () => {
  m.send.mockResolvedValueOnce({ status: "failed", error: "simulated timeout" });
  expect(await emailQuotationAction(quote, draft)).toMatchObject({ ok: false, code: "submission_unknown" });
  expect(m.track).not.toHaveBeenCalled();
  expect(m.receipt).toHaveBeenCalledWith(
    "workspace_quotation_email_receipt",
    expect.objectContaining({ p_state: "unknown", p_provider_id: null }),
  );
  m.claim.mockResolvedValueOnce({ data: { state: "unknown" }, error: null });
  expect(await emailQuotationAction(quote, draft)).toMatchObject({ ok: false, code: "submission_unknown" });
  expect(m.send).toHaveBeenCalledTimes(1);
  expect(m.pdf).toHaveBeenCalledTimes(1);
});

it("recovers accepted-but-untracked workflow without another render or dispatch", async () => {
  m.track.mockResolvedValueOnce({ data: false, error: null });
  expect(await emailQuotationAction(quote, draft)).toMatchObject({
    ok: false,
    code: "delivery_accepted_tracking_incomplete",
  });
  m.claim.mockResolvedValueOnce({ data: { state: "accepted_untracked", attemptId: attempt }, error: null });
  expect(await emailQuotationAction(quote, draft)).toMatchObject({ ok: true, data: { reused: true } });
  expect(m.send).toHaveBeenCalledTimes(1);
  expect(m.pdf).toHaveBeenCalledTimes(1);
  expect(m.receipt).toHaveBeenCalledTimes(1);
  expect(m.track).toHaveBeenCalledTimes(2);
  m.claim.mockResolvedValueOnce({ data: { state: "tracked" }, error: null });
  expect(await emailQuotationAction(quote, draft)).toMatchObject({ ok: true, data: { reused: true } });
  expect(m.track).toHaveBeenCalledTimes(2);
});

it("holds provider success with failed receipt persistence; retry cannot dispatch again", async () => {
  m.receipt.mockRejectedValueOnce(new Error("synthetic DB outage"));
  expect(await emailQuotationAction(quote, draft)).toMatchObject({
    ok: false,
    code: "delivery_accepted_tracking_incomplete",
  });
  expect(m.track).not.toHaveBeenCalled();
  m.claim.mockResolvedValueOnce({ data: { state: "unknown" }, error: null });
  expect(await emailQuotationAction(quote, draft)).toMatchObject({ ok: false, code: "submission_unknown" });
  expect(m.send).toHaveBeenCalledTimes(1);
});

it("rejects stale current recipient after claim but before transport", async () => {
  m.rpc
    .mockResolvedValueOnce(yes)
    .mockResolvedValueOnce(yes)
    .mockResolvedValueOnce({ data: { ...yes.data, fullName: "Changed" }, error: null });
  expect(await emailQuotationAction(quote, draft)).toMatchObject({ ok: false, code: "recipient_unavailable" });
  expect(m.send).not.toHaveBeenCalled();
  expect(m.receipt).toHaveBeenCalledWith(
    "workspace_quotation_email_receipt",
    expect.objectContaining({ p_state: "cancelled" }),
  );
});

it("requires the current approved version in PDF and a usable journal before dispatch", async () => {
  m.claim.mockResolvedValueOnce({ data: null, error: { code: "missing" } });
  expect(await emailQuotationAction(quote, draft)).toMatchObject({ ok: false, code: "submission_unavailable" });
  expect(m.pdf).not.toHaveBeenCalled();
  m.pdf.mockResolvedValueOnce({
    buffer: Buffer.from("qa"),
    fileName: "wrong.pdf",
    quote: { current_version_id: quote },
    version: { status: "approved" },
  });
  expect(await emailQuotationAction(quote, draft)).toMatchObject({ ok: false, code: "recipient_unavailable" });
  expect(m.send).not.toHaveBeenCalled();
});

it("records known not-configured without provider acceptance or quote transition", async () => {
  m.send.mockResolvedValueOnce({ status: "not_configured" });
  expect(await emailQuotationAction(quote, draft)).toMatchObject({ ok: false, code: "not_configured" });
  expect(m.receipt).toHaveBeenCalledWith(
    "workspace_quotation_email_receipt",
    expect.objectContaining({ p_state: "not_configured", p_provider_id: null }),
  );
  expect(m.track).not.toHaveBeenCalled();
});
