import { describe, expect, it } from "vitest";
import { inviteErrorKey, inviteFieldErrorKeys } from "@/features/auth/invite-error-model";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";

const read = (source: unknown, key: string) =>
  key.split(".").reduce<unknown>((value, part) => (value as Record<string, unknown>)?.[part], source);

describe("invitation acceptance errors", () => {
  it("translates every code and keeps unknown or inherited names generic", () => {
    const codes = [
      "rate_limited",
      "invalid",
      "exists",
      "create_failed",
      "not_configured",
      "signin_failed",
      "accept_failed",
      "validation",
    ];
    for (const code of codes)
      for (const source of [en, ar]) expect(read(source.auth, inviteErrorKey(code))).toEqual(expect.any(String));
    for (const code of [undefined, "unknown", "toString", "__proto__"])
      expect(inviteErrorKey(code)).toBe("signInPanel.genericError");
  });
  it("reports only known fields that failed", () => {
    expect(inviteFieldErrorKeys(undefined)).toEqual([]);
    expect(inviteFieldErrorKeys({ password: "x", token: "x" })).toEqual([["password", "passwordRules"]]);
    expect(inviteFieldErrorKeys({ confirm: "x", full_name: "x" })).toEqual([
      ["full_name", "inviteErrors.name"],
      ["confirm", "passwordsDontMatch"],
    ]);
  });
});
