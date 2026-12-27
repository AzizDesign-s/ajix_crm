import { expect, test } from "vitest";
import { previewAutomation } from "@/features/automation/workflow-preview-model";

const defaults = {
  trigger: "lead.created",
  conditions: [],
  actions: [{ type: "notify", title: "Synthetic" }],
  sample: {},
  hasOwner: true,
  members: new Set<string>(),
  templates: new Set<string>(),
  tags: new Set<string>(),
};
test("evaluates numeric conditions and marks only eligible synthetic actions", () => {
  const preview = previewAutomation({
    ...defaults,
    conditions: [{ field: "score", operator: "gte", value: "12" }],
    sample: { score: "12" },
  });
  expect(preview).toMatchObject({ matched: true, checks: ["match"], actions: ["wouldProceed"] });
  const skipped = previewAutomation({
    ...defaults,
    conditions: [{ field: "score", operator: "gte", value: "12" }],
    sample: { score: "11" },
  });
  expect(skipped).toMatchObject({ matched: false, checks: ["miss"], actions: ["skipped"] });
});
test("skips absent comparisons and does not promise a recipient or provider", () => {
  expect(
    previewAutomation({ ...defaults, hasOwner: false, conditions: [{ field: "score", operator: "eq", value: "12" }] }),
  ).toMatchObject({ checks: ["missing"], matched: false, actions: ["skipped"] });
  expect(
    previewAutomation({
      ...defaults,
      actions: [
        { type: "notify", title: "" },
        { type: "update_field", field: "probability", value: "5" },
      ],
    }).actions,
  ).toEqual(["invalid", "unsupported"]);
  expect(
    previewAutomation({
      ...defaults,
      trigger: "task.overdue",
      conditions: [{ field: "total", operator: "eq", value: "10" }],
    }).valid,
  ).toBe(false);
});

test("missing operands fail equality, inequality and numeric comparisons; emptiness is explicit", () => {
  for (const operator of ["eq", "neq", "gt", "gte", "lt", "lte"]) {
    expect(previewAutomation({ ...defaults, conditions: [{ field: "score", operator, value: "12" }] }).matched).toBe(
      false,
    );
  }
  expect(previewAutomation({ ...defaults, conditions: [{ field: "score", operator: "is_empty" }] }).matched).toBe(true);
  expect(previewAutomation({ ...defaults, conditions: [{ field: "score", operator: "is_not_empty" }] }).matched).toBe(
    false,
  );
  expect(previewAutomation(defaults).matched).toBe(true);
});
