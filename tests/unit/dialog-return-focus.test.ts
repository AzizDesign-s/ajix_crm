import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const count = (text: string, part: string) => text.split(part).length - 1;

/** Dialogs opened from state have no trigger of their own, so each one must hand focus back itself. */
describe("closing a dialog returns focus to its opener", () => {
  it.each(["src/components/ui/overlay.tsx", "src/components/layouts/command-palette.tsx"])("%s", (file) => {
    const source = readFileSync(file, "utf8");
    const dialogs =
      count(source, "Dialog.Content") - count(source, "/RDialog.Content") - count(source, "/Dialog.Content");
    expect(dialogs).toBeGreaterThan(0);
    expect(count(source, "{...returnFocus}")).toBe(dialogs);
  });
});
