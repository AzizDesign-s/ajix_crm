import { expect, it } from "vitest";
import { clearStoredRecordWidths, recordWidthStorageKey } from "@/components/data-table/record-column-widths-model";
import { recordColumnScope } from "@/components/data-table/record-column-visibility-model";

it("restores only this browser width key without clearing other table or layout settings", () => {
  const scope = recordColumnScope("leads", "workspace-a", "user-a");
  const variants = [
    recordColumnScope("leads", "workspace-b", "user-a"),
    recordColumnScope("leads", "workspace-a", "user-b"),
    recordColumnScope("contacts", "workspace-a", "user-a"),
  ];
  const widths = recordWidthStorageKey(scope);
  const values = new Map([
    [scope, '{"wrapText":true,"density":"compact","pinnedEnd":"priority"}'],
    [widths, '{"priority":200}'],
    ...variants.map((variant) => [recordWidthStorageKey(variant), '{"other":241}'] as const),
  ]);
  const storage = {
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
  expect(clearStoredRecordWidths(storage, scope)).toBe(true);
  expect(values.has(widths)).toBe(false);
  expect(values.has(scope)).toBe(true);
  for (const variant of variants) expect(values.has(recordWidthStorageKey(variant))).toBe(true);
  expect(clearStoredRecordWidths(storage, undefined)).toBe(false);
});
