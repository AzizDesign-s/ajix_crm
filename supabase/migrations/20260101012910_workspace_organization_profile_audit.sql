-- Customer-visible, metadata-only profile history. The original platform audit
-- remains unchanged; do not expose platform-only events or private field values.
create function private.audit_workspace_organization_profile()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_fields jsonb; v_old jsonb; v_new jsonb;
begin
  if auth.uid() is null or not private.crm_allowed(new.id,'settings','settings.manage',true)
     or private.workflow_allowed('purge') then return new; end if;
  v_old:=to_jsonb(old); v_new:=to_jsonb(new);
  select coalesce(jsonb_agg(k order by k),'[]'::jsonb) into v_fields
    from unnest(array['name','industry','contact_name','contact_email','contact_phone','website','city','address',
      'tax_registration_number','timezone','currency','default_locale','branding']) k
    where (v_old->k) is distinct from (v_new->k);
  if v_fields <> '[]'::jsonb then
    perform private.log_audit('organization',new.id,'workspace.organization_profile.updated',
      'workspace_organization_profile',new.id,null,jsonb_build_object('fields',v_fields));
  end if;
  return new;
end;
$$;
revoke all on function private.audit_workspace_organization_profile() from public,anon,authenticated,service_role;
create trigger workspace_organization_profile_audit after update on public.organizations
  for each row execute function private.audit_workspace_organization_profile();
