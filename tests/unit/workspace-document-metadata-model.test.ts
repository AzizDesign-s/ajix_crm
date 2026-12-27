import { describe, expect, it } from "vitest";
import {
  documentMetadataMutation,
  documentMetadataProjection,
} from "@/features/records/workspace-document-metadata-model";

const workspaceId = "a0000000-0000-4000-8000-000000000001";
const attachmentId = "a0000000-0000-4000-8000-000000000002";

describe("document metadata form", () => {
  it("normalizes a description and permits an unclassified document", () => {
    const result = documentMetadataMutation.parse({
      workspaceId,
      attachmentId,
      expected: 0,
      category: "uncategorized",
      description: "  Customer reference  ",
    });
    expect(result.description).toBe("Customer reference");
  });
  it("enforces the description limit and configured categories", () => {
    const base = { workspaceId, attachmentId, expected: 0, category: "reference", description: "" };
    expect(documentMetadataMutation.safeParse({ ...base, description: "a".repeat(501) }).success).toBe(false);
    expect(documentMetadataMutation.safeParse({ ...base, category: "unknown" }).success).toBe(false);
    expect(documentMetadataMutation.safeParse(base).success).toBe(true);
  });
  it("renders an unclassified read-only document without a description", () => {
    expect(
      documentMetadataProjection.parse({
        attachmentId,
        category: "uncategorized",
        description: null,
        revision: 0,
        editable: false,
      }),
    ).toMatchObject({ description: null, editable: false });
  });
});
