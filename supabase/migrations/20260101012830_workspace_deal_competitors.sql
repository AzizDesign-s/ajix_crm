-- Scoped, optional competitor names for each Deal. No raw client access or new permissions.
create table private.workspace_deal_competitors (
  organization_id uuid not null,
  deal_id uuid not null,
  names text[] not null default '{}',
  revision integer not null default 1 check(revision between 1 and 2147483647),
  primary key(organization_id,deal_id),
  foreign key(organization_id,deal_id) references public.deals(organization_id,id) on delete cascade,
  check(cardinality(names)<=10)
);
alter table private.workspace_deal_competitors enable row level security;
revoke all on private.workspace_deal_competitors from public,anon,authenticated,service_role;

create function private.workspace_deal_competitors_allowed(p_org uuid,p_deal uuid,p_write boolean)
returns boolean language sql stable security definer set search_path='' as $$
  select private.has_full_workspace_membership(p_org) is true
    and private.workspace_field_visible(p_org,'deal','id') is true
    and private.workspace_field_visible(p_org,'deal','competitors') is true
    and exists(select 1 from public.deals d where d.organization_id=p_org and d.id=p_deal and d.deleted_at is null
      and private.crm_can(p_org,'deals','deals.read',d.owner_id,false) is true)
    and (not p_write or (
      private.crm_parent_access(p_org,'deal',p_deal,true) is true
      and exists(select 1 from public.organization_memberships m
        join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
        where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full'
        and (r.is_superuser or not exists(select 1 from public.field_permissions f
          where f.organization_id=p_org and f.role_id=r.id and f.entity='deal' and f.field='competitors'
            and f.access in ('hidden','read'))))
    ));
$$;
revoke all on function private.workspace_deal_competitors_allowed(uuid,uuid,boolean) from public,anon,authenticated,service_role;

create function public.workspace_deal_competitors(p_org uuid,p_deal uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_names text[]; v_revision integer;
begin
  if private.workspace_deal_competitors_allowed(p_org,p_deal,false) is not true then return null; end if;
  select names,revision into v_names,v_revision from private.workspace_deal_competitors where organization_id=p_org and deal_id=p_deal;
  return jsonb_build_object('names',coalesce(v_names,array[]::text[]),'revision',coalesce(v_revision,0),
    'editable',private.workspace_deal_competitors_allowed(p_org,p_deal,true) is true);
end; $$;
revoke all on function public.workspace_deal_competitors(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_deal_competitors(uuid,uuid) to authenticated;

create function public.save_workspace_deal_competitors(p_org uuid,p_deal uuid,p_expected integer,p_names text[])
returns text language plpgsql volatile security definer set search_path='' as $$
declare v_names text[]; v_current text[]; v_revision integer;
begin
  if private.workspace_deal_competitors_allowed(p_org,p_deal,true) is not true then perform private.forbid(); end if;
  if p_expected is null or p_expected<0 or p_names is null or cardinality(p_names)>10
    or coalesce(array_ndims(p_names),1)<>1 or exists(select 1 from unnest(p_names) n where n is null or char_length(btrim(n)) not between 1 and 120 or n ~ '[[:cntrl:]]')
    then return 'invalid'; end if;
  select coalesce(array_agg(btrim(n) order by ord),array[]::text[]) into v_names from unnest(p_names) with ordinality x(n,ord);
  if (select count(distinct lower(n)) from unnest(v_names) n)<>cardinality(v_names) then return 'invalid'; end if;
  perform 1 from public.deals where organization_id=p_org and id=p_deal and deleted_at is null for update;
  if not found or private.workspace_deal_competitors_allowed(p_org,p_deal,true) is not true then perform private.forbid(); end if;
  select names,revision into v_current,v_revision from private.workspace_deal_competitors where organization_id=p_org and deal_id=p_deal;
  if p_expected<>coalesce(v_revision,0) then return 'conflict'; end if;
  if v_names=coalesce(v_current,array[]::text[]) then return 'unchanged'; end if;
  if v_revision=2147483647 then return 'conflict'; end if;
  insert into private.workspace_deal_competitors as previous(organization_id,deal_id,names,revision) values(p_org,p_deal,v_names,1)
    on conflict(organization_id,deal_id) do update set names=excluded.names,revision=previous.revision+1;
  perform private.log_audit('organization',p_org,'deal.competitors_changed','deals',p_deal,null,
    jsonb_build_object('previous_count',cardinality(coalesce(v_current,array[]::text[])),'count',cardinality(v_names)));
  return 'saved';
end; $$;
revoke all on function public.save_workspace_deal_competitors(uuid,uuid,integer,text[]) from public,anon,authenticated,service_role;
grant execute on function public.save_workspace_deal_competitors(uuid,uuid,integer,text[]) to authenticated;
