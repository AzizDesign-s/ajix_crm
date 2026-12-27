-- Verify send authority and the exact approved version before any PDF delivery.
create function public.workspace_quotation_email_preflight(
  p_org uuid,p_quote uuid,p_version uuid,p_to text,p_manual boolean
)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare q public.quotations%rowtype; c public.contacts%rowtype; addr text:=private.normalize_email(p_to);
begin
  if addr is null or char_length(addr)>254 or addr !~ '^[^@[:space:],<>]+@[^@[:space:],<>]+[.][^@[:space:],<>]+$'
    or p_version is null or p_manual is null or not exists (
      select 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=(select auth.uid())
      and m.status='active' and m.license_key='full'
    ) then return null; end if;
  select base.* into q from public.quotations base join public.quotation_versions v
    on v.organization_id=base.organization_id and v.quotation_id=base.id and v.id=base.current_version_id
    join public.organizations o on o.id=base.organization_id
    left join pg_catalog.pg_timezone_names z on z.name=o.timezone
    where base.organization_id=p_org and base.id=p_quote and base.deleted_at is null and v.id=p_version
      and base.internal_status='approved' and base.customer_status in ('not_sent','sent')
      and v.status='approved' and v.is_locked
      and not exists (select 1 from public.quotation_responses reply
        where reply.organization_id=p_org and reply.quotation_id=p_quote and reply.version_id=p_version
          and reply.event in ('accepted','declined','expired','revision_requested'))
      and (v.valid_until is null or v.valid_until >= (statement_timestamp() at time zone coalesce(z.name,'UTC'))::date)
      and private.crm_can(p_org,'quotations','quotations.send',base.owner_id,true)
      and (private.crm_can(p_org,'quotations','quotations.read',base.owner_id,false)
        or private.crm_can(p_org,'quotations','quotations.approve',base.owner_id,false))
      and private.quotation_pricing_allowed(p_org,false)
      and private.workspace_field_visible(p_org,'quotation','id')
      and private.workspace_field_visible(p_org,'quotation','quote_number')
      and private.workspace_field_visible(p_org,'quotation','contact_id')
      and private.workspace_field_visible(p_org,'quotation','customer_notes')
      and private.workspace_field_visible(p_org,'quotation','terms');
  if not found or private.workspace_email_is_suppressed(p_org,addr) then return null; end if;
  if q.contact_id is null then
    if not p_manual then return null; end if;
  else
    if p_manual or private.workspace_email_field_set_visible(p_org,'contact') is not true then return null; end if;
    select * into c from public.contacts contact where contact.organization_id=p_org and contact.id=q.contact_id
      and contact.deleted_at is null and not contact.do_not_contact and contact.email_normalized=addr
      and private.crm_can(p_org,'contacts','contacts.read',contact.owner_id,false);
    if not found then return null; end if;
  end if;
  return jsonb_build_object('versionId',p_version,'to',addr,'fullName',c.full_name);
end; $$;
revoke all on function public.workspace_quotation_email_preflight(uuid,uuid,uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.workspace_quotation_email_preflight(uuid,uuid,uuid,text,boolean) to authenticated;

-- The provider result arrives outside PostgreSQL. Never mark a different revision sent if it changed.
create function public.record_workspace_quotation_email_sent(p_org uuid,p_quote uuid,p_version uuid,p_to text,p_manual boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.quotations q where q.organization_id=p_org and q.id=p_quote and q.deleted_at is null
    and private.crm_can(p_org,'quotations','quotations.send',q.owner_id,true) for update;
  if not found or public.workspace_quotation_email_preflight(p_org,p_quote,p_version,p_to,p_manual) is null
    then perform private.forbid(); end if;
  perform private.mark_quotation_sent(p_quote,'email');
end; $$;
revoke all on function public.record_workspace_quotation_email_sent(uuid,uuid,uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.record_workspace_quotation_email_sent(uuid,uuid,uuid,text,boolean) to authenticated;
