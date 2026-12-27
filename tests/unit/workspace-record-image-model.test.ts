import { it, expect } from "vitest";
import {
  recordImageKind,
  recordImageMutation,
  recordImageProjection,
} from "@/features/records/workspace-record-image-model";
const org = "10000000-0000-4000-8000-000000000001",
  id = "20000000-0000-4000-8000-000000000001";
it("validates only contact/company scoped selection or clear", () => {
  expect(recordImageKind.contact.parent).toBe("contact_id");
  expect(recordImageKind.company.parent).toBe("company_id");
  expect(recordImageMutation.safeParse({ org, kind: "contact", id, revision: 0, attachment: null }).success).toBe(true);
  expect(recordImageMutation.safeParse({ org, kind: "deal", id, revision: 0, attachment: null }).success).toBe(false);
  expect(recordImageMutation.safeParse({ org, kind: "contact", id, revision: -1, attachment: null }).success).toBe(
    false,
  );
  expect(recordImageProjection.safeParse({ attachmentId: null, revision: 4, editable: false }).success).toBe(true);
});
