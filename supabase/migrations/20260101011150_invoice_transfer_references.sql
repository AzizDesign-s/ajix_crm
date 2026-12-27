-- A customer claim is not a payment, credit, match, or settlement.
create table private.invoice_transfer_references(
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  invoice_id uuid not null references public.billing_invoices(id) on delete restrict,
  reference text not null check(reference ~ '^[A-Z0-9][A-Z0-9-]{3,39}$' and reference !~ '^[0-9]{12,}$'),
  transfer_on date not null,
  status text not null default 'pending' check(status in ('pending','reviewed','declined','withdrawn')),
  submitted_by uuid not null,
  submitted_at timestamptz not null default statement_timestamp(),
  resolved_by uuid,
  resolved_at timestamptz
);
create unique index invoice_transfer_one_pending on private.invoice_transfer_references(invoice_id) where status='pending';
create index invoice_transfer_history on private.invoice_transfer_references(invoice_id,submitted_at desc,id);
alter table private.invoice_transfer_references enable row level security;
revoke all on private.invoice_transfer_references from public,anon,authenticated,service_role;

create function private.require_invoice_transfer_reference(p_org uuid,p_platform boolean,p_write boolean)
returns void language plpgsql stable security definer set search_path='' as $$
begin
  if (select auth.uid()) is null or coalesce((select auth.jwt())->>'aal','')<>'aal2' then perform private.forbid(); end if;
  if p_platform then
    if not private.has_platform_permission('billing.read')
      or (p_write and not private.has_platform_permission('billing.manage')) then perform private.forbid(); end if;
  elsif not private.crm_allowed(p_org,'settings','settings.manage',p_write)
    or not exists(select 1 from public.organization_memberships m where m.organization_id=p_org
      and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full')
    then perform private.forbid(); end if;
end;
$$;

create function public.read_invoice_transfer_references(p_org uuid,p_invoice uuid,p_platform boolean default false)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare inv public.billing_invoices%rowtype;
begin
  if p_platform is null then perform private.forbid(); end if;
  perform private.require_invoice_transfer_reference(p_org,p_platform,false);
  select * into inv from public.billing_invoices where id=p_invoice and organization_id=p_org
    and status<>'draft' and issued_at is not null;
  if not found then return null; end if;
  return jsonb_build_object('can_submit',inv.status in ('issued','partially_paid','overdue') and inv.balance_due>0,
    'rows',coalesce((select jsonb_agg(to_jsonb(q) order by (q.status='pending') desc,q.submitted_at desc,q.id)
      from (select r.id,r.reference,r.transfer_on,r.status,r.submitted_at
        from private.invoice_transfer_references r where r.invoice_id=inv.id and r.organization_id=p_org
        order by (r.status='pending') desc,r.submitted_at desc,r.id limit 15) q),'[]'::jsonb));
end;
$$;

create function public.update_invoice_transfer_reference(p_org uuid,p_invoice uuid,p_intent text,
  p_reference text default null,p_transfer_on date default null,p_request uuid default null)
returns text language plpgsql security definer set search_path='' as $$
declare inv public.billing_invoices%rowtype; v_ref text; v_id uuid; v_platform boolean;
begin
  if p_intent in ('submit','withdrawn') then v_platform:=false;
  elsif p_intent in ('reviewed','declined') then v_platform:=true;
  else raise exception 'Invalid transfer reference action' using errcode='22023'; end if;
  perform private.require_invoice_transfer_reference(p_org,v_platform,true);
  begin
    select * into inv from public.billing_invoices where id=p_invoice and organization_id=p_org
      and status<>'draft' and issued_at is not null for share nowait;
  exception when lock_not_available then return 'conflict';
  end;
  if not found then return 'unavailable'; end if;
  if p_intent='submit' then
    if p_reference is null or length(p_reference)>80 or p_transfer_on is null then
      raise exception 'Invalid transfer reference or date' using errcode='22023'; end if;
    v_ref := upper(btrim(p_reference));
    if v_ref !~ '^[A-Z0-9][A-Z0-9-]{3,39}$' or v_ref ~ '^[0-9]{12,}$'
      or p_transfer_on<greatest(inv.issue_date,(statement_timestamp() at time zone 'UTC')::date-3650)
      or p_transfer_on>(statement_timestamp() at time zone 'UTC')::date
      then raise exception 'Invalid transfer reference or date' using errcode='22023'; end if;
    if inv.status not in ('issued','partially_paid','overdue') or inv.balance_due<=0 then return 'unavailable'; end if;
    insert into private.invoice_transfer_references(organization_id,invoice_id,reference,transfer_on,submitted_by)
      values(p_org,inv.id,v_ref,p_transfer_on,(select auth.uid()))
      on conflict(invoice_id) where status='pending' do nothing returning id into v_id;
    if not found then return 'duplicate'; end if;
    perform private.log_audit('organization',p_org,'invoice_transfer.reference_submitted','invoice_transfer_references',v_id,null,jsonb_build_object('invoice_id',inv.id));
    return 'submitted';
  end if;
  update private.invoice_transfer_references set status=p_intent,resolved_at=statement_timestamp(),resolved_by=(select auth.uid())
    where id=p_request and organization_id=p_org and invoice_id=inv.id and status='pending';
  if not found then return 'not_pending'; end if;
  perform private.log_audit(case when v_platform then 'platform' else 'organization' end,p_org,
    'invoice_transfer.reference_'||p_intent,'invoice_transfer_references',p_request,null,jsonb_build_object('invoice_id',inv.id));
  return p_intent;
end;
$$;

revoke all on function private.require_invoice_transfer_reference(uuid,boolean,boolean),
  public.read_invoice_transfer_references(uuid,uuid,boolean),public.update_invoice_transfer_reference(uuid,uuid,text,text,date,uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.read_invoice_transfer_references(uuid,uuid,boolean),
  public.update_invoice_transfer_reference(uuid,uuid,text,text,date,uuid) to authenticated;
