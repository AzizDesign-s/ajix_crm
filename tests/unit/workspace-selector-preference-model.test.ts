import { expect, test } from "vitest";
import {
  chooseWorkspace,
  orderedSelectorChoices,
  selectorPreference,
} from "@/lib/auth/workspace-selector-preference-model";
const a = "11111111-1111-4111-8111-111111111111",
  b = "22222222-2222-4222-8222-222222222222",
  c = "33333333-3333-4333-8333-333333333333";
test("current valid session wins, then explicit default, then authorized recent workspace", () => {
  const orgs = [
    { id: a, access_level: "write" },
    { id: b, access_level: "read" },
    { id: c, access_level: "none" },
  ];
  expect(chooseWorkspace(orgs, a, { default_org: b, recent: [c] })).toMatchObject({ id: a });
  expect(chooseWorkspace(orgs, c, { default_org: b, recent: [a] })).toMatchObject({ id: b });
  expect(chooseWorkspace(orgs, undefined, { default_org: c, recent: [c, a] })).toMatchObject({ id: a });
  expect(selectorPreference({ default_org: c, recent: [c, b, b] }, orgs.slice(0, 2))).toEqual({
    default_org: null,
    recent: [b],
  });
});
test("ordered cards include only current authorized organization choices and matched logos", () => {
  const choices = [
    { id: a, name: "A", role: "Owner", access: "write" as const },
    { id: b, name: "B", role: "Reviewer", access: "read" as const },
  ];
  expect(
    orderedSelectorChoices(
      choices,
      { default_org: b, recent: [c, a] },
      new Map([
        [a, "test-logo-a"],
        [c, "not-allowed"],
      ]),
    ),
  ).toEqual([
    { ...choices[1], logoUrl: null, isDefault: true, isRecent: false },
    { ...choices[0], logoUrl: "test-logo-a", isDefault: false, isRecent: true },
  ]);
});
