import { z } from "zod";
import type { CollaborationItem } from "./collaboration-model";
export const recordNoteEntity = z.enum(["lead", "contact", "company", "deal", "quotation"]);
export type RecordNoteEntity = z.infer<typeof recordNoteEntity>;
const time = z.iso.datetime({ offset: true });
const note = z.strictObject({
  id: z.uuid(),
  body: z.string().min(1).max(20000),
  pinned: z.boolean(),
  authorId: z.uuid().nullable(),
  mine: z.boolean(),
  createdAt: time,
  updatedAt: time,
});
export const recordNotesProjection = z.strictObject({ editable: z.boolean(), rows: z.array(note).max(50) });
export type RecordNotesProjection = z.infer<typeof recordNotesProjection>;
/** Loaded notes plus mentions and edit history, which are null when the database does not support them yet. */
export type NoteFile = { id: string; name: string; size: number };
export type LoadedRecordNotes = RecordNotesProjection & {
  collaboration: CollaborationItem[] | null;
  /** Files by note id; null when the database does not support them yet. */
  files?: Record<string, NoteFile[]> | null;
};

export type RecordNoteFilter = "all" | "pinned" | "mine";

export function filterLoadedRecordNotes(
  rows: RecordNotesProjection["rows"],
  keyword: string,
  filter: RecordNoteFilter,
  locale: string,
) {
  const normalize = (text: string) => text.normalize("NFKC").toLocaleLowerCase(locale === "ar" ? "ar" : "en");
  const query = normalize(keyword.trim().slice(0, 120));
  return rows.filter((row) => {
    if (filter === "pinned" && !row.pinned) return false;
    if (filter === "mine" && !row.mine) return false;
    return !query || normalize(row.body).includes(query);
  });
}
const base = z.strictObject({ workspaceId: z.uuid(), entity: recordNoteEntity, entityId: z.uuid(), noteId: z.uuid() });
export const recordNoteMutation = z.discriminatedUnion("operation", [
  base.extend({ operation: z.literal("add"), body: z.string().trim().min(1).max(20000) }),
  base.extend({ operation: z.literal("edit"), body: z.string().trim().min(1).max(20000), expected: time }),
  base.extend({ operation: z.literal("pin"), pinned: z.boolean(), expected: time }),
  base.extend({ operation: z.literal("remove"), expected: time }),
]);
export const recordNoteModule = {
  lead: "leads",
  contact: "contacts",
  company: "companies",
  deal: "deals",
  quotation: "quotations",
} as const;
