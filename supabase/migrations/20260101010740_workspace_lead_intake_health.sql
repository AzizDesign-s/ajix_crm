-- Tenant marketing can read only a fixed operational projection; raw webhooks remain platform-only.
create index webhook_events_meta_workspace_recent_idx
  on public.webhook_events (organization_id, received_at desc, id desc) where provider = 'meta' and organization_id is not null;

create function public.workspace_lead_intake_health(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  since timestamptz := now() - interval '30 days';
  website jsonb;
  meta jsonb;
  recent jsonb;
begin
  if actor is null or not exists (
    select 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=actor and m.status='active'
  ) or not coalesce(private.crm_allowed(p_org,'marketing','marketing.read',false), false) then
    perform private.forbid();
  end if;
  select jsonb_build_object(
    'forms', count(*), 'active_forms', count(*) filter(where f.is_active),
    'lifetime_submissions', coalesce(sum(f.submissions_count),0)
  ) into website from public.web_forms f where f.organization_id=p_org;
  select jsonb_build_object(
    'total', count(*), 'processed', count(*) filter(where e.status='processed'),
    'needs_review', count(*) filter(where e.status in ('failed','rejected')),
    'last_received_at', max(e.received_at)
  ) into meta from public.webhook_events e
    where e.organization_id=p_org and e.provider='meta' and e.received_at >= since;
  select coalesce(jsonb_agg(jsonb_build_object('status', d.status, 'received_at', d.received_at, 'processed_at', d.processed_at)
    order by d.received_at desc, d.id desc), '[]'::jsonb)
  into recent from (
    select e.id, e.status, e.received_at, e.processed_at from public.webhook_events e
    where e.organization_id=p_org and e.provider='meta' and e.received_at >= since
    order by e.received_at desc,e.id desc limit 25
  ) d;
  return jsonb_build_object('website',website,'meta',meta,'recent_meta_events',recent);
end;
$$;
revoke all on function public.workspace_lead_intake_health(uuid) from public, anon, authenticated;
grant execute on function public.workspace_lead_intake_health(uuid) to authenticated;
