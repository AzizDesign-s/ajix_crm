import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ resolve: vi.fn(), rpc: vi.fn(), render: vi.fn(), can: vi.fn() }));
vi.mock("@/lib/auth/workspace", () => ({ resolveWorkspace: m.resolve }));
vi.mock("@/lib/permissions", () => ({ can: m.can }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: m.rpc }) }));
vi.mock("@/features/billing/payment-acknowledgment-pdf", () => ({ renderPaymentAcknowledgment: m.render }));
import { GET } from "@/app/api/payments/[id]/acknowledgment/route";
const organization = "ebac49e3-ae8d-4346-9ac6-6f3d3ebbe51f",
  invoice = "9c48e6f1-5f32-4f10-8228-11bfe0336fad",
  subscription = "16ca35ee-8308-4b61-9292-1fe27d6ad3c7",
  payment = "02ca35ee-8308-4b61-9292-1fe27d6ad3c7";
const scope = new URLSearchParams({
  source: "restricted",
  organization,
  invoice,
  subscription,
  locale: "ar",
}).toString();
const sample = {
  organization: "Synthetic",
  invoice_number: "INV-QA",
  currency: "AED",
  amount: "50.00",
  paid_on: "2026-12-17",
};
const hit = (query: string) =>
  GET(new Request("https://example.invalid/api/payments/" + payment + "/acknowledgment" + query), {
    params: Promise.resolve({ id: payment }),
  });
beforeEach(() => {
  vi.resetAllMocks();
  m.render.mockResolvedValue(Buffer.from("%PDF-fake"));
});
describe("restricted acknowledgment route", () => {
  it("uses exact restricted RPC and Arabic PDF without accessing ordinary CRM workspace", async () => {
    m.rpc.mockResolvedValue({ data: sample, error: null });
    const result = await hit("?" + scope);
    expect(result.status).toBe(200);
    expect(result.headers.get("cache-control")).toBe("private, no-store");
    expect(m.rpc).toHaveBeenCalledWith("restricted_billing_payment_acknowledgment", {
      p_org: organization,
      p_subscription: subscription,
      p_invoice: invoice,
      p_payment: payment,
    });
    expect(m.resolve).not.toHaveBeenCalled();
    expect(m.render).toHaveBeenCalledWith(sample, "ar");
  });
  it("never falls back for malformed, duplicated, or denied restricted scope", async () => {
    expect((await hit("?source=restricted")).status).toBe(404);
    expect((await hit("?" + scope + "&invoice=" + subscription)).status).toBe(404);
    expect(m.rpc).not.toHaveBeenCalled();
    m.rpc.mockResolvedValue({ data: null, error: { code: "42501" } });
    expect((await hit("?" + scope)).status).toBe(404);
    expect(m.rpc).toHaveBeenCalledTimes(1);
    expect(m.resolve).not.toHaveBeenCalled();
    expect(m.render).not.toHaveBeenCalled();
  });
  it("keeps the existing Full path when no source is supplied", async () => {
    m.resolve.mockResolvedValue({ ok: true, ctx: { organization: { id: organization } } });
    m.can.mockReturnValue(true);
    m.rpc.mockResolvedValue({ data: sample, error: null });
    expect((await hit("?locale=en")).status).toBe(200);
    expect(m.rpc).toHaveBeenCalledWith("workspace_payment_acknowledgment", { p_org: organization, p_payment: payment });
  });
});
