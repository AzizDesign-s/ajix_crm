import { describe, expect, it } from "vitest";
import { normalizeCommunicationTab, parseCallHistory } from "@/features/communication/call-history-model";

describe("organization call history route", () => {
  it("requires activities access for call history and rejects unknown tabs", () => {
    expect(normalizeCommunicationTab("calls", false)).toBe("compose");
    expect(normalizeCommunicationTab("calls", true)).toBe("calls");
    expect(normalizeCommunicationTab("log", false)).toBe("log");
    expect(normalizeCommunicationTab("made-up", true)).toBe("compose");
  });
  it("allowlists directions and the explicit self filter; caps search and pagination", () => {
    expect(parseCallHistory({ mine: "me", direction: "inbound", q: "  renewal  ", page: "2" })).toMatchObject({
      mine: true,
      directionFilter: "inbound",
      q: "renewal",
      page: 2,
    });
    expect(
      parseCallHistory({ mine: "other-user", direction: "random", q: "x".repeat(150), page: "10001" }),
    ).toMatchObject({ mine: false, directionFilter: null, q: "x".repeat(100), page: 10000 });
  });
});
