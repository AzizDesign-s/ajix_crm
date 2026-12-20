import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { responseEscalationCopy } from "@/features/support/response-policy";

describe("internal response escalation source", () => {
  const migration = readFileSync("supabase/migrations/20260101010050_support_response_escalations.sql", "utf8");
  it("uses bounded, locked and idempotent internal marks", () => {
    expect(migration).toContain("first_response_due_at < v_now");
    expect(migration).toContain("first_staff_public_reply_at is null");
    expect(migration).toContain("for update of t skip locked");
    expect(migration).toContain("least(100");
    expect(migration).toContain("on conflict (ticket_id) do nothing");
    expect(migration).not.toMatch(/support_messages|email_logs|enqueue/i);
  });
  it("distinguishes active escalation from a historical record in both locales", () => {
    for (const locale of ["en", "ar"]) {
      const copy = responseEscalationCopy(locale);
      expect(copy.active).not.toBe(copy.historical);
    }
  });
});
