import { describe, expect, it } from "vitest";
import { loadedCurrencySubtotal } from "@/components/kanban/kanban-summary-model";

describe("loaded workspace-currency subtotal", () => {
  it("includes only loaded known amounts in the indicated currency", () => {
    expect(
      loadedCurrencySubtotal(
        [
          { currency: "AED", value: 30.15 },
          { currency: "USD", value: 999 },
          { currency: "AED", value: 0.1 },
          { currency: "AED", value: 0.2 },
          { currency: "AED", value: null },
          { value: 1000 },
        ],
        "AED",
      ),
    ).toBe(30.45);
  });
  it("distinguishes a real zero from unavailable amounts", () => {
    expect(loadedCurrencySubtotal([{ currency: "AED", value: 0 }], "AED")).toBe(0);
    expect(
      loadedCurrencySubtotal(
        [
          { currency: "USD", value: 20 },
          { currency: "AED", value: NaN },
        ],
        "AED",
      ),
    ).toBeNull();
    expect(loadedCurrencySubtotal([], "AED")).toBeNull();
  });
  it("updates from current loaded items after moves rather than keeping a stale subtotal", () => {
    const moved = { currency: "AED", value: 5 };
    expect(loadedCurrencySubtotal([moved], "AED")).toBe(5);
    expect(loadedCurrencySubtotal([], "AED")).toBeNull();
    expect(loadedCurrencySubtotal([{ currency: "AED", value: 10 }, moved], "AED")).toBe(15);
  });
});
