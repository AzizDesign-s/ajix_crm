create table private.quotation_customer_links (
  digest text primary key check (digest ~ '^[a-f0-9]{64}$'),
  organization_id uuid not null, quote_id uuid not null, version_id uuid not null,
  expires_at timestamptz not null, revoked_at timestamptz, used_at timestamptz,
  issued_by uuid references auth.users(id) on delete set null,
  foreign key(organization_id,quote_id) references public.quotations(organization_id,id) on delete cascade,
  foreign key(organization_id,version_id) references public.quotation_versions(organization_id,id) on delete cascade
);
alter table private.quotation_customer_links enable row level security;
revoke all on private.quotation_customer_links from public,anon,authenticated,service_role;
create index quotation_customer_links_quote_idx on private.quotation_customer_links(quote_id);
create function private.quote_link_usable(p_org uuid,p_quote uuid,p_version uuid)
returns boolean language sql stable security definer set search_path='' as $$
select exists(
 select 1 from public.quotations q join public.quotation_versions v
   on v.organization_id=q.organization_id and v.quotation_id=q.id and v.id=q.current_version_id
 join public.organizations o on o.id=q.organization_id
 left join pg_catalog.pg_timezone_names z on z.name=o.timezone
 where q.organization_id=p_org and q.id=p_quote and q.deleted_at is null
  and q.customer_status='sent' and q.internal_status='approved'
  and v.id=p_version and v.status='approved' and v.is_locked
  and v.valid_until >= (statement_timestamp() at time zone coalesce(z.name,'UTC'))::date
  and exists(select 1 from public.quotation_responses r where r.organization_id=p_org
   and r.quotation_id=p_quote and r.version_id=p_version and r.event='sent')
);
$$;
revoke all on function private.quote_link_usable(uuid,uuid,uuid) from public,anon,authenticated,service_role;

create function public.workspace_quotation_response_link(p_org uuid,p_quote uuid,p_version uuid,p_intent text)
returns text language plpgsql security definer set search_path='' as $$
declare q public.quotations%rowtype; raw_token text;
begin
 select * into q from public.quotations where organization_id=p_org and id=p_quote and deleted_at is null for update;
 if not found or not private.quotation_pricing_allowed(p_org,false)
  or not coalesce(private.crm_can(p_org,'quotations','quotations.send',q.owner_id,true),false)
  then perform private.forbid(); end if;
 if p_intent is null or p_intent not in ('issue','revoke') then perform private.forbid(); end if;
 if p_version is null or p_version is distinct from q.current_version_id then perform private.forbid(); end if;
 if p_intent='issue' and not private.quote_link_usable(p_org,p_quote,p_version) then perform private.forbid(); end if;
 update private.quotation_customer_links set revoked_at=statement_timestamp()
  where organization_id=p_org and quote_id=p_quote and used_at is null and revoked_at is null;
 if p_intent='issue' then
   raw_token:=private.random_token(32);
   insert into private.quotation_customer_links(digest,organization_id,quote_id,version_id,expires_at,issued_by)
   values(private.sha256_hex(raw_token),p_org,p_quote,p_version,statement_timestamp()+interval '48 hours',(select auth.uid()));
 end if;
 perform private.log_audit('organization',p_org,'quotation.response_link_'||p_intent,'quotations',p_quote,null,
    jsonb_build_object('version_id',p_version));
 return raw_token;
end; $$;
revoke all on function public.workspace_quotation_response_link(uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_quotation_response_link(uuid,uuid,uuid,text) to authenticated;

-- Public Next endpoint holds the service role and enforces request limits. Database
-- still independently checks that the bearer, quote and exact version are usable.
create function public.redeem_quotation_response_link(p_digest text,p_intent text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare l private.quotation_customer_links%rowtype; q public.quotations%rowtype; revision integer;
begin
 if p_digest !~ '^[a-f0-9]{64}$' or p_intent is null or p_intent not in ('preview','accepted','declined') then return null; end if;
 select * into l from private.quotation_customer_links where digest=p_digest;
 if not found then return null; end if;
 select * into q from public.quotations where id=l.quote_id and organization_id=l.organization_id and deleted_at is null for update;
 if not found then return null; end if;
 select * into l from private.quotation_customer_links where digest=p_digest for update;
 if not found or l.used_at is not null or l.revoked_at is not null or l.expires_at<=statement_timestamp()
  or not private.quote_link_usable(l.organization_id,l.quote_id,l.version_id) then return null; end if;
 if p_intent='preview' then
  select v.version_no into revision from public.quotation_versions v where v.organization_id=l.organization_id
    and v.quotation_id=l.quote_id and v.id=l.version_id;
  return jsonb_build_object('quote_number',q.quote_number,'version_no',revision);
 end if;
 perform private.allow_workflow('quotation');
 update public.quotations set customer_status=p_intent,responded_at=statement_timestamp()
  where id=q.id and organization_id=l.organization_id;
 update private.quotation_customer_links set used_at=statement_timestamp() where digest=p_digest;
 insert into public.quotation_responses(organization_id,quotation_id,version_id,event,channel)
 values(l.organization_id,l.quote_id,l.version_id,p_intent,'system');
 perform private.log_audit('organization',l.organization_id,'quotation.customer_link_'||p_intent,'quotations',l.quote_id,null,
    jsonb_build_object('version_id',l.version_id));
 perform private.end_workflow('quotation');
 return jsonb_build_object('recorded',true);
end; $$;
revoke all on function public.redeem_quotation_response_link(text,text) from public,anon,authenticated,service_role;
grant execute on function public.redeem_quotation_response_link(text,text) to service_role;
