-- Per-user, view-only table columns. No saved lists, row IDs, or search strings.
create table private.optimus_table_layouts (
  user_id uuid not null references auth.users(id) on delete cascade,
  table_key text not null check (table_key in ('modules','announcements')),
  revision integer not null default 0,
  layout jsonb not null default '{"order":[],"hidden":[],"pinned":null}'::jsonb,
  primary key (user_id,table_key)
);
alter table private.optimus_table_layouts enable row level security;
revoke all on private.optimus_table_layouts from public,anon,authenticated;

create function private.require_optimus_table(p_table text)
returns void language plpgsql stable security definer set search_path = '' as $$
declare permission_key text := case p_table when 'modules' then 'modules.read' when 'announcements' then 'announcements.manage' end;
begin
  if permission_key is null or not private.has_platform_permission(permission_key) then perform private.forbid(); end if;
end;
$$;

create function public.read_optimus_table_layout(p_table text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  perform private.require_optimus_table(p_table);
  select jsonb_build_object('revision',v.revision,'layout',v.layout) into result
  from private.optimus_table_layouts v where v.user_id=(select auth.uid()) and v.table_key=p_table;
  return coalesce(result,'{"revision":0,"layout":{"order":[],"hidden":[],"pinned":null}}'::jsonb);
end;
$$;

create function public.save_optimus_table_layout(p_table text,p_revision integer,p_layout jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  allowed jsonb := case p_table
    when 'modules' then '["module","category","status","usage","dependencies","actions"]'
    when 'announcements' then '["title","status","kind","audience","schedule","actions"]'
    end::jsonb;
  required text[] := case p_table when 'modules' then array['module','actions'] else array['title','actions'] end;
begin
  perform private.require_optimus_table(p_table);
  if p_revision is null or p_revision < 0 or jsonb_typeof(p_layout) is distinct from 'object'
    or pg_column_size(p_layout)>512 or (p_layout-'order'-'hidden'-'pinned') <> '{}'::jsonb
    or jsonb_typeof(p_layout->'order') is distinct from 'array'
    or jsonb_typeof(p_layout->'hidden') is distinct from 'array'
    or not (p_layout ? 'pinned')
  then perform private.fail('Invalid table layout.'); end if;

  if jsonb_array_length(p_layout->'order') > 6 or jsonb_array_length(p_layout->'hidden') > 6
    or not (allowed @> (p_layout->'order')) or not (allowed @> (p_layout->'hidden'))
    or jsonb_array_length(p_layout->'order') <> (select count(distinct v) from jsonb_array_elements(p_layout->'order') v)
    or jsonb_array_length(p_layout->'hidden') <> (select count(distinct v) from jsonb_array_elements(p_layout->'hidden') v)
    or (p_layout->'hidden') ?| required
    or ((p_layout->'pinned') <> 'null'::jsonb and (
      not (allowed @> jsonb_build_array(p_layout->'pinned'))
      or (p_layout->'hidden') @> jsonb_build_array(p_layout->'pinned')
    ))
  then perform private.fail('Invalid table layout.'); end if;

  insert into private.optimus_table_layouts(user_id,table_key) values ((select auth.uid()),p_table) on conflict do nothing;
  update private.optimus_table_layouts v set layout=p_layout,revision=v.revision+1
  where v.user_id=(select auth.uid()) and v.table_key=p_table and v.revision=p_revision;
  if not found then raise exception 'Table layout has changed.' using errcode='40001'; end if;
  return jsonb_build_object('revision',p_revision+1,'layout',p_layout);
end;
$$;
revoke all on function private.require_optimus_table(text) from public,anon,authenticated;
revoke all on function public.read_optimus_table_layout(text), public.save_optimus_table_layout(text,integer,jsonb) from public,anon,authenticated;
grant execute on function public.read_optimus_table_layout(text), public.save_optimus_table_layout(text,integer,jsonb) to authenticated;
