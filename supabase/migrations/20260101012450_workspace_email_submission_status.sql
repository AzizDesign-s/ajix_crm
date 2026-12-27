-- Own, currently authorized submission metadata only. No draft, address, digest, provider id or cross-actor state.
create index workspace_email_attempts_status_recent on private.workspace_email_attempts
 (organization_id,actor_id,created_at desc);
create index workspace_quotation_email_attempts_status_recent on private.workspace_quotation_email_attempts
 (organization_id,quote_id,version_id,actor_id,created_at desc);

create function public.workspace_email_submission_status(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=(select auth.uid());
begin
 if actor is null or not exists(select 1 from public.organization_memberships m
   where m.organization_id=p_org and m.user_id=actor and m.status='active' and m.license_key='full')
   or private.crm_allowed(p_org,'communication','communication.read',false) is not true
   or private.crm_allowed(p_org,'communication','communication.send',true) is not true then return null; end if;
 return coalesce((
   select jsonb_agg(jsonb_build_object(
     'attemptId',a.attempt_id,'state',case when a.state='started' then 'unknown' else a.state end,
     'kind',case when a.lead_id is not null then 'lead' when a.contact_id is not null then 'contact' else 'manual' end,
     'createdAt',a.created_at,'resolvedAt',a.resolved_at
   ) order by a.created_at desc,a.attempt_id) from (
     select x.* from (
       select * from private.workspace_email_attempts y where y.organization_id=p_org and y.actor_id=actor
       order by y.created_at desc,y.attempt_id limit 100
     ) x where public.workspace_email_recipient_check(p_org,x.to_email,x.lead_id,x.contact_id,x.template_id) is not null
     order by x.created_at desc,x.attempt_id limit 30
   ) a
 ),'[]'::jsonb);
end; $$;
revoke all on function public.workspace_email_submission_status(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_email_submission_status(uuid) to authenticated;

-- Require current exact version and recipient proof. A manual address must be supplied anew and match the private hash.
create function public.workspace_quotation_submission_status(
 p_org uuid,p_quote uuid,p_version uuid,p_to text,p_manual boolean
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); addr_hash text;
begin
 if actor is null or public.workspace_quotation_email_preflight(p_org,p_quote,p_version,p_to,p_manual) is null
   then return null; end if;
 addr_hash:=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(private.normalize_email(p_to),'UTF8')),'hex');
 return coalesce((
   select jsonb_agg(jsonb_build_object(
     'attemptId',a.attempt_id,'state',case when a.state='started' then 'unknown' else a.state end,
     'kind',case when a.manual then 'manual' else 'contact' end,
     'createdAt',a.created_at,'resolvedAt',coalesce(a.tracked_at,a.receipt_at)
   ) order by a.created_at desc,a.attempt_id) from (
     select x.* from private.workspace_quotation_email_attempts x where x.organization_id=p_org and x.actor_id=actor
       and x.quote_id=p_quote and x.version_id=p_version and x.manual=p_manual and x.recipient_hash=addr_hash
     order by x.created_at desc,x.attempt_id limit 30
   ) a
 ),'[]'::jsonb);
end; $$;
revoke all on function public.workspace_quotation_submission_status(uuid,uuid,uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.workspace_quotation_submission_status(uuid,uuid,uuid,text,boolean) to authenticated;
