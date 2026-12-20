import { describe, expect, it } from "vitest";
import { fragmentInviteToken, fragmentInviteUrl } from "@/features/auth/invite-fragment";

describe("reissued invitation delivery", () => {
  it("places the one-time token in the fragment only, outside the HTTP request target", () => {
    const token = "a".repeat(64);
    const value = fragmentInviteUrl("https://example.test/?old=ignored", "ar", token);
    expect(value).not.toBeNull();
    const url = new URL(value ?? "");
    expect(url.pathname).toBe("/ar/accept-invite");
    expect(url.search).toBe("");
    expect(fragmentInviteToken(url.hash)).toBe(token);
  });
  it("rejects extra, duplicate and malformed token parameters", () => {
    const token = "a".repeat(64);
    expect(fragmentInviteToken("#invite=short")).toBeNull();
    expect(fragmentInviteToken("#invite=" + token + "&invite=" + token)).toBeNull();
    expect(fragmentInviteUrl("https://example.test", "en", "invalid")).toBeNull();
  });
});
