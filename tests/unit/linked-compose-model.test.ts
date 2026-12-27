import { expect, it } from "vitest";
import { linkedComposeHref, requestedLinkedRecipient } from "@/features/communication/linked-compose-model";
import type { WorkspaceContext } from "@/lib/permissions";
const id = "10000000-0000-4000-8000-000000000001";
const ctx = {
  role: { is_superuser: false },
  modules: ["leads", "contacts", "communication"],
  accessLevel: "write",
  permissions: {
    "leads.read": "own",
    "contacts.read": "own",
    "communication.read": "own",
    "communication.send": "own",
  },
  fieldPermissions: [],
} as unknown as WorkspaceContext;
it("builds only eligible active permission-scoped record links", () => {
  expect(linkedComposeHref(ctx, "lead", id, true, true)).toBe("/app/communication?recipient=l%3A" + id);
  expect(linkedComposeHref(ctx, "contact", id, true, true)).toBe("/app/communication?recipient=c%3A" + id);
  expect(linkedComposeHref(ctx, "contact", id, true, false)).toBeNull();
  expect(linkedComposeHref(ctx, "lead", id, false, true)).toBeNull();
  expect(linkedComposeHref({ ...ctx, accessLevel: "read" }, "lead", id, true, true)).toBeNull();
  expect(
    linkedComposeHref(
      { ...ctx, fieldPermissions: [{ entity: "lead", field: "email", access: "hidden" }] },
      "lead",
      id,
      true,
      true,
    ),
  ).toBeNull();
});
it("never prefills a requested recipient absent from the authorized option proof", () => {
  const options = [{ value: "l:" + id }];
  expect(requestedLinkedRecipient("l:" + id, options)).toEqual({ selected: "l:" + id, unavailable: false });
  expect(requestedLinkedRecipient("c:" + id, options)).toEqual({ selected: "", unavailable: true });
  expect(requestedLinkedRecipient("example@fictional.test", options)).toEqual({ selected: "", unavailable: true });
  expect(requestedLinkedRecipient(undefined, options)).toEqual({ selected: "", unavailable: false });
});
