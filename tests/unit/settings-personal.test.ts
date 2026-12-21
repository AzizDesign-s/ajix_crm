import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { validDisplayName } from "@/features/platform/settings-personal-model";
import {
  appearanceAttribute,
  appearanceBootScript,
  appearanceStorageKey,
  getAppearanceValue,
} from "@/lib/appearance-preferences";

describe("personal platform settings", () => {
  it("only activates explicit supported browser overrides", () => {
    expect(getAppearanceValue("motion", "reduce")).toBe("reduce");
    expect(getAppearanceValue("motion", "more")).toBe("system");
    expect(getAppearanceValue("contrast", "more")).toBe("more");
    expect(getAppearanceValue("contrast", null)).toBe("system");
    expect(appearanceStorageKey("motion")).toBe("ajix-appearance-motion");
    expect(appearanceAttribute("contrast")).toBe("data-ajix-contrast");
  });

  it("applies allowed browser overrides before paint without changing the default for invalid values", () => {
    const attributes = new Map<string, string>();
    const stored = new Map([
      ["ajix-appearance-motion", "reduce"],
      ["ajix-appearance-contrast", "bad"],
    ]);
    const style = { colorScheme: "" };
    const document = {
      documentElement: {
        style,
        classList: { toggle: () => {} },
        setAttribute: (key: string, value: string) => attributes.set(key, value),
      },
    };
    const matchMedia = () => ({ matches: true });
    runInNewContext(appearanceBootScript, {
      document,
      matchMedia,
      localStorage: { getItem: (key: string) => stored.get(key) },
    });
    expect(Object.fromEntries(attributes)).toEqual({ "data-ajix-motion": "reduce" });
    expect(style.colorScheme).toBe("dark");
    expect(() =>
      runInNewContext(appearanceBootScript, {
        document,
        matchMedia,
        localStorage: {
          getItem: () => {
            throw new Error("blocked");
          },
        },
      }),
    ).not.toThrow();
  });

  it("trims a valid Arabic or English display name without changing the text", () => {
    expect(validDisplayName("  AJIX Admin ")).toBe("AJIX Admin");
    expect(validDisplayName("  مدير النظام  ")).toBe("مدير النظام");
  });

  it("disallows empty, oversized, or control-containing names", () => {
    expect(validDisplayName("   ")).toBeNull();
    expect(validDisplayName("x".repeat(101))).toBeNull();
    expect(validDisplayName("Test\nAdmin")).toBeNull();
    expect(validDisplayName(null)).toBeNull();
  });
});
