import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { RelativeTime } from "@/components/shared/relative-time";

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(dir, entry.name)) : /\.tsx$/.test(entry.name) ? [join(dir, entry.name)] : [],
  );

describe("relative time", () => {
  it("allows the browser's text to differ from the server's", () => {
    const element = RelativeTime({ value: "2026-01-01T00:00:00Z", locale: "en" });
    expect(element.props.suppressHydrationWarning).toBe(true);
    expect(element.props.dateTime).toBe("2026-01-01T00:00:00Z");
  });
  it("is the only way interactive screens show elapsed time", () => {
    const direct = files("src").filter((file) => {
      const source = readFileSync(file, "utf8");
      return /^"use client";/.test(source) && source.includes("formatRelative(");
    });
    expect(direct).toEqual([]);
  });
});
