import { describe, expect, it } from "vitest";
import { packageKeyForName, suggestedPackageKey } from "@/features/platform/optimus-package-key";
import { packageSchema } from "@/lib/validation/schemas";

describe("new package key suggestion", () => {
  it("normalizes names to valid lowercase keys within the length limit", () => {
    expect(suggestedPackageKey("  Café & Sales   PRO!  ")).toBe("cafe-sales-pro");
    const key = suggestedPackageKey("a".repeat(39) + " - more");
    expect(key).toHaveLength(39);
    expect(packageSchema.shape.key.safeParse(key).success).toBe(true);
  });
  it("does not invent a key when the name has too few supported characters", () => {
    expect(suggestedPackageKey("A")).toBe("");
    expect(suggestedPackageKey("الحزمة الأساسية")).toBe("");
  });
  it("keeps manual edits, including a cleared field, and immutable existing keys", () => {
    expect(packageKeyForName("New Package", "manual-key", true, false)).toBe("manual-key");
    expect(packageKeyForName("New Package", "", true, false)).toBe("");
    expect(packageKeyForName("Renamed", "old-key", false, true)).toBe("old-key");
    expect(packageKeyForName("Renamed", "old-draft", false, false)).toBe("renamed");
  });
});
