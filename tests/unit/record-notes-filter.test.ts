import { expect, it } from "vitest";
import { filterLoadedRecordNotes, type RecordNotesProjection } from "@/features/records/record-notes-model";

const rows: RecordNotesProjection["rows"] = [
  {
    id: "note-1",
    body: "Call ACME tomorrow",
    pinned: true,
    mine: false,
    authorId: "author-1",
    createdAt: "2026-12-23T00:00:00Z",
    updatedAt: "2026-12-23T00:00:00Z",
  },
  {
    id: "note-2",
    body: "متابعة العميل",
    pinned: false,
    mine: true,
    authorId: "author-2",
    createdAt: "2026-12-23T00:00:00Z",
    updatedAt: "2026-12-23T00:00:00Z",
  },
];

it("filters visible loaded note text literally and preserves ordering", () => {
  expect(filterLoadedRecordNotes(rows, "  acme ", "all", "en")).toEqual([rows[0]]);
  expect(filterLoadedRecordNotes(rows, "العميل", "all", "ar")).toEqual([rows[1]]);
  expect(filterLoadedRecordNotes(rows, "", "all", "en")).toEqual(rows);
  expect(filterLoadedRecordNotes(rows, "author-1", "all", "en")).toEqual([]);
  expect(filterLoadedRecordNotes(rows, ".*", "all", "en")).toEqual([]);
});

it("combines pin and own-note filters with loaded body search", () => {
  expect(filterLoadedRecordNotes(rows, "ACME", "pinned", "en")).toEqual([rows[0]]);
  expect(filterLoadedRecordNotes(rows, "ACME", "mine", "en")).toEqual([]);
  expect(filterLoadedRecordNotes(rows, "", "mine", "ar")).toEqual([rows[1]]);
});
