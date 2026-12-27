import { z } from "zod";
import { recordNoteEntity } from "./record-notes-model";

export const collaborationEntity = z.enum([...recordNoteEntity.options, "activity"]);
export type CollaborationTarget = {
  workspaceId: string;
  entity: z.infer<typeof collaborationEntity>;
  entityId: string;
};
export const collaborationItems = z.array(
  z.object({
    id: z.uuid(),
    parent: z.uuid().nullable(),
    mentions: z.array(z.string()),
    versions: z.number().int().nonnegative(),
  }),
);
export type CollaborationItem = z.infer<typeof collaborationItems>[number];
export const mentionPeople = z.array(z.object({ id: z.uuid(), name: z.string() })).max(200);
export type MentionPerson = z.infer<typeof mentionPeople>[number];
export const textVersions = z.array(z.object({ body: z.string(), replaced_at: z.string() })).max(20);
export type TextVersion = z.infer<typeof textVersions>[number];

/** Comments in their loaded order with replies, oldest first, directly under the comment they answer. */
export function threadComments<T extends { id: string; created_at: string }>(
  rows: readonly T[],
  items: readonly CollaborationItem[] | null,
) {
  const loaded = new Set(rows.map((row) => row.id));
  const parents = new Map(
    items?.flatMap((item) => (item.parent && loaded.has(item.parent) ? [[item.id, item.parent]] : [])),
  );
  return rows
    .filter((row) => !parents.has(row.id))
    .flatMap((row) => [
      { row, reply: false },
      ...rows
        .filter((other) => parents.get(other.id) === row.id)
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .map((other) => ({ row: other, reply: true })),
    ]);
}
