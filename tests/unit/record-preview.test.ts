import { describe, expect, it } from "vitest";
import { recordPreviewEntries, recordPreviewPosition } from "@/components/data-table/record-preview-model";

const a = "11111111-1111-4111-8111-111111111111";
const b = "22222222-2222-4222-8222-222222222222";
const c = "33333333-3333-4333-8333-333333333333";

describe("current-page record preview", () => {
  it("keeps exact loaded order and bounded previous/next", () => {
    const entries = recordPreviewEntries(
      [{ id: b }, { id: a }, { id: c }],
      { href: "/app/leads" },
      "en",
      "/en/app/leads",
    );
    expect(entries.map(({ id }) => id)).toEqual([b, a, c]);
    expect(recordPreviewPosition(entries, b)).toMatchObject({ index: 0, total: 3, previous: null, next: { id: a } });
    expect(recordPreviewPosition(entries, a)).toMatchObject({ previous: { id: b }, next: { id: c } });
    expect(recordPreviewPosition(entries, c)).toMatchObject({ next: null });
    expect(recordPreviewPosition(entries, "missing")).toBeNull();
  });
  it("only offers exact same-list canonical record links for current visible rows", () => {
    const rows = [
      { id: a, route: "/app/leads/" + a },
      { id: b, route: "/app/contacts/" + b },
      { id: c, route: "/app/leads/" + a },
      { id: "bad", route: "https://example.test" },
      { id: a, route: "/app/leads/" + a },
    ];
    expect(recordPreviewEntries(rows, { hrefKey: "route" }, "ar", "/ar/app/leads")).toEqual([
      { id: a, href: "/app/leads/" + a },
    ]);
    expect(recordPreviewEntries(rows, { hrefKey: "route" }, "ar", "/ar/app/deals")).toEqual([]);
    expect(recordPreviewEntries(rows, { hrefKey: "route" }, "ar", "/en/app/leads")).toEqual([]);
  });
});
