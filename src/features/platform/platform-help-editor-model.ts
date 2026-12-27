import { z } from "zod";
const title = z.string().trim().min(1).max(140);
const body = z.string().trim().min(1).max(12000);
const article = z.object({
  id: z.uuid(),
  title_en: title,
  title_ar: title,
  body_en: body,
  body_ar: body,
  published_at: z.string().nullable(),
  archived_at: z.string().nullable().optional(),
  revises_id: z.uuid().nullable().optional(),
  review_state: z.enum(["draft", "submitted", "changes_requested", "approved"]).optional(),
  review_generation: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
  audience: z.enum(["internal", "workspace"]).optional(),
  may_review: z.boolean().optional(),
});
export const platformHelpArticles = z.array(article);
export type PlatformHelpArticle = z.infer<typeof article>;
export function platformHelpEdit(form: FormData) {
  const id = form.get("id") || null;
  if (form.get("intent") === "publish") {
    if (form.get("confirm") !== "yes") throw new Error("Confirmation required");
    return {
      p_id: z.uuid().parse(id),
      p_title_en: null,
      p_title_ar: null,
      p_body_en: null,
      p_body_ar: null,
      p_publish: true,
    };
  }
  return {
    p_id: z.uuid().nullable().parse(id),
    p_title_en: title.parse(form.get("title_en")),
    p_title_ar: title.parse(form.get("title_ar")),
    p_body_en: body.parse(form.get("body_en")),
    p_body_ar: body.parse(form.get("body_ar")),
    p_publish: false,
  };
}

export function platformHelpLifecycle(form: FormData) {
  if (form.get("confirm") !== "yes") throw new Error("Confirmation required");
  return {
    p_id: z.uuid().parse(form.get("id")),
    p_intent: z.enum(["archive", "revise"]).parse(form.get("intent")),
    p_confirm: true,
  };
}

export function platformHelpReview(form: FormData) {
  if (form.get("confirm") !== "yes") throw new Error("Confirmation required");
  return {
    p_id: z.uuid().parse(form.get("id")),
    p_intent: z.enum(["submit", "approve", "request_changes"]).parse(form.get("intent")),
    p_confirm: true,
  };
}
