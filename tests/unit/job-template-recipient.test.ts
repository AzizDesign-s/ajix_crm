import { beforeEach, describe, expect, it, vi } from "vitest";
const send = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/features/support/ticket-document-ingress", () => ({ cleanupExpiredSupportDocuments: vi.fn() }));
vi.mock("@/config/server-env", () => ({ integrations: { email: true } }));
vi.mock("@/lib/email/resend", () => ({
  sendEmail: send,
  renderTemplate: (text: string) => ({ text }),
}));
import { sendTemplateEmail } from "@/lib/jobs/runner";

function mockAdmin(changes: Record<string, unknown> = {}, lead = false, permitted = true) {
  const tables: Record<string, Record<string, unknown>> = {
    organizations: { id: "org", name: "Synthetic QA" },
    email_templates: { id: "tpl", organization_id: "org", is_active: true, subject: "QA", body: "Synthetic" },
    deals: { id: "row", organization_id: "org", deleted_at: null, contact_id: "contact" },
    contacts: {
      id: "contact",
      organization_id: "org",
      deleted_at: null,
      do_not_contact: false,
      email: "qa@example.invalid",
      full_name: "Synthetic",
      ...(!lead ? changes : {}),
    },
    leads: {
      id: "row",
      organization_id: "org",
      deleted_at: null,
      archived_at: null,
      converted_at: null,
      email: "qa@example.invalid",
      full_name: "Synthetic",
      ...(lead ? changes : {}),
    },
  };
  const from = vi.fn((table: string) => {
    let match = true;
    const row = tables[table] ?? {};
    const query = {
      select: () => query,
      eq: (field: string, value: unknown) => {
        match &&= Object.is(row[field], value);
        return query;
      },
      is: (field: string, value: unknown) => {
        match &&= Object.is(row[field], value);
        return query;
      },
      single: async () => ({ data: match ? row : null, error: null }),
      maybeSingle: async () => ({ data: match ? row : null, error: row.dbError ? { message: "private" } : null }),
      insert: vi.fn(async () => ({ error: null })),
    };
    return query;
  });
  return { from, rpc: vi.fn(async () => ({ data: permitted, error: null })) } as unknown as Parameters<
    typeof sendTemplateEmail
  >[0];
}
function job(entity_type = "deal", organization_id = "org") {
  return {
    id: "synthetic",
    type: "email.send",
    organization_id: "org",
    payload: { organization_id, template_id: "tpl", entity_type, entity_id: "row" },
  };
}
describe("queued email recipient boundary", () => {
  beforeEach(() => {
    send.mockReset();
    send.mockResolvedValue({ status: "sent", id: "mock-only" });
  });
  it("blocks wrong-tenant, deleted, opted-out and unknown contact before the provider", async () => {
    for (const contact of [
      { organization_id: "foreign" },
      { deleted_at: "old" },
      { do_not_contact: true },
      { do_not_contact: null },
      { dbError: true },
    ]) {
      await expect(sendTemplateEmail(mockAdmin(contact), job())).rejects.toThrow("Recipient unavailable for this job");
    }
    await expect(sendTemplateEmail(mockAdmin(), job("deal", "foreign"))).rejects.toThrow(
      "Recipient unavailable for this job",
    );
    expect(send).not.toHaveBeenCalled();
  });
  it("blocks inactive lead delivery without inferring consent from a related contact", async () => {
    for (const lead of [
      { organization_id: "foreign" },
      { deleted_at: "old" },
      { archived_at: "old" },
      { converted_at: "old" },
    ]) {
      await expect(sendTemplateEmail(mockAdmin(lead, true), job("lead"))).rejects.toThrow(
        "Recipient unavailable for this job",
      );
    }
    expect(send).not.toHaveBeenCalled();
  });
  it("fails closed when the current address is suppressed or authority is unavailable", async () => {
    await expect(sendTemplateEmail(mockAdmin({}, false, false), job())).rejects.toThrow(
      "Recipient unavailable for this job",
    );
    expect(send).not.toHaveBeenCalled();
  });
  it("uses only the mocked provider for a permitted synthetic contact", async () => {
    await sendTemplateEmail(mockAdmin(), job());
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0]?.[0]).toMatchObject({ to: "qa@example.invalid" });
  });
});
