create table private.platform_automation_preview_history (
  id uuid primary key default gen_random_uuid(),
  draft_id uuid not null references private.platform_automation_drafts (id),
  draft_name text not null,
  deadline_days int not null check (deadline_days in (7, 30)),
  matched_count bigint not null check (matched_count >= 0),
  previewed_at timestamptz not null,
  actor_id uuid not null
);
alter table private.platform_automation_preview_history enable row level security;
revoke all on table private.platform_automation_preview_history from public, anon, authenticated;
create index on private.platform_automation_preview_history (previewed_at desc, id);

create function public.run_platform_automation_preview(p_draft_id uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  d private.platform_automation_drafts%rowtype;
  preview_id uuid;
  started timestamptz := statement_timestamp();
  ends timestamptz;
  matched bigint;
begin
  if not private.has_platform_permission('settings.manage')
     or not private.has_platform_permission('subscriptions.read')
     or coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2' then
    perform private.forbid();
  end if;

  select * into d from private.platform_automation_drafts where id = p_draft_id;
  if not found then raise exception 'Draft not found' using errcode = '22023'; end if;
  ends := started + make_interval(secs => d.deadline_days * 86400);
  -- Platform subscriptions.read explicitly grants all platform subscription rows.
  select count(*) into matched from public.subscriptions s
  where (s.status = 'active' and s.current_period_end >= started and s.current_period_end < ends)
     or (s.status = 'trialing' and s.trial_ends_at >= started and s.trial_ends_at < ends)
     or (s.status = 'grace' and s.grace_ends_at >= started and s.grace_ends_at < ends);

  insert into private.platform_automation_preview_history
    (draft_id, draft_name, deadline_days, matched_count, previewed_at, actor_id)
  values (d.id, d.name, d.deadline_days, matched, started, (select auth.uid()))
  returning id into preview_id;

  insert into public.audit_logs (scope, actor_id, actor_type, action, entity_type, entity_id, changes)
  values ('platform', (select auth.uid()), 'platform', 'automation.draft.preview',
    'platform_automation_draft', d.id,
    jsonb_build_object('preview_id', preview_id, 'deadline_days', d.deadline_days, 'matched_count', matched));
  return preview_id;
end;
$$;

create function public.list_platform_automation_previews() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.has_platform_permission('settings.manage')
     or not private.has_platform_permission('subscriptions.read')
     or coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2' then
    perform private.forbid();
  end if;
  return coalesce((
    select jsonb_agg(to_jsonb(h) order by h.previewed_at desc, h.id)
    from (
      select id, draft_name, deadline_days, matched_count, previewed_at
      from private.platform_automation_preview_history order by previewed_at desc, id limit 50
    ) h
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.run_platform_automation_preview(uuid) from public, anon, authenticated;
revoke all on function public.list_platform_automation_previews() from public, anon, authenticated;
grant execute on function public.run_platform_automation_preview(uuid) to authenticated;
grant execute on function public.list_platform_automation_previews() to authenticated;
