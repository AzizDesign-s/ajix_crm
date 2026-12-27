import { expect, test } from "vitest";
import { accountAppearance, appearanceDiffers } from "@/features/profile/account-appearance-model";
test("accepts only authorized account locale and theme values", () => {
  expect(accountAppearance("en", "system")).toEqual({ locale: "en", theme: "system" });
  expect(accountAppearance("ar", "dark")).toEqual({ locale: "ar", theme: "dark" });
  expect(accountAppearance("xx", "dark")).toBeNull();
  expect(accountAppearance("en", "unknown")).toBeNull();
});
test("compares explicit preference instead of treating system as light/dark", () => {
  const saved = { locale: "ar", theme: "system" } as const;
  expect(appearanceDiffers(saved, "ar", "system")).toBe(false);
  expect(appearanceDiffers(saved, "ar", "dark")).toBe(true);
  expect(appearanceDiffers(saved, "en", "system")).toBe(true);
});
