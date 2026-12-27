import { z } from "zod";
export const activityCommentsSchema = z.strictObject({
  editable: z.boolean(),
  rows: z
    .array(
      z.strictObject({
        id: z.uuid(),
        author_id: z.uuid().nullable(),
        body: z.string().max(2000),
        created_at: z.string(),
        updated_at: z.string(),
        mine: z.boolean(),
      }),
    )
    .max(50),
});
export type ActivityComment = z.infer<typeof activityCommentsSchema>["rows"][number] & { author: string | null };

export function filterLoadedActivityComments(
  rows: ActivityComment[],
  keyword: string,
  mineOnly: boolean,
  locale: string,
) {
  const normalize = (text: string) => text.normalize("NFKC").toLocaleLowerCase(locale === "ar" ? "ar" : "en");
  const query = normalize(keyword.trim().slice(0, 120));
  return rows.filter((row) => (!mineOnly || row.mine) && (!query || normalize(row.body).includes(query)));
}

export function shouldClearActivityCommentDraft(
  operation: "add" | "edit" | "remove",
  removedId: string | undefined,
  editingId: string | undefined,
) {
  return operation !== "remove" || (editingId !== undefined && editingId === removedId);
}
