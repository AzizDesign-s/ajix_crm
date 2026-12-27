-- Require the revision the user actually reviewed for every ordinary lead archive/restore.
create or replace function public.workspace_archived_leads(p_org uuid,p_offset int default 0,p_limit int default 25)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare result jsonb;
  name_allowed boolean;
begin
  if not private.lead_archive_access(p_org,false)
    or not exists(select 1 from public.organization_memberships m where m.organization_id=p_org
      and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full')
  then perform private.forbid(); end if;
  name_allowed := private.workspace_field_visible(p_org,'lead','full_name')
    and private.workspace_field_visible(p_org,'lead','first_name')
    and private.workspace_field_visible(p_org,'lead','last_name');
  with visible as (
    select l.id,l.archived_at,l.updated_at,l.full_name,l.owner_id,l.status_id,l.converted_at
    from public.leads l
    where l.organization_id=p_org and l.deleted_at is null and l.archived_at is not null
      and private.crm_can(p_org,'leads','leads.read',l.owner_id,false)
  ), page as (
    select id,archived_at,updated_at as revision,case when name_allowed then full_name end as name,
      case when private.lead_archive_access(p_org,true) and private.crm_can(p_org,'leads','leads.update',owner_id,true)
        then private.lead_restore_block(p_org,id,owner_id,status_id,converted_at) else 'access' end as blocked
    from visible
    order by archived_at desc,id desc
    offset greatest(0,least(20000,coalesce(p_offset,0))) limit greatest(1,least(100,coalesce(p_limit,25)))
  )
  select jsonb_build_object('total',(select count(*) from visible),'rows',coalesce(
    (select jsonb_agg(to_jsonb(p) order by p.archived_at desc,p.id desc) from page p),'[]'::jsonb)) into result;
  return result;
end;
$$;

alter function public.workspace_set_lead_archive(uuid,uuid[],text) set schema private;
revoke all on function private.workspace_set_lead_archive(uuid,uuid[],text) from public,anon,authenticated,service_role;

create function public.workspace_lead_archive_state(p_org uuid,p_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare l public.leads%rowtype; can_update boolean; blocked text;
begin
 if not private.lead_archive_access(p_org,false) then return null; end if;
 select * into l from public.leads where organization_id=p_org and id=p_id and deleted_at is null
 and private.crm_can(p_org,'leads','leads.read',owner_id,false);
 if not found then return null; end if;
 can_update:=private.lead_archive_access(p_org,true) and private.crm_can(p_org,'leads','leads.update',l.owner_id,true);
 if l.converted_at is not null or exists(select 1 from public.lead_conversions c where c.organization_id=p_org and c.lead_id=l.id) then
   can_update:=false; blocked:='converted';
 elsif l.archived_at is not null and can_update then blocked:=private.lead_restore_block(p_org,l.id,l.owner_id,l.status_id,l.converted_at);
 end if;
 return jsonb_build_object('archived_at',l.archived_at,'revision',l.updated_at,'can_change',can_update,'blocked',blocked);
end; $$;
revoke all on function public.workspace_lead_archive_state(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_lead_archive_state(uuid,uuid) to authenticated;

create function private.set_lead_archive_revision(p_org uuid,p_id uuid,p_expected timestamptz,p_archive boolean)
returns text language plpgsql security definer set search_path='' as $$
declare l public.leads%rowtype;
begin
 if p_expected is null or p_archive is null or not private.lead_archive_access(p_org,false) or not private.lead_archive_access(p_org,true) then perform private.forbid(); end if;
 select * into l from public.leads where organization_id=p_org and id=p_id and deleted_at is null
 and private.crm_can(p_org,'leads','leads.read',owner_id,false)
 and private.crm_can(p_org,'leads','leads.update',owner_id,true) for update;
 if not found or not private.crm_can(p_org,'leads','leads.read',l.owner_id,false) or not private.crm_can(p_org,'leads','leads.update',l.owner_id,true) then return 'blocked'; end if;
 if l.updated_at is distinct from p_expected then return 'conflict'; end if;
 if l.converted_at is not null or exists(select 1 from public.lead_conversions c where c.organization_id=p_org and c.lead_id=l.id) then return 'blocked'; end if;
 if (l.archived_at is not null)=p_archive then return 'unchanged'; end if;
 if private.workspace_set_lead_archive(p_org,array[p_id],case when p_archive then 'archive' else 'restore' end)=1 then return 'saved'; end if;
 return 'blocked';
end; $$;
revoke all on function private.set_lead_archive_revision(uuid,uuid,timestamptz,boolean) from public,anon,authenticated,service_role;

create function public.set_workspace_lead_archive(p_org uuid,p_id uuid,p_expected timestamptz,p_archive boolean)
returns text language plpgsql security definer set search_path='' as $$
begin
 if not private.lead_archive_access(p_org,false) or not private.lead_archive_access(p_org,true) then perform private.forbid(); end if;
 perform 1 from public.organization_memberships m join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
 where m.organization_id=p_org and m.user_id=auth.uid() and m.status='active' and m.license_key='full' for share of m,r;
 if not found then perform private.forbid(); end if;
 return private.set_lead_archive_revision(p_org,p_id,p_expected,p_archive);
end; $$;
revoke all on function public.set_workspace_lead_archive(uuid,uuid,timestamptz,boolean) from public,anon,authenticated,service_role;
grant execute on function public.set_workspace_lead_archive(uuid,uuid,timestamptz,boolean) to authenticated;

create function public.workspace_bulk_lead_archive(p_org uuid,p_items jsonb,p_archive boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare item record; requested int; updated int:=0; unchanged int:=0; result text;
begin
 if p_items is null or jsonb_typeof(p_items)<>'array' or p_archive is null then perform private.fail('Invalid lead archive request.'); end if;
 requested:=jsonb_array_length(p_items);
 if requested not between 1 and 500 then perform private.fail('Invalid lead archive request.'); end if;
 if exists(select 1 from jsonb_to_recordset(p_items) as x(id uuid,revision timestamptz) where x.id is null or x.revision is null)
 or (select count(distinct x.id) from jsonb_to_recordset(p_items) as x(id uuid,revision timestamptz))<>requested then perform private.fail('Invalid lead archive request.'); end if;
 if not private.lead_archive_access(p_org,false) or not private.lead_archive_access(p_org,true) then perform private.forbid(); end if;
 perform 1 from public.organization_memberships m join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
 where m.organization_id=p_org and m.user_id=auth.uid() and m.status='active' and m.license_key='full' for share of m,r;
 if not found then perform private.forbid(); end if;
 for item in select x.id,x.revision from jsonb_to_recordset(p_items) as x(id uuid,revision timestamptz) order by x.id loop
   result:=private.set_lead_archive_revision(p_org,item.id,item.revision,p_archive);
   if result='saved' then updated:=updated+1; elsif result='unchanged' then unchanged:=unchanged+1; end if;
 end loop;
 return jsonb_build_object('requested',requested,'updated',updated,'unchanged',unchanged,'skipped',requested-updated-unchanged);
end; $$;
revoke all on function public.workspace_bulk_lead_archive(uuid,jsonb,boolean) from public,anon,authenticated,service_role;
grant execute on function public.workspace_bulk_lead_archive(uuid,jsonb,boolean) to authenticated;
