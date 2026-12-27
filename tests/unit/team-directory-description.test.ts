import { expect, it } from "vitest";
import { teamSchema } from "@/lib/validation/schemas";

it("accepts an optional localized team description and normalizes entered text", () => {
  expect(teamSchema.parse({ name: "  Design  ", description: "  Interior design team  " })).toMatchObject({
    name: "Design",
    description: "Interior design team",
  });
  expect(teamSchema.parse({ name: "Design", description: "" }).description).toBeUndefined();
});

it("enforces the existing team description and name length bounds", () => {
  expect(teamSchema.safeParse({ name: "Design", description: "x".repeat(301) }).success).toBe(false);
  expect(teamSchema.safeParse({ name: "x".repeat(81), description: "Design" }).success).toBe(false);
});
