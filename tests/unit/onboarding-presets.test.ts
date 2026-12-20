import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  onboardingPresetKeys,
  onboardingPresets,
  parseOnboardingPreset,
} from "@/features/platform/organization-onboarding-presets";

describe("onboarding templates", () => {
  it("accepts only fixed valid keys", () => {
    expect(parseOnboardingPreset("workspace_ready")).toBe("workspace_ready");
    expect(parseOnboardingPreset("Admin handover")).toBeUndefined();
  });
  it("keeps each localized preview aligned with the migration's bounded tasks", () => {
    const migration = readFileSync("supabase/migrations/20260101010010_organization_onboarding_presets.sql", "utf8");
    for (const key of onboardingPresetKeys)
      for (const locale of ["en", "ar"] as const) {
        const { tasks } = onboardingPresets[key][locale];
        expect(tasks).toHaveLength(3);
        expect(new Set(tasks).size).toBe(3);
        for (const task of tasks) {
          expect(task.length).toBeLessThanOrEqual(120);
          expect(migration).toContain("'" + task + "'");
        }
      }
  });
});
