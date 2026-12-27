import { describe, expect, it } from "vitest";
import { authCallbackPaths } from "@/features/auth/access-routing";
import {
  isRecentRecovery,
  passwordErrorKey,
  passwordFieldErrorKeys,
  passwordUpdateCode,
} from "@/features/auth/password-error-model";
import { changePasswordSchema } from "@/lib/validation/schemas";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";

const read = (source: unknown, key: string) =>
  key.split(".").reduce<unknown>((value, part) => (value as Record<string, unknown>)?.[part], source);

describe("password reset", () => {
  it("translates every code and keeps unknown names generic", () => {
    for (const code of [
      "rate_limited",
      "validation",
      "same_password",
      "wrong_current",
      "mfa_required",
      "expired",
      "x",
      "toString",
    ])
      for (const source of [en, ar]) expect(read(source.auth, passwordErrorKey(code))).toEqual(expect.any(String));
    expect(passwordErrorKey("toString")).toBe("passwordErrors.failed");
    expect(passwordErrorKey(undefined)).toBe("passwordErrors.failed");
    expect(passwordFieldErrorKeys({ confirm: "x", token: "x" })).toEqual({ confirm: "passwordsDontMatch" });
    expect(passwordFieldErrorKeys(undefined)).toEqual({});
  });
  it("separates reused passwords and missing two-factor from other refusals", () => {
    expect(passwordUpdateCode("same_password")).toBe("same_password");
    expect(passwordUpdateCode("insufficient_aal")).toBe("mfa_required");
    expect(passwordUpdateCode("weak_password")).toBe("update_failed");
    expect(passwordUpdateCode(undefined)).toBe("update_failed");
  });
  it("needs the current password as well as a valid new one", () => {
    const next = { password: "Synthetic123", confirm: "Synthetic123" };
    expect(changePasswordSchema.safeParse({ current: "old", ...next }).success).toBe(true);
    expect(changePasswordSchema.safeParse(next).success).toBe(false);
    expect(changePasswordSchema.safeParse({ current: "", ...next }).success).toBe(false);
    expect(changePasswordSchema.safeParse({ current: "old", ...next, confirm: "x" }).success).toBe(false);
  });
  it("accepts only a recent reset-link session", () => {
    const now = 1_800_000_000_000,
      at = now / 1000;
    const amr = (method: string, timestamp: unknown) => ({ amr: [{ method, timestamp }] });
    expect(isRecentRecovery(amr("recovery", at - 10), now)).toBe(true);
    expect(isRecentRecovery({ amr: [{ method: "totp", timestamp: at }, ...amr("recovery", at).amr] }, now)).toBe(true);
    for (const claims of [
      null,
      {},
      { amr: "recovery" },
      { amr: ["recovery", null] },
      amr("password", at),
      amr("recovery", at - 3601),
      amr("recovery", at + 3600),
      amr("recovery", "soon"),
    ])
      expect(isRecentRecovery(claims, now)).toBe(false);
  });
  it("keeps the language and never leaves the site after an email link", () => {
    expect(authCallbackPaths("/ar/reset-password")).toEqual({
      success: "/ar/reset-password",
      failure: "/ar/forgot-password?expired=1",
    });
    expect(authCallbackPaths("/en/verify-email")).toEqual({
      success: "/en/verify-email",
      failure: "/en/session-expired",
    });
    for (const unsafe of [null, "//evil.test", "/\\evil.test", "/ar//evil.test", "https://evil.test", "/\tevil"]) {
      const paths = authCallbackPaths(unsafe);
      expect(paths.success).toMatch(/^\/(en|ar)\/verify-email$/);
      for (const path of Object.values(paths))
        expect(new URL(path, "https://app.test").origin).toBe("https://app.test");
    }
  });
});
