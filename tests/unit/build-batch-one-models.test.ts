import { describe, expect, it, vi } from "vitest";
import { copyRecordRowId } from "@/components/data-table/record-row-menu-model";
import { dayGreeting } from "@/features/activities/my-day";
import { requestedActivityType } from "@/features/activities/quick-types";
import { isEmailedResetLink } from "@/features/auth/access-routing";
import { isRecentRecovery } from "@/features/auth/password-error-model";
import { resetLinkTokens } from "@/features/auth/reset-link-model";
import { describeAgent } from "@/features/profile/account-session-model";
import { periodChange } from "@/features/reports/personal-performance-model";

describe("emailed reset links", () => {
  const hash = "#access_token=a.b.c&refresh_token=r1&type=recovery";
  it("reads only a complete recovery fragment", () => {
    expect(resetLinkTokens(hash)).toEqual({ access_token: "a.b.c", refresh_token: "r1" });
    for (const bad of ["", "#", hash.replace("recovery", "signup"), "#type=recovery&access_token=a", hash + "&error=x"])
      expect(resetLinkTokens(bad)).toBeNull();
  });
  it("opens only for the reset page and never alongside a code or an error", () => {
    const q = (s: string) => isEmailedResetLink(new URLSearchParams(s));
    expect(q("next=/en/reset-password&via=link")).toBe(true);
    expect(q("next=/ar/reset-password&via=link")).toBe(true);
    for (const bad of [
      "next=/en/reset-password",
      "next=/en/app&via=link",
      "next=//evil.test/reset-password&via=link",
      "next=/en/reset-password&via=link&code=1",
      "next=/en/reset-password&via=link&error=access_denied",
    ])
      expect(q(bad)).toBe(false);
  });
  it("accepts a fresh emailed link but never a password or authenticator sign-in", () => {
    const now = 1_800_000_000_000;
    const claims = (method: string, age = 10) => ({ amr: [{ method, timestamp: now / 1000 - age }] });
    expect(isRecentRecovery(claims("recovery"), now)).toBe(true);
    expect(isRecentRecovery(claims("otp"), now)).toBe(true);
    expect(isRecentRecovery(claims("otp", 3700), now)).toBe(false);
    for (const method of ["password", "totp", "token_refresh"])
      expect(isRecentRecovery(claims(method), now)).toBe(false);
  });
});

it("greets by the workspace's local hour", () => {
  const at = (iso: string) => dayGreeting("Asia/Dubai", new Date(iso));
  expect(at("2026-12-26T00:00:00Z")).toBe("morning");
  expect(at("2026-12-26T08:00:00Z")).toBe("afternoon");
  expect(at("2026-12-26T13:00:00Z")).toBe("evening");
  expect(at("2026-12-25T23:59:00Z")).toBe("evening");
  expect(dayGreeting("UTC", new Date("2026-12-26T00:00:00Z"))).toBe("evening");
});

it("opens quick create only for a known activity type", () => {
  expect(requestedActivityType("call")).toBe("call");
  expect(requestedActivityType("invoice")).toBeUndefined();
  expect(requestedActivityType(null)).toBeUndefined();
});

it("never reports a change when either period is restricted", () => {
  expect(periodChange(5, 8)).toBe(-3);
  expect(periodChange(0, 0)).toBe(0);
  expect(periodChange(null, 1)).toBeNull();
  expect(periodChange(1, undefined)).toBeNull();
});

it("names common browsers and leaves anything else unnamed", () => {
  const chrome =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Safari/537.36";
  expect(describeAgent(chrome)).toBe("Chrome · Windows");
  expect(describeAgent(chrome + " Edg/143.0")).toBe("Edge · Windows");
  expect(
    describeAgent(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605 Version/19.0 Mobile Safari/604",
    ),
  ).toBe("Safari · iPhone");
  expect(describeAgent("node")).toBeNull();
  expect(describeAgent(null)).toBeNull();
});

it("copies only a real record ID and reports a refused clipboard", async () => {
  const id = "00000000-0000-4000-8000-000000000001";
  const write = vi.fn(async () => {});
  expect(await copyRecordRowId(id, write)).toBe(true);
  expect(write).toHaveBeenCalledWith(id);
  expect(await copyRecordRowId("x", write)).toBe(false);
  expect(await copyRecordRowId(id)).toBe(false);
  expect(await copyRecordRowId(id, vi.fn().mockRejectedValue(new Error("denied")))).toBe(false);
});
