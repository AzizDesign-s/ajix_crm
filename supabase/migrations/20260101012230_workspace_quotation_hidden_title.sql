-- A hidden quotation title has a number/status-only fallback, not a raw content variant.
create function private.workspace_quotation_title_allowed(p_org uuid,p_write boolean)
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce((
    select r.is_superuser or not exists (
      select 1 from public.field_permissions f where f.organization_id=m.organization_id
        and f.role_id=m.role_id and f.entity='quotation' and f.field='title'
        and (f.access='hidden' or (p_write and f.access='read'))
    )
    from public.organization_memberships m join public.organization_roles r
      on r.organization_id=m.organization_id and r.id=m.role_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full'
  ),false);
$$;
revoke all on function private.workspace_quotation_title_allowed(uuid,boolean) from public,anon,authenticated,service_role;

create or replace function private.quotation_raw_visible(p_org uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select (private.quotation_pricing_allowed(p_org,false) and private.workspace_quotation_title_allowed(p_org,false))
    or (not exists (
      select 1 from public.organization_memberships m
      where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active'
    ) and private.has_support_access(p_org,'quotations'));
$$;

-- Keep the private note accessor out of number-only mode, including its user-authored revisions.
create or replace function private.workspace_quotation_note_access(p_org uuid,p_write boolean)
returns boolean language sql stable security definer set search_path='' as $$
  select private.workspace_quotation_title_allowed(p_org,false)
    and private.workspace_field_visible(p_org,'quotation','internal_notes') and (not p_write or not exists(
    select 1 from public.organization_memberships m join public.organization_roles r
      on r.organization_id=m.organization_id and r.id=m.role_id
    join public.field_permissions f on f.organization_id=m.organization_id and f.role_id=m.role_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and not r.is_superuser
      and f.entity='quotation' and f.field='internal_notes' and f.access='read'
  ));
$$;

create function private.guard_quotation_title_update()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.title is distinct from old.title and (select auth.uid()) is not null
    and private.workspace_quotation_title_allowed(old.organization_id,true) is not true
  then perform private.forbid(); end if;
  return new;
end; $$;
revoke all on function private.guard_quotation_title_update() from public,anon,authenticated,service_role;
create trigger zz_quote_title_write_scope before update of title on public.quotations
for each row execute function private.guard_quotation_title_update();

create or replace function public.create_quotation(p_org uuid,p_payload jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
begin
  if private.quotation_pricing_allowed(p_org,true) is not true
    or private.workspace_quotation_title_allowed(p_org,true) is not true then perform private.forbid(); end if;
  perform private.require_quotation_note_input(p_org,p_payload);
  return private.create_quotation(p_org,p_payload);
end; $$;

create or replace function public.save_quotation_draft(p_quotation_id uuid,p_payload jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare v_org uuid;
begin
  perform private.require_quotation_pricing(p_quotation_id,true);
  select q.organization_id into v_org from public.quotations q where q.id=p_quotation_id and q.deleted_at is null
    and private.crm_can(q.organization_id,'quotations','quotations.update',q.owner_id,true) for update;
  if not found then perform private.forbid(); end if;
  -- Do not allow a caller who cannot read the current value to test guesses through this endpoint.
  if p_payload?'title' and private.workspace_quotation_title_allowed(v_org,false) is not true
    then perform private.forbid(); end if;
  perform private.require_quotation_note_input(v_org,p_payload);
  perform private.save_quotation_draft(p_quotation_id,p_payload);
end; $$;
