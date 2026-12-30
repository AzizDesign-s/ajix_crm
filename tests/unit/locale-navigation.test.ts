import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(dir, entry.name)) : /\.tsx?$/.test(entry.name) ? [join(dir, entry.name)] : [],
  );

describe("navigation", () => {
  // The i18n router adds the language itself, so a prefixed path would open /en/en/app/….
  it("never gives the i18n router a path that already has the language", { timeout: 30_000 }, () => {
    const wrong = files("src").filter((file) => {
      const text = readFileSync(file, "utf8");
      return (
        /import \{[^}]*\buseRouter\b[^}]*\} from "@\/i18n\/navigation"/.test(text) &&
        /router\.(push|replace)\(\s*(lp\(|`\/\$\{locale\})/.test(text)
      );
    });
    expect(wrong).toEqual([]);
  });
});
