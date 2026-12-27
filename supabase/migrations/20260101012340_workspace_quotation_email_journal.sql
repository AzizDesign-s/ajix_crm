-- Quotation dispatch is bound to one locked approved version, its exact reviewed draft and PDF bytes.
-- Never retry a provider call when receipt is uncertain. Receipt/log and authenticated workflow tracking
-- are separate durable states so an out-of-date version or revoked actor cannot be marked sent.
create table private.workspace_quotation_email_attempts (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  quote_id uuid not null,
  version_id uuid not null,
  actor_id uuid not null,
  request_id uuid not null,
  attempt_id uuid not null unique default gen_random_uuid(),
  draft_hash text not null check (draft_hash ~ '^[a-f0-9]{64}$'),
  render_hash text not null check (render_hash ~ '^[a-f0-9]{64}$'),
  recipient_hash text not null check (recipient_hash ~ '^[a-f0-9]{64}$'),
  manual boolean not null,
  state text not null default 'started' check(state in ('started','unknown','accepted_untracked','tracked','not_configured','cancelled')),
  created_at timestamptz not null default now(),
  receipt_at timestamptz,
  tracked_at timestamptz,
  primary key(organization_id,quote_id,actor_id,request_id)
);
create unique index workspace_quotation_email_attempts_hold on private.workspace_quotation_email_attempts
 (organization_id,quote_id,version_id) where state in ('started','unknown','accepted_untracked');
create index workspace_quotation_email_attempts_recent on private.workspace_quotation_email_attempts
 (organization_id,quote_id,version_id,actor_id,draft_hash,tracked_at desc);
revoke all on private.workspace_quotation_email_attempts from public,anon,authenticated,service_role;

-- Null render hash performs a status lookup before PDF generation. Nonnull claims one immutable byte hash.
-- Scope and exact approved nonexpired version are evaluated in both cases, including archived/opted-out recipient denial.
create function public.workspace_quotation_email_attempt(
 p_org uuid,p_quote uuid,p_version uuid,p_to text,p_manual boolean,p_request uuid,p_draft_hash text,p_render_hash text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); addr_hash text; prev private.workspace_quotation_email_attempts%rowtype; claimed uuid;
begin
 if actor is null or p_org is null or p_quote is null or p_request is null
   or coalesce(p_draft_hash,'') !~ '^[a-f0-9]{64}$'
   or (p_render_hash is not null and p_render_hash !~ '^[a-f0-9]{64}$') then
   return jsonb_build_object('state','unavailable'); end if;
 -- Serialize claims/tracking for the same quote across all authorized senders.
 perform 1 from public.quotations q where q.organization_id=p_org and q.id=p_quote and q.deleted_at is null
   and private.crm_can(p_org,'quotations','quotations.send',q.owner_id,true) for update;
 if not found or public.workspace_quotation_email_preflight(p_org,p_quote,p_version,p_to,p_manual) is null
   then return jsonb_build_object('state','unavailable'); end if;
 addr_hash := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(private.normalize_email(p_to),'UTF8')),'hex');
 select * into prev from private.workspace_quotation_email_attempts a
   where a.organization_id=p_org and a.quote_id=p_quote and a.actor_id=actor and a.request_id=p_request;
 if found then
   if prev.version_id<>p_version or prev.draft_hash<>p_draft_hash or prev.recipient_hash<>addr_hash
      or prev.manual is distinct from p_manual
      or (p_render_hash is not null and prev.render_hash<>p_render_hash)
      then return jsonb_build_object('state','conflict'); end if;
   if prev.state='accepted_untracked' then return jsonb_build_object('state',prev.state,'attemptId',prev.attempt_id); end if;
   return jsonb_build_object('state',case when prev.state='started' then 'unknown' else prev.state end);
 end if;
 -- A reload may lose its browser request UUID. Same actor and exact draft can recover a trusted receipt.
 select * into prev from private.workspace_quotation_email_attempts a where a.organization_id=p_org and a.quote_id=p_quote
   and a.version_id=p_version and a.actor_id=actor and a.draft_hash=p_draft_hash and a.recipient_hash=addr_hash
   and a.manual=p_manual and (a.state='accepted_untracked' or (a.state='tracked' and a.tracked_at>now()-interval '24 hours'))
   order by a.receipt_at desc limit 1;
 if found then
   if p_render_hash is not null and prev.render_hash<>p_render_hash then return jsonb_build_object('state','conflict'); end if;
   if prev.state='accepted_untracked' then return jsonb_build_object('state',prev.state,'attemptId',prev.attempt_id); end if;
   return jsonb_build_object('state','tracked');
 end if;
 if exists(select 1 from private.workspace_quotation_email_attempts a where a.organization_id=p_org
   and a.quote_id=p_quote and a.version_id=p_version and a.state in ('started','unknown','accepted_untracked'))
   then return jsonb_build_object('state','unknown'); end if;
 if p_render_hash is null then return jsonb_build_object('state','ready'); end if;
 insert into private.workspace_quotation_email_attempts(organization_id,quote_id,version_id,actor_id,request_id,
    draft_hash,render_hash,recipient_hash,manual)
    values(p_org,p_quote,p_version,actor,p_request,p_draft_hash,p_render_hash,addr_hash,p_manual)
    returning attempt_id into claimed;
 return jsonb_build_object('state','claimed','attemptId',claimed);
