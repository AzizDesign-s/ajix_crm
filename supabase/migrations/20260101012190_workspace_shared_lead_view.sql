-- One curated published definition per workspace; never stores any lead data or personal preferences.
create table private.workspace_shared_lead_views (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  preset text not null check (preset in ('high','urgent'))
);
alter table private.workspace_shared_lead_views enable row level security;
revoke all on private.workspace_shared_lead_views from public, anon, authenticated, service_role;

create function public.workspace_shared_lead_view(p_org uuid, p_operation text, p_preset text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  saved text;
begin
  if actor is null or not coalesce(private.crm_allowed(p_org,'leads','leads.read',false),false)
    or not exists (select 1 from public.organization_memberships m
      where m.organization_id=p_org and m.user_id=actor and m.status='active' and m.license_key='full')
    or not coalesce(private.workspace_field_visible(p_org,'lead','priority'),false)
    or not coalesce(private.workspace_field_visible(p_org,'lead','created_at'),false)
    then perform private.forbid(); end if;

  if p_operation = 'read' and p_preset is null then
    select v.preset into saved from private.workspace_shared_lead_views v where v.organization_id=p_org;
    return saved;
  end if;

  if coalesce((select auth.jwt())->>'aal','') <> 'aal2'
    or not coalesce(private.crm_allowed(p_org,'settings','settings.manage',true),false)
    then perform private.forbid(); end if;

  if p_operation = 'publish' and p_preset in ('high','urgent') then
    insert into private.workspace_shared_lead_views (organization_id,preset) values (p_org,p_preset)
      on conflict (organization_id) do update set preset=excluded.preset
      where workspace_shared_lead_views.preset is distinct from excluded.preset;
    if found then
      perform private.log_audit('organization',p_org,'shared_lead_view.published','workspace_shared_lead_views',p_org,null,null);
    end if;
    return p_preset;
  end if;

  if p_operation = 'unpublish' and p_preset is null then
    delete from private.workspace_shared_lead_views v where v.organization_id=p_org;
    if found then
      perform private.log_audit('organization',p_org,'shared_lead_view.unpublished','workspace_shared_lead_views',p_org,null,null);
    end if;
    return null;
  end if;

  raise exception 'Invalid shared Leads view.' using errcode='22023';
end;
$$;
revoke all on function public.workspace_shared_lead_view(uuid,text,text) from public, anon, authenticated, service_role;
grant execute on function public.workspace_shared_lead_view(uuid,text,text) to authenticated;
