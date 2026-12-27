import { describe, expect, it } from "vitest";
import { dealStageMessageKey } from "@/features/deals/stage-requirement-feedback-model";

describe("deal stage feedback", () => {
  it("recognizes the existing required field messages", () => {
    expect(dealStageMessageKey("Enter a positive deal value before entering this stage.")).toBe("positiveValue");
    expect(dealStageMessageKey("Enter an expected close date before entering this stage.")).toBe("closeDate");
    expect(dealStageMessageKey("Link an active contact you can access before entering this stage.")).toBe("missing");
    expect(dealStageMessageKey("Link an active company you can access before entering this stage.")).toBe(
      "missingCompany",
    );
  });
  it("leaves unrelated errors to existing feedback", () => {
    expect(dealStageMessageKey("Unable to save your changes.")).toBeNull();
  });
});
