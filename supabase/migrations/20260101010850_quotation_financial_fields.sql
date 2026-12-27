-- Explicit grouped quotation financial fields. Legacy product/deal rules
-- continue to constrain quotation access and cannot be widened by this group.
create function private.quotation_pricing_allowed(p_org uuid, p_write boolean)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select r.is_superuser or not exists (
      select 1 from public.field_permissions f
      where f.organization_id=m.organization_id and f.role_id=m.role_id
        and (f.access='hidden' or (p_write and f.entity='quotation' and f.access='read'))
        and ((f.entity='deal' and f.field='value')
          or (f.entity='product' and f.field in ('unit_price','max_discount_percent'))
          or (f.entity='quotation' and f.field in ('pricing','total','subtotal','discount_total','tax_total','grand_total','unit_price','discount_percent','max_discount_percent','quantity','currency','line_total','tax_rate','line_subtotal','line_discount','line_tax')))
    )
    from public.organization_memberships m
    join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active'
  ), false);
$$;
revoke all on function private.quotation_pricing_allowed(uuid,boolean) from public, anon, authenticated, service_role;

create or replace function private.quotation_raw_visible(p_org uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select private.quotation_pricing_allowed(p_org,false)
    or (not exists (
      select 1 from public.organization_memberships m
      where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active'
    ) and private.has_support_access(p_org,'quotations'));
$$;

-- Keep mutation authorization in the existing scoped workflows. This gate
-- makes all financial content writes and workflow actions check field rights first.
create function private.require_quotation_pricing(p_quotation uuid, p_write boolean)
returns void language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.quotations q
    where q.id=p_quotation and q.deleted_at is null
      and private.quotation_pricing_allowed(q.organization_id,p_write)
  ) then perform private.forbid(); end if;
end;
$$;
revoke all on function private.require_quotation_pricing(uuid,boolean) from public, anon, authenticated, service_role;

alter function public.create_quotation(uuid,jsonb) set schema private;
revoke all on function private.create_quotation(uuid,jsonb) from public, anon, authenticated, service_role;
alter function public.save_quotation_draft(uuid,jsonb) set schema private;
revoke all on function private.save_quotation_draft(uuid,jsonb) from public, anon, authenticated, service_role;
alter function public.create_quotation_revision(uuid,text) set schema private;
revoke all on function private.create_quotation_revision(uuid,text) from public, anon, authenticated, service_role;
alter function public.duplicate_quotation(uuid) set schema private;
revoke all on function private.duplicate_quotation(uuid) from public, anon, authenticated, service_role;
alter function public.submit_quotation(uuid) set schema private;
revoke all on function private.submit_quotation(uuid) from public, anon, authenticated, service_role;
alter function public.decide_quotation(uuid,text,text) set schema private;
revoke all on function private.decide_quotation(uuid,text,text) from public, anon, authenticated, service_role;
alter function public.mark_quotation_sent(uuid,text) set schema private;
revoke all on function private.mark_quotation_sent(uuid,text) from public, anon, authenticated, service_role;
alter function public.record_quotation_response(uuid,text,text) set schema private;
revoke all on function private.record_quotation_response(uuid,text,text) from public, anon, authenticated, service_role;

create function public.create_quotation(p_org uuid, p_payload jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if not private.quotation_pricing_allowed(p_org,true) then perform private.forbid(); end if;
  return private.create_quotation(p_org,p_payload);
end;
$$;
revoke all on function public.create_quotation(uuid,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.create_quotation(uuid,jsonb) to authenticated;

create function public.save_quotation_draft(p_quotation_id uuid, p_payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_quotation_pricing(p_quotation_id,true);
  perform private.save_quotation_draft(p_quotation_id,p_payload);
end;
$$;
revoke all on function public.save_quotation_draft(uuid,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.save_quotation_draft(uuid,jsonb) to authenticated;

create function public.create_quotation_revision(p_quotation_id uuid, p_reason text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_quotation_pricing(p_quotation_id,true);
  return private.create_quotation_revision(p_quotation_id,p_reason);
end;
$$;
revoke all on function public.create_quotation_revision(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.create_quotation_revision(uuid,text) to authenticated;

create function public.duplicate_quotation(p_quotation_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_quotation_pricing(p_quotation_id,true);
  return private.duplicate_quotation(p_quotation_id);
end;
$$;
revoke all on function public.duplicate_quotation(uuid) from public, anon, authenticated, service_role;
grant execute on function public.duplicate_quotation(uuid) to authenticated;

create function public.submit_quotation(p_quotation_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_quotation_pricing(p_quotation_id,false);
  return private.submit_quotation(p_quotation_id);
end;
$$;
revoke all on function public.submit_quotation(uuid) from public, anon, authenticated, service_role;
grant execute on function public.submit_quotation(uuid) to authenticated;

create function public.decide_quotation(p_quotation_id uuid, p_decision text, p_comment text default null) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_quotation_pricing(p_quotation_id,false);
  return private.decide_quotation(p_quotation_id,p_decision,p_comment);
end;
$$;
revoke all on function public.decide_quotation(uuid,text,text) from public, anon, authenticated, service_role;
grant execute on function public.decide_quotation(uuid,text,text) to authenticated;

create function public.mark_quotation_sent(p_quotation_id uuid, p_channel text default 'email') returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_quotation_pricing(p_quotation_id,false);
  perform private.mark_quotation_sent(p_quotation_id,p_channel);
end;
$$;
revoke all on function public.mark_quotation_sent(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.mark_quotation_sent(uuid,text) to authenticated;

create function public.record_quotation_response(p_quotation_id uuid, p_event text, p_notes text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_quotation_pricing(p_quotation_id,false);
  perform private.record_quotation_response(p_quotation_id,p_event,p_notes);
end;
$$;
revoke all on function public.record_quotation_response(uuid,text,text) from public, anon, authenticated, service_role;
grant execute on function public.record_quotation_response(uuid,text,text) to authenticated;


-- The report core is otherwise unchanged; direct RPC callers and CSV use the same gate.
alter function public.crm_report(uuid,text,timestamptz,timestamptz,jsonb) set schema private;
revoke all on function private.crm_report(uuid,text,timestamptz,timestamptz,jsonb) from public, anon, authenticated, service_role;
create function public.crm_report(p_org uuid, p_report text, p_from timestamptz, p_to timestamptz, p_filters jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_report='quotations' and not private.quotation_pricing_allowed(p_org,false) then
    perform private.forbid('Your role cannot view this quotation report.');
  end if;
  return private.crm_report(p_org,p_report,p_from,p_to,p_filters);
end;
$$;
revoke all on function public.crm_report(uuid,text,timestamptz,timestamptz,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.crm_report(uuid,text,timestamptz,timestamptz,jsonb) to authenticated;

