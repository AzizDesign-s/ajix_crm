import { beforeEach, describe, expect, it, vi } from "vitest";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc }) }));
vi.mock("@/lib/security/rate-limit", () => ({ ipFromRequest: () => "127.0.0.1" }));
import { POST } from "@/app/api/quotation-response/route";
describe("quotation response endpoint", () => {
  beforeEach(() => rpc.mockReset());
  const make = (token = "a".repeat(64), origin = "https://crm.example.test") =>
    new Request("https://crm.example.test/api/quotation-response", {
      method: "POST",
      headers: { "content-type": "application/json", "sec-fetch-site": "same-origin", origin },
      body: JSON.stringify({ intent: "preview", token }),
    });
  it("rejects cross-origin and fails closed when durable rate limiting is unavailable", async () => {
    expect((await POST(make(undefined, "https://else.example.test"))).status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValueOnce({ data: null, error: { message: "offline" } });
    expect((await POST(make())).status).toBe(429);
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  const quotation = {
    quote_number: "QA-100",
    version_no: 1,
    title: "Fit-out",
    currency: "AED",
    organization: "Synthetic",
    issue_date: "2026-12-30",
    valid_until: "2027-01-30",
    terms: null,
    customer_notes: null,
    subtotal: 100,
    discount_total: 0,
    tax_total: 5,
    total: 105,
    items: [],
  };
  it("refuses to show a quotation that carries anything internal", async () => {
    rpc
      .mockResolvedValueOnce({ data: true })
      .mockResolvedValueOnce({ data: true })
      .mockResolvedValueOnce({ data: { ...quotation, internal_notes: "internal" } });
    expect(JSON.stringify(await (await POST(make())).json())).not.toContain("internal");
  });
  it("passes only the digest to decision RPC and returns the customer's own no-store summary", async () => {
    rpc
      .mockResolvedValueOnce({ data: true })
      .mockResolvedValueOnce({ data: true })
      .mockResolvedValueOnce({ data: quotation });
    const res = await POST(make());
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    expect(await res.json()).toMatchObject({ ok: true });
    expect(rpc.mock.calls[2]?.[1]?.p_digest).toMatch(/^[a-f0-9]{64}$/);
    expect(rpc.mock.calls[2]?.[1]?.p_digest).not.toBe("a".repeat(64));
  });
});
