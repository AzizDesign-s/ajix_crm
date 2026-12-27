-- Attachments are granted column by column. Signed-in people may set the note when adding a file and read it later;
-- it cannot be changed afterwards, and the note guard and row security still decide which files are allowed.
grant select(note_id),insert(note_id) on public.attachments to authenticated;
