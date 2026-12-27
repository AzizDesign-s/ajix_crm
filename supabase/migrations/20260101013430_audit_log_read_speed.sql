-- The audit log checked access again for every row, so an organization with a few thousand entries could no
-- longer open it. The same access is now worked out once per query. What each person may read is unchanged.
create function private.audit_log_orgs() returns setof uuid
language sql stable security definer set search_path='' as $$
 select m.organization_id from public.organization_memberships m
 where m.user_id=(select auth.uid()) and m.status='active'
  and private.crm_allowed(m.organization_id,'settings','audit.read',false)
$$;

-- Of those, the organizations whose internal quotation notes this person may also see.
create function private.audit_log_note_orgs() returns setof uuid
language sql stable security definer set search_path='' as $$
 select o.id from private.audit_log_orgs() o(id)
 where private.workspace_field_visible(o.id,'quotation','internal_notes')
$$;

revoke all on function private.audit_log_orgs(),private.audit_log_note_orgs() from public,anon,authenticated,service_role;
grant execute on function private.audit_log_orgs(),private.audit_log_note_orgs() to authenticated;

alter policy audit_logs_select on public.audit_logs using (
 (select private.has_platform_permission('audit.read'))
 or (scope='organization' and organization_id is not null and organization_id in (select private.audit_log_orgs()))
);

alter policy quotation_note_audit_scope on public.audit_logs using (
 scope<>'organization' or action<>'quotation.revised' or summary is null
 or (select private.has_platform_permission('audit.read'))
 or organization_id in (select private.audit_log_note_orgs())
);

alter policy workspace_lead_tag_audit_scope on public.audit_logs using (
 scope<>'organization' or entity_type<>'lead' or action<>'record.tag_added'
 or (select private.has_platform_permission('audit.read'))
 or public.workspace_lead_tag_list(organization_id,entity_id) is not null
);
