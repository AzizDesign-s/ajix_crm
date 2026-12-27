-- Mentions, earlier versions and replies can only point at notes and comments of the same organization.
alter table public.notes add constraint notes_organization_id_id_key unique(organization_id,id);
alter table private.workspace_activity_comments add constraint workspace_activity_comments_organization_id_id_key unique(organization_id,id);
alter table private.workspace_activity_comments drop constraint workspace_activity_comments_parent_id_fkey,
 add constraint workspace_activity_comments_parent_fkey foreign key(organization_id,parent_id)
  references private.workspace_activity_comments(organization_id,id) on delete cascade;
alter table private.workspace_mentions drop constraint workspace_mentions_note_id_fkey, drop constraint workspace_mentions_comment_id_fkey,
 add constraint workspace_mentions_note_fkey foreign key(organization_id,note_id) references public.notes(organization_id,id) on delete cascade,
 add constraint workspace_mentions_comment_fkey foreign key(organization_id,comment_id) references private.workspace_activity_comments(organization_id,id) on delete cascade;
alter table private.workspace_text_versions drop constraint workspace_text_versions_note_id_fkey, drop constraint workspace_text_versions_comment_id_fkey,
 add constraint workspace_text_versions_note_fkey foreign key(organization_id,note_id) references public.notes(organization_id,id) on delete cascade,
 add constraint workspace_text_versions_comment_fkey foreign key(organization_id,comment_id) references private.workspace_activity_comments(organization_id,id) on delete cascade;
