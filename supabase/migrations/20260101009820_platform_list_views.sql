-- Private, per-account list preferences. No changes to list access or data.
create table private.platform_list_views (
  user_id uuid not null references auth.users(id) on delete cascade,
  area text not null check (area in ('audit','organizations','billing','subscriptions')),
  revision integer not null default 0,
  views jsonb not null default '[]'::jsonb,
  primary key (user_id, area)
);
alter table private.platform_list_views enable row level security;
revoke all on private.platform_list_views from public, anon, authenticated;

create function private.check_platform_list_area(p_area text)
returns void language plpgsql stable security definer set search_path = '' as $$
declare permission_key text := case p_area
  when 'audit' then 'audit.read' when 'organizations' then 'organizations.read'
  when 'billing' then 'billing.read' when 'subscriptions' then 'subscriptions.read' end;
begin
  if permission_key is null or not private.has_platform_permission(permission_key)
    then perform private.forbid(); end if;
end;
$$;

create function public.read_platform_list_views(p_area text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  perform private.check_platform_list_area(p_area);
  select jsonb_build_object('revision',v.revision,'views',v.views) into result
  from private.platform_list_views v where v.area = p_area and v.user_id = (select auth.uid());
  return coalesce(result, '{"revision":0,"views":[]}'::jsonb);
end;
$$;

create function public.save_platform_list_views(p_area text, p_revision integer, p_views jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  item jsonb;
  filter record;
  allowed jsonb := case p_area
    when 'audit' then '{"scope":["platform","organization"],"actor_type":["platform","user","support","system","integration"]}'
    when 'organizations' then '{"status":["active","suspended","offboarding","archived"],"sort":["name"],"dir":["asc","desc"]}'
    when 'billing' then '{"status":["draft","issued","partially_paid","paid","overdue","void"],"order":["due","balance"]}'
    when 'subscriptions' then '{"status":["trialing","active","grace","suspended","expired","cancelled"],"cycle":["monthly","annual","custom"],"order":["latest","newest"],"deadline":["past","7","30","90"]}'
    end::jsonb;
begin
  perform private.check_platform_list_area(p_area);
  if p_revision is null or p_revision < 0 or jsonb_typeof(p_views) is distinct from 'array'
    then perform private.fail('Invalid saved views.'); end if;
  if jsonb_array_length(p_views) > 5 or pg_column_size(p_views) > 2500
    then perform private.fail('Invalid saved views.'); end if;
  for item in select value from jsonb_array_elements(p_views) loop
    if jsonb_typeof(item) is distinct from 'object' or (item - 'name' - 'filters') <> '{}'::jsonb
      or jsonb_typeof(item->'name') is distinct from 'string' or length(trim(item->>'name')) not between 1 and 40
      or jsonb_typeof(item->'filters') is distinct from 'object' or item->'filters' = '{}'::jsonb
      then perform private.fail('Invalid saved view.'); end if;
    for filter in select key, value from jsonb_each(item->'filters') loop
      if not coalesce((allowed -> filter.key) @> jsonb_build_array(filter.value), false)
        then perform private.fail('Unsupported saved filter.'); end if;
    end loop;
  end loop;
  insert into private.platform_list_views(user_id,area) values ((select auth.uid()),p_area) on conflict do nothing;
  update private.platform_list_views v set views=p_views,revision=v.revision+1
   where v.user_id=(select auth.uid()) and v.area=p_area and v.revision=p_revision;
  if not found then raise exception 'Saved views have changed.' using errcode = '40001'; end if;
  return jsonb_build_object('revision',p_revision+1,'views',p_views);
end;
$$;

revoke all on function private.check_platform_list_area(text) from public, anon, authenticated;
revoke all on function public.read_platform_list_views(text), public.save_platform_list_views(text,integer,jsonb) from public, anon, authenticated;
grant execute on function public.read_platform_list_views(text), public.save_platform_list_views(text,integer,jsonb) to authenticated;
