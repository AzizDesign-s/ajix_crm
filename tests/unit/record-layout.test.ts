import { describe, expect, it } from "vitest";
import { recordCardView, recordLayoutQuery } from "@/components/data-table/record-layout-model";

describe("opt-in record layout", () => {
  it("enables the exact card option only on opted-in tables", () => {
    expect(recordCardView(true, new URLSearchParams("layout=cards"))).toBe(true);
    expect(recordCardView(false, new URLSearchParams("layout=cards"))).toBe(false);
    expect(recordCardView(true, new URLSearchParams("layout=cards&layout=list"))).toBe(false);
    expect(recordCardView(true, new URLSearchParams("layout=other"))).toBe(false);
  });
  it("preserves existing list filters, page, sort and repeated values without changing their meaning", () => {
    const before = new URLSearchParams(
      "q=Dubai&view=converted&priority=high&page=2&sort=full_name&dir=asc&custom=a&custom=b",
    );
    const cards = new URLSearchParams(recordLayoutQuery(before, true));
    expect(cards.get("layout")).toBe("cards");
    expect(recordLayoutQuery(cards, false)).toBe(before.toString());
    expect(before.has("layout")).toBe(false);
    expect(cards.getAll("custom")).toEqual(["a", "b"]);
  });
});