end; $$;
revoke all on function public.workspace_quotation_email_attempt(uuid,uuid,uuid,text,boolean,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_quotation_email_attempt(uuid,uuid,uuid,text,boolean,uuid,text,text) to authenticated;

-- Service-only receipt plus one history log. No direct quote status change under service-role credentials.
create function public.workspace_quotation_email_receipt(
 p_org uuid,p_actor uuid,p_attempt uuid,p_render_hash text,p_to text,p_state text,p_subject text,p_preview text,p_provider_id text
) returns boolean language plpgsql security definer set search_path='' as $$
declare a private.workspace_quotation_email_attempts%rowtype;
begin
 if p_state is null or p_state not in ('accepted_untracked','unknown','not_configured','cancelled') then return false; end if;
 select * into a from private.workspace_quotation_email_attempts x where x.organization_id=p_org
   and x.actor_id=p_actor and x.attempt_id=p_attempt and x.render_hash=p_render_hash
   and x.recipient_hash=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(private.normalize_email(p_to),'UTF8')),'hex')
   for update;
 if not found then return false; end if;
 if a.state<>'started' then return a.state=p_state or (a.state='tracked' and p_state='accepted_untracked'); end if;
 if p_state<>'cancelled' then
   if p_subject is null or char_length(p_subject)>200 or char_length(coalesce(p_preview,''))>500
     or (p_state='accepted_untracked' and (p_provider_id is null or char_length(p_provider_id)>200))
     or (p_state<>'accepted_untracked' and p_provider_id is not null) then return false; end if;
   insert into public.email_logs(organization_id,to_email,subject,body_preview,status,provider_message_id,quotation_id,sent_by)
     values(a.organization_id,private.normalize_email(p_to),p_subject,p_preview,
     case when p_state='accepted_untracked' then 'sent' else p_state end,p_provider_id,a.quote_id,a.actor_id);
 end if;
 update private.workspace_quotation_email_attempts set state=p_state,receipt_at=now() where attempt_id=a.attempt_id;
 return true;
end; $$;
revoke all on function public.workspace_quotation_email_receipt(uuid,uuid,uuid,text,text,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_quotation_email_receipt(uuid,uuid,uuid,text,text,text,text,text,text) to service_role;

-- Actual current caller, exact receipt and version, current send authority and contact consent. One workflow event.
create function public.workspace_quotation_email_track(
 p_org uuid,p_quote uuid,p_version uuid,p_to text,p_manual boolean,p_attempt uuid
) returns boolean language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); a private.workspace_quotation_email_attempts%rowtype;
begin
 perform 1 from public.quotations q where q.organization_id=p_org and q.id=p_quote and q.deleted_at is null
   and private.crm_can(p_org,'quotations','quotations.send',q.owner_id,true) for update;
 if not found or public.workspace_quotation_email_preflight(p_org,p_quote,p_version,p_to,p_manual) is null then return false; end if;
 select * into a from private.workspace_quotation_email_attempts x where x.organization_id=p_org and x.quote_id=p_quote
   and x.version_id=p_version and x.actor_id=actor and x.attempt_id=p_attempt and x.manual=p_manual
   and x.recipient_hash=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(private.normalize_email(p_to),'UTF8')),'hex')
   for update;
 if not found then return false; end if;
 if a.state='tracked' then return true; end if;
 if a.state<>'accepted_untracked' then return false; end if;
 perform private.mark_quotation_sent(p_quote,'email');
 update private.workspace_quotation_email_attempts set state='tracked',tracked_at=now() where attempt_id=a.attempt_id;
 return true;
end; $$;
revoke all on function public.workspace_quotation_email_track(uuid,uuid,uuid,text,boolean,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_quotation_email_track(uuid,uuid,uuid,text,boolean,uuid) to authenticated;

-- Old authenticated endpoint cannot fabricate a provider acceptance. It may only track an existing trusted receipt.
create or replace function public.record_workspace_quotation_email_sent(p_org uuid,p_quote uuid,p_version uuid,p_to text,p_manual boolean)
returns void language plpgsql security definer set search_path='' as $$
declare attempt uuid;
begin
 select a.attempt_id into attempt from private.workspace_quotation_email_attempts a where a.organization_id=p_org
   and a.quote_id=p_quote and a.version_id=p_version and a.actor_id=(select auth.uid()) and a.state='accepted_untracked'
   and a.manual=p_manual and a.recipient_hash=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(private.normalize_email(p_to),'UTF8')),'hex');
 if attempt is null or public.workspace_quotation_email_track(p_org,p_quote,p_version,p_to,p_manual,attempt) is not true
   then perform private.forbid(); end if;
end; $$;

-- Preserve deliberate manual attestation. An arbitrary channel cannot impersonate receipt-backed email tracking.
create or replace function public.mark_quotation_sent(p_quotation_id uuid,p_channel text default 'email')
returns void language plpgsql security definer set search_path='' as $$
declare q public.quotations%rowtype;
begin
 perform private.require_quotation_pricing(p_quotation_id,false);
 select * into q from public.quotations x where x.id=p_quotation_id and x.deleted_at is null for update;
 if not found or private.crm_can(q.organization_id,'quotations','quotations.send',q.owner_id,true) is not true
   then perform private.forbid(); end if;
 if q.internal_status<>'approved' then perform private.fail('Only approved quotations can be sent to the customer.'); end if;
 if p_channel is distinct from 'manual' then perform private.fail('Email tracking requires a recorded provider receipt.'); end if;
 if q.customer_status='sent' then return; end if;
 if exists(select 1 from private.workspace_quotation_email_attempts a where a.organization_id=q.organization_id
   and a.quote_id=q.id and a.version_id=q.current_version_id and a.state in ('started','unknown','accepted_untracked'))
   then perform private.fail('Review the unresolved email attempt before recording a manual send.'); end if;
 if q.customer_status<>'not_sent' then perform private.fail('The customer has already responded to this quotation.'); end if;
 perform private.mark_quotation_sent(p_quotation_id,'manual');
end; $$;
