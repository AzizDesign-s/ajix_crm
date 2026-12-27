-- Durable direct CRM email submission journal. Never stores the complete message or provider credentials.
-- A crash, timeout or unknown provider result leaves an unresolved attempt; it must not be retried automatically.
create table private.workspace_email_attempts (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  actor_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  attempt_id uuid not null default gen_random_uuid() unique,
  draft_hash text not null check (draft_hash ~ '^[a-f0-9]{64}$'),
  render_hash text not null check (render_hash ~ '^[a-f0-9]{64}$'),
  to_email text not null,
  lead_id uuid,
  contact_id uuid,
  template_id uuid,
  state text not null default 'started' check (state in ('started','accepted','not_configured','unknown','cancelled')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  primary key (organization_id,actor_id,request_id)
);
create unique index workspace_email_attempts_unresolved on private.workspace_email_attempts
  (organization_id,actor_id,draft_hash) where state in ('started','unknown');
create index workspace_email_attempts_recent on private.workspace_email_attempts(organization_id,actor_id,draft_hash,resolved_at desc);
revoke all on private.workspace_email_attempts from public,anon,authenticated,service_role;

-- Current actor from authenticated JWT; use the existing permission, license, opt-out and record proof.
-- Actor-level serialization protects both the same request UUID and a duplicate unresolved draft after reload.
create function public.workspace_email_attempt_claim(
  p_org uuid,p_request uuid,p_draft_hash text,p_render_hash text,p_to text,
  p_lead uuid,p_contact uuid,p_template uuid
) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid := (select auth.uid()); previous private.workspace_email_attempts%rowtype; claimed uuid;
begin
  if actor is null or p_org is null or p_request is null
    or coalesce(p_draft_hash,'') !~ '^[a-f0-9]{64}$' or coalesce(p_render_hash,'') !~ '^[a-f0-9]{64}$'
    or public.workspace_email_recipient_check(p_org,p_to,p_lead,p_contact,p_template) is null
    then return jsonb_build_object('state','unavailable'); end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_org::text || ':' || actor::text,0));
  select * into previous from private.workspace_email_attempts a
    where a.organization_id=p_org and a.actor_id=actor and a.request_id=p_request;
  if found then
    if previous.draft_hash<>p_draft_hash or previous.render_hash<>p_render_hash
      or previous.to_email is distinct from p_to or previous.lead_id is distinct from p_lead
      or previous.contact_id is distinct from p_contact or previous.template_id is distinct from p_template
      then return jsonb_build_object('state','conflict'); end if;
    return jsonb_build_object('state',case when previous.state='started' then 'unknown' else previous.state end);
  end if;
  if exists(select 1 from private.workspace_email_attempts a where a.organization_id=p_org and a.actor_id=actor
    and a.draft_hash=p_draft_hash and a.state in ('started','unknown'))
    then return jsonb_build_object('state','unknown'); end if;
  -- Also survive a lost successful HTTP response followed by a page reload.
  select * into previous from private.workspace_email_attempts a where a.organization_id=p_org and a.actor_id=actor
    and a.draft_hash=p_draft_hash and a.state='accepted' and a.resolved_at>now()-interval '24 hours'
    order by a.resolved_at desc limit 1;
  if found then
    return jsonb_build_object('state',case when previous.render_hash=p_render_hash then 'accepted' else 'conflict' end);
  end if;
  insert into private.workspace_email_attempts(organization_id,actor_id,request_id,draft_hash,render_hash,
    to_email,lead_id,contact_id,template_id)
    values(p_org,actor,p_request,p_draft_hash,p_render_hash,p_to,p_lead,p_contact,p_template)
    returning attempt_id into claimed;
  return jsonb_build_object('state','claimed','attemptId',claimed);
end; $$;
revoke all on function public.workspace_email_attempt_claim(uuid,uuid,text,text,text,uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_email_attempt_claim(uuid,uuid,text,text,text,uuid,uuid,uuid) to authenticated;

-- 'unknown' means provider receipt is not established, not a failed delivery.
alter table public.email_logs drop constraint email_logs_status_check;
alter table public.email_logs add constraint email_logs_status_check
  check (status in ('queued','sent','failed','not_configured','unknown'));

-- Trusted backend only. Completion and the history record commit together. A log failure does not unlock a send.
-- This does not change recipient authority or claim that provider acceptance is mailbox delivery.
create function public.workspace_email_attempt_finish(
  p_org uuid,p_actor uuid,p_attempt uuid,p_render_hash text,p_state text,
  p_subject text,p_preview text,p_provider_id text
) returns boolean language plpgsql security definer set search_path='' as $$
declare attempt private.workspace_email_attempts%rowtype;
begin
  if p_state is null or p_state not in ('accepted','not_configured','unknown','cancelled') then return false; end if;
  select * into attempt from private.workspace_email_attempts a
    where a.organization_id=p_org and a.actor_id=p_actor and a.attempt_id=p_attempt
      and a.render_hash=p_render_hash for update;
  if not found then return false; end if;
  if attempt.state<>'started' then return attempt.state=p_state; end if;
  if p_state<>'cancelled' then
    if p_subject is null or char_length(p_subject)>2000 or char_length(coalesce(p_preview,''))>500
      or (p_state='accepted' and (p_provider_id is null or char_length(p_provider_id)>200))
      or (p_state<>'accepted' and p_provider_id is not null) then return false; end if;
    insert into public.email_logs (organization_id,to_email,subject,body_preview,template_id,status,
      provider_message_id,lead_id,contact_id,sent_by)
    values(attempt.organization_id,attempt.to_email,p_subject,p_preview,attempt.template_id,
      case when p_state='accepted' then 'sent' else p_state end,p_provider_id,attempt.lead_id,
      attempt.contact_id,attempt.actor_id);
  end if;
  update private.workspace_email_attempts a set state=p_state,resolved_at=now() where a.attempt_id=attempt.attempt_id;
  return true;
end; $$;
revoke all on function public.workspace_email_attempt_finish(uuid,uuid,uuid,text,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_email_attempt_finish(uuid,uuid,uuid,text,text,text,text,text) to service_role;
