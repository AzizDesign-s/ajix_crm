import { describe, expect, it } from "vitest";
import {
  platformHelpEdit,
  platformHelpLifecycle,
  platformHelpReview,
} from "@/features/platform/platform-help-editor-model";
describe("help articles", () => {
  it("requires both languages on drafts", () => {
    const form = new FormData();
    form.set("title_en", "Guide");
    form.set("body_en", "Steps");
    expect(() => platformHelpEdit(form)).toThrow();
    form.set("title_ar", "دليل");
    form.set("body_ar", "خطوات");
    expect(platformHelpEdit(form).p_publish).toBe(false);
  });
  it("requires confirmation and an existing draft id to publish", () => {
    const form = new FormData();
    form.set("intent", "publish");
    expect(() => platformHelpEdit(form)).toThrow();
    form.set("confirm", "yes");
    expect(() => platformHelpEdit(form)).toThrow();
    form.set("id", "78fb8f23-5964-4128-b07b-d0f13efa286c");
    expect(platformHelpEdit(form).p_publish).toBe(true);
  });
});

describe("help article lifecycle", () => {
  it("requires confirmation for archive and revision", () => {
    const form = new FormData();
    form.set("id", "78fb8f23-5964-4128-b07b-d0f13efa286c");
    form.set("intent", "archive");
    expect(() => platformHelpLifecycle(form)).toThrow();
    form.set("confirm", "yes");
    expect(platformHelpLifecycle(form).p_intent).toBe("archive");
    form.set("intent", "revise");
    expect(platformHelpLifecycle(form).p_intent).toBe("revise");
    form.set("intent", "delete");
    expect(() => platformHelpLifecycle(form)).toThrow();
  });
});

it("requires explicit confirmation and restricts review intents", () => {
  const form = new FormData();
  form.set("id", "78fb8f23-5964-4128-b07b-d0f13efa286c");
  form.set("intent", "approve");
  expect(() => platformHelpReview(form)).toThrow();
  form.set("confirm", "yes");
  expect(platformHelpReview(form).p_intent).toBe("approve");
  form.set("intent", "publish");
  expect(() => platformHelpReview(form)).toThrow();
});
