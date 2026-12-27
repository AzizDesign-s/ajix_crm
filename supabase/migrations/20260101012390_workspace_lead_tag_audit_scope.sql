-- Organization audit.read is not a grant to inspect an otherwise hidden Lead tag.
-- Keep the existing audit authorization, then narrow only this event's SELECT
-- audience to users who may see the current Lead and its tag field. Platform
-- audit readers retain their existing independent audit authorization.
create policy workspace_lead_tag_audit_scope on public.audit_logs as restrictive
for select to authenticated using (
 scope<>'organization' or entity_type<>'lead' or action<>'record.tag_added'
 or private.has_platform_permission('audit.read')
 or public.workspace_lead_tag_list(organization_id,entity_id) is not null
);
