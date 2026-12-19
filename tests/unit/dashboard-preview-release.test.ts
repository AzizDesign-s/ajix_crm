import { describe, expect, it } from "vitest";
import { parseReleaseInput } from "@/features/platform/dashboard-preview-release-model";
function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ revision: "0", ...fields })) data.set(key, value);
  return data;
}
describe("dashboard preview release", () => {
  it("requires confirmation for a global rollout and rollback", () => {
    expect(() => parseReleaseInput(form({ mode: "all" }))).toThrow();
    expect(() => parseReleaseInput(form({ intent: "rollback" }))).toThrow();
    expect(parseReleaseInput(form({ mode: "all", confirm: "yes" })).p_mode).toBe("all");
    expect(parseReleaseInput(form({ intent: "rollback", confirm: "yes" })).p_rollback).toBe(true);
  });
  it("validates and deduplicates organization IDs", () => {
    const id = "78fb8f23-5964-4128-b07b-d0f13efa286c";
    expect(parseReleaseInput(form({ mode: "allowlist", targets: id + ", " + id.toUpperCase() })).p_targets).toEqual([
      id,
    ]);
    expect(() => parseReleaseInput(form({ mode: "allowlist", targets: "nope" }))).toThrow();
    expect(() => parseReleaseInput(form({ mode: "allowlist", targets: "" }))).toThrow();
    expect(parseReleaseInput(form({ mode: "off", targets: id })).p_targets).toEqual([]);
  });
  it("requires a bounded revision to guard concurrent saves", () => {
    expect(() => parseReleaseInput(form({ mode: "off", revision: "-1" }))).toThrow();
    expect(() => parseReleaseInput(form({ mode: "off", revision: "9999999999" }))).toThrow();
  });
});
