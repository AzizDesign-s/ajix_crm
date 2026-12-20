create table private.platform_automation_drafts (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  deadline_days int not null check (deadline_days in (7, 30)),
  created_by uuid not null,
  created_at timestamptz not null default now()
);

alter table private.platform_automation_drafts enable row level security;
revoke all on table private.platform_automation_drafts from public, anon, authenticated;

create function public.list_platform_automation_drafts() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.has_platform_permission('settings.manage')
     or not private.has_platform_permission('subscriptions.read')
     or coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2' then
    perform private.forbid();
  end if;
  return coalesce((
    select jsonb_agg(to_jsonb(d) order by d.created_at desc, d.id)
    from (
      select id, name, deadline_days, created_at
      from private.platform_automation_drafts order by created_at desc, id limit 50
    ) d
  ), '[]'::jsonb);
end;
$$;

create function public.save_platform_automation_draft(p_name text, p_days int) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare draft_id uuid;
begin
  if not private.has_platform_permission('settings.manage')
     or not private.has_platform_permission('subscriptions.read')
     or coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2' then
    perform private.forbid();
  end if;
  insert into private.platform_automation_drafts (name, deadline_days, created_by)
  values (btrim(p_name), p_days, (select auth.uid()))
  returning id into draft_id;
  insert into public.audit_logs (scope, actor_id, actor_type, action, entity_type, entity_id, changes)
  values ('platform', (select auth.uid()), 'platform', 'automation.draft.create',
    'platform_automation_draft', draft_id, jsonb_build_object('deadline_days', p_days));
  return draft_id;
end;
$$;

revoke all on function public.list_platform_automation_drafts() from public, anon, authenticated;
revoke all on function public.save_platform_automation_draft(text,int) from public, anon, authenticated;
grant execute on function public.list_platform_automation_drafts() to authenticated;
grant execute on function public.save_platform_automation_draft(text,int) to authenticated;
