-- Workspace display formats, search across every activity kind, deal import and the full workspace export record.

-- 1. Null means nobody has chosen yet, so existing workspaces keep the look they have today.
alter table public.organization_settings
  add column display_date text check (display_date in ('auto','dmy','mdy','iso')),
  add column display_time text check (display_time in ('auto','h12','h24')),
  add column display_number text check (display_number in ('auto','comma','dot','space'));

create function public.workspace_save_display_formats(p_org uuid,p_date text,p_time text,p_number text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if (select auth.uid()) is null or not private.crm_allowed(p_org,'settings','settings.manage',true)
    then perform private.forbid(); end if;
  if (p_date in ('auto','dmy','mdy','iso') and p_time in ('auto','h12','h24')
      and p_number in ('auto','comma','dot','space')) is not true
    then raise exception 'Invalid display formats' using errcode='22023'; end if;
  update public.organization_settings s set display_date=p_date,display_time=p_time,display_number=p_number,
    updated_by=(select auth.uid()) where s.organization_id=p_org;
  if not found then perform private.forbid(); end if;
end; $$;
revoke all on function public.workspace_save_display_formats(uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_save_display_formats(uuid,text,text,text) to authenticated;

-- 2. Calls, meetings, follow-ups, reminders, emails and messages. Tasks stay in global_search.
create function public.workspace_activity_search(p_org uuid,p_query text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_pattern text;
begin
  if p_query is null or char_length(btrim(p_query)) < 2 then return '[]'::jsonb; end if;
  if (select auth.uid()) is null or private.has_full_workspace_membership(p_org) is not true
    or coalesce(private.org_access_level(p_org),'') not in ('read','write') then perform private.forbid(); end if;
  if not (private.workspace_field_visible(p_org,'activity','subject') and private.workspace_field_visible(p_org,'activity','type'))
    then return '[]'::jsonb; end if;
  v_pattern := '%' || replace(replace(replace(left(btrim(p_query),80),'\','\\'),'%','\%'),'_','\_') || '%';
  return coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'label',x.subject,'type',x.type) order by x.updated_at desc,x.id) from (
    select a.id,a.subject,a.type,a.updated_at from public.activities a
    where a.organization_id=p_org and a.deleted_at is null and a.type<>'task'
      and private.crm_can(p_org,'activities','activities.read',a.owner_id,false) and a.subject ilike v_pattern
    order by a.updated_at desc,a.id limit 5) x),'[]'::jsonb);
end; $$;
revoke all on function public.workspace_activity_search(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_activity_search(uuid,text) to authenticated;

-- 3. Deal import. No role receives the permission here; administrators grant it in the role editor.
insert into public.permissions(key,module_key,action,description,supports_scope,sort_order)
values('deals.import','deals','import','Import deals',false,75) on conflict(key) do nothing;
alter table public.import_jobs drop constraint import_jobs_entity_check;
alter table public.import_jobs add constraint import_jobs_entity_check
  check (entity in ('lead','contact','company','product','deal'));

-- 4. A full export is recorded before the file is handed over. Owners with two-factor sign-in only.
create function public.workspace_log_full_export(p_org uuid,p_counts jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
  if (select auth.uid()) is null or coalesce((select auth.jwt())->>'aal','')<>'aal2'
    or private.has_full_workspace_membership(p_org) is not true
    or coalesce(private.org_access_level(p_org),'') not in ('read','write')
    or not exists(select 1 from public.organization_memberships m
      join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
      where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and r.is_superuser)
    then perform private.forbid(); end if;
  if jsonb_typeof(p_counts) is distinct from 'object' or octet_length(p_counts::text)>2000
    or exists(select 1 from jsonb_each(p_counts) e where e.key !~ '^[a-z_]{1,40}$' or jsonb_typeof(e.value)<>'number')
    then raise exception 'Invalid export counts' using errcode='22023'; end if;
  perform private.log_audit('organization',p_org,'data.exported','workspace',null,
    'Full workspace export',jsonb_build_object('rows',p_counts));
end; $$;
revoke all on function public.workspace_log_full_export(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.workspace_log_full_export(uuid,jsonb) to authenticated;
