-- Platform inbox defaults and individual overrides; no workspace or email behavior changes.
create table if not exists private.platform_inbox_defaults (
  singleton boolean primary key default true check (singleton),
  show_read boolean not null default true,
  show_preview boolean not null default true
);
alter table private.platform_inbox_defaults enable row level security;
insert into private.platform_inbox_defaults (singleton) values (true) on conflict do nothing;

create table if not exists private.platform_inbox_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  show_read boolean,
  show_preview boolean
);
alter table private.platform_inbox_preferences enable row level security;
revoke all on private.platform_inbox_defaults, private.platform_inbox_preferences from public, anon, authenticated;

create or replace function public.get_platform_inbox_preferences()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  defaults private.platform_inbox_defaults%rowtype;
  pref private.platform_inbox_preferences%rowtype;
begin
  if not private.is_platform_user() then perform private.forbid(); end if;
  select * into defaults from private.platform_inbox_defaults where singleton;
  select * into pref from private.platform_inbox_preferences where user_id = (select auth.uid());
  return jsonb_build_object(
    'default_read', defaults.show_read,
    'default_preview', defaults.show_preview,
    'personal_read', pref.show_read,
    'personal_preview', pref.show_preview
  );
end;
$$;

create or replace function public.save_platform_inbox_preferences(p_scope text, p_show_read boolean, p_show_preview boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_platform_user() then perform private.forbid(); end if;
  if p_scope = 'default' then
    if not private.has_platform_permission('settings.manage') then perform private.forbid(); end if;
    if p_show_read is null or p_show_preview is null then
      perform private.fail('Platform defaults must be explicitly set.');
    end if;
    update private.platform_inbox_defaults set show_read=p_show_read, show_preview=p_show_preview where singleton;
    perform private.log_audit('platform', null, 'settings.inbox_defaults_changed', 'platform_inbox_defaults', null,
      null, jsonb_build_object('show_read', p_show_read, 'show_preview', p_show_preview));
  elsif p_scope = 'personal' then
    if p_show_read is null and p_show_preview is null then
      delete from private.platform_inbox_preferences where user_id = (select auth.uid());
    else
      insert into private.platform_inbox_preferences (user_id, show_read, show_preview)
      values ((select auth.uid()), p_show_read, p_show_preview)
      on conflict (user_id) do update set show_read = excluded.show_read, show_preview = excluded.show_preview;
    end if;
  else perform private.fail('Invalid notification preference scope.');
  end if;
end;
$$;

create or replace function public.list_platform_inbox(p_limit integer default 15)
returns table(id uuid, title text, body text, link text, created_at timestamptz, read_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  prefs jsonb := public.get_platform_inbox_preferences();
  show_read boolean := coalesce((prefs->>'personal_read')::boolean, (prefs->>'default_read')::boolean, true);
  show_preview boolean := coalesce((prefs->>'personal_preview')::boolean, (prefs->>'default_preview')::boolean, true);
begin
  return query select n.id, n.title, case when show_preview then n.body else null end, n.link, n.created_at, n.read_at
    from public.notifications n
    where n.user_id = (select auth.uid()) and n.organization_id is null
      and (show_read or n.read_at is null)
    order by n.created_at desc, n.id desc
    limit greatest(1, least(coalesce(p_limit, 15), 100));
end;
$$;

create or replace function public.mark_platform_inbox_read(p_ids uuid[] default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_platform_user() then perform private.forbid(); end if;
  if coalesce(cardinality(p_ids), 0) > 100 then perform private.fail('Too many notification IDs.'); end if;
  update public.notifications set read_at = now()
    where user_id = (select auth.uid()) and organization_id is null and read_at is null and (p_ids is null or id = any(p_ids));
end;
$$;

revoke execute on function public.get_platform_inbox_preferences(), public.save_platform_inbox_preferences(text,boolean,boolean),
  public.list_platform_inbox(integer), public.mark_platform_inbox_read(uuid[]) from public, anon;
grant execute on function public.get_platform_inbox_preferences(), public.save_platform_inbox_preferences(text,boolean,boolean),
  public.list_platform_inbox(integer), public.mark_platform_inbox_read(uuid[]) to authenticated;
