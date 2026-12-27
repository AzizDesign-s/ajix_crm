import { z } from "zod";

const datetime = z.iso.datetime({ offset: true });
export const privateTaskCommentRows = z.strictObject({
  editable: z.boolean(),
  rows: z
    .array(
      z.strictObject({
        id: z.uuid(),
        body: z.string().min(1).max(2000),
        created_at: datetime,
        updated_at: datetime,
      }),
    )
    .max(50),
});
const base = { workspace: z.uuid(), task: z.uuid(), comment: z.uuid() };
export const privateTaskCommentRequest = z.discriminatedUnion("operation", [
  z.strictObject({ ...base, operation: z.literal("add"), body: z.string().trim().min(1).max(2000) }),
  z.strictObject({
    ...base,
    operation: z.literal("edit"),
    body: z.string().trim().min(1).max(2000),
    expected: datetime,
  }),
  z.strictObject({ ...base, operation: z.literal("remove"), expected: datetime }),
]);
export type LitePrivateComments = z.infer<typeof privateTaskCommentRows>;
