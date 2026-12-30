-- Invoices an organization sends to its own customers, and the payments it receives for them.
-- They belong to the Quotations module and follow its permissions, so no package or role changes.
-- These are separate from billing_invoices, which AJIX sends to the organization for its subscription.

alter table public.organization_settings add column invoice_settings jsonb not null default '{}'::jsonb
 check (jsonb_typeof(invoice_settings)='object');

create table public.sales_invoices(
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id) on delete cascade,
 -- A draft has no number, so the numbers of issued invoices have no gaps.
 invoice_number text,
 title text not null check (char_length(title) between 1 and 200),
 status text not null default 'draft' check (status in ('draft','issued','partially_paid','paid','void')),
 quotation_id uuid, deal_id uuid, contact_id uuid, company_id uuid,
 currency char(3) not null default 'AED',
 issue_date date, due_date date,
 subtotal numeric(16,2) not null default 0, discount_total numeric(16,2) not null default 0,
 tax_total numeric(16,2) not null default 0, total numeric(16,2) not null default 0,
 amount_paid numeric(16,2) not null default 0,
 balance_due numeric(16,2) generated always as (total-amount_paid) stored,
 terms text check (char_length(terms)<=10000),
 customer_notes text check (char_length(customer_notes)<=5000),
 payment_details text check (char_length(payment_details)<=2000),
 -- Both sides as they were on the day of issue; later changes never rewrite an issued invoice.
 issuer jsonb, customer jsonb,
 owner_id uuid references auth.users(id),
 created_by uuid references auth.users(id),
 issued_by uuid references auth.users(id), issued_at timestamptz,
 voided_by uuid references auth.users(id), voided_at timestamptz, void_reason text,
 overdue_notified_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique (organization_id,id),
 unique (organization_id,invoice_number),
 foreign key (organization_id,quotation_id) references public.quotations(organization_id,id) on delete set null (quotation_id),
 foreign key (organization_id,deal_id) references public.deals(organization_id,id) on delete set null (deal_id),
 foreign key (organization_id,contact_id) references public.contacts(organization_id,id) on delete set null (contact_id),
 foreign key (organization_id,company_id) references public.companies(organization_id,id) on delete set null (company_id),
 check (status='draft' or (invoice_number is not null and issued_at is not null and issue_date is not null and due_date is not null)),
 check (due_date is null or issue_date is null or due_date>=issue_date),
 check (amount_paid>=0 and amount_paid<=total)
);
-- One live invoice for each quotation, so the same sale is not invoiced twice.
create unique index sales_invoices_one_per_quotation on public.sales_invoices(organization_id,quotation_id) where status<>'void';
create index sales_invoices_list on public.sales_invoices(organization_id,created_at desc);
create index sales_invoices_open on public.sales_invoices(organization_id,due_date) where status in ('issued','partially_paid');
create index sales_invoices_owner on public.sales_invoices(organization_id,owner_id);
create index sales_invoices_company on public.sales_invoices(organization_id,company_id);
create index sales_invoices_contact on public.sales_invoices(organization_id,contact_id);
create index sales_invoices_deal on public.sales_invoices(organization_id,deal_id);

create table public.sales_invoice_items(
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id) on delete cascade,
 invoice_id uuid not null,
 product_id uuid,
 item_type text not null default 'custom' check (item_type in ('product','service','custom')),
 name text not null check (char_length(name) between 1 and 300),
 description text check (char_length(description)<=2000),
 quantity numeric(14,3) not null check (quantity>0),
 unit text not null default 'unit',
 unit_price numeric(16,2) not null check (unit_price>=0),
 discount_percent numeric(5,2) not null default 0 check (discount_percent between 0 and 100),
 tax_rate numeric(5,2) not null default 0 check (tax_rate between 0 and 100),
 tax_category text not null default 'standard' check (tax_category in ('standard','zero_rated','exempt','out_of_scope')),
 line_subtotal numeric(16,2) not null, line_discount numeric(16,2) not null,
 line_tax numeric(16,2) not null, line_total numeric(16,2) not null,
 sort_order integer not null default 0,
 unique (organization_id,id),
 foreign key (organization_id,invoice_id) references public.sales_invoices(organization_id,id) on delete cascade,
 foreign key (organization_id,product_id) references public.products(organization_id,id) on delete set null (product_id)
);
create index sales_invoice_items_invoice on public.sales_invoice_items(organization_id,invoice_id,sort_order);

create table public.sales_payments(
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id) on delete cascade,
 invoice_id uuid not null,
 amount numeric(16,2) not null check (amount>0),
 method text not null check (method in ('bank_transfer','card','cash','cheque','other')),
 reference text check (char_length(reference)<=120),
 notes text check (char_length(notes)<=500),
 paid_on date not null,
 -- The form sends one key, so a repeated click cannot record the money twice.
 request_id uuid not null,
 recorded_by uuid references auth.users(id), created_at timestamptz not null default now(),
 removed_by uuid references auth.users(id), removed_at timestamptz, removed_reason text,
 unique (organization_id,id),
 unique (organization_id,request_id),
 foreign key (organization_id,invoice_id) references public.sales_invoices(organization_id,id) on delete cascade
);
create index sales_payments_invoice on public.sales_payments(organization_id,invoice_id);

create trigger sales_invoices_updated_at before update on public.sales_invoices
 for each row execute function private.set_updated_at();
create trigger sales_invoices_audit after insert or delete on public.sales_invoices
 for each row execute function private.audit_row('organization','sales_invoices');
create trigger zz_contact_active_reference before insert or update of organization_id,contact_id on public.sales_invoices
 for each row execute function private.guard_active_contact_reference();
create trigger zz_company_active_reference before insert or update of organization_id,company_id on public.sales_invoices
 for each row execute function private.guard_active_company_reference();

-- An issued invoice keeps its number, amounts, dates and customer details.
create function private.guard_sales_invoice() returns trigger
language plpgsql set search_path='' as $$
begin
 if private.workflow_allowed('sales_invoice') then return new; end if;
 if to_jsonb(new)-array['quotation_id','deal_id','contact_id','company_id','owner_id','updated_at','balance_due']
  is distinct from to_jsonb(old)-array['quotation_id','deal_id','contact_id','company_id','owner_id','updated_at','balance_due']
  then perform private.fail('Invoices can only be changed through the invoice workflow.'); end if;
 return new;
end; $$;
create trigger sales_invoices_guard before update on public.sales_invoices
 for each row execute function private.guard_sales_invoice();

alter table public.sales_invoices enable row level security;
alter table public.sales_invoice_items enable row level security;
alter table public.sales_payments enable row level security;
create policy sales_invoices_select on public.sales_invoices for select to authenticated using (
 organization_id in (select private.readable_orgs('quotations','quotations.read'))
 or (organization_id,owner_id) in (select r.organization_id,r.owner_id from private.readable_owners('quotations','quotations.read') r)
 or organization_id in (select private.readable_orgs('quotations','quotations.approve'))
 or (organization_id,owner_id) in (select r.organization_id,r.owner_id from private.readable_owners('quotations','quotations.approve') r));
create policy sales_invoices_financial_scope on public.sales_invoices as restrictive for select to authenticated
 using (organization_id in (select private.raw_record_orgs('quotation')));
create policy sales_invoice_items_select on public.sales_invoice_items for select to authenticated
 using (exists(select 1 from public.sales_invoices i where i.organization_id=sales_invoice_items.organization_id and i.id=sales_invoice_items.invoice_id));
create policy sales_payments_select on public.sales_payments for select to authenticated
 using (exists(select 1 from public.sales_invoices i where i.organization_id=sales_payments.organization_id and i.id=sales_payments.invoice_id));

-- Every change goes through the functions below. The copied customer details are read through one of them too,
-- because a role may not see all customer fields.
revoke all on public.sales_invoices,public.sales_invoice_items,public.sales_payments from public,anon,authenticated;
grant select (id,organization_id,invoice_number,title,status,quotation_id,deal_id,contact_id,company_id,currency,issue_date,due_date,
 subtotal,discount_total,tax_total,total,amount_paid,balance_due,terms,customer_notes,payment_details,owner_id,created_by,issued_by,
 issued_at,voided_by,voided_at,void_reason,created_at,updated_at) on public.sales_invoices to authenticated;
grant select on public.sales_invoice_items,public.sales_payments to authenticated;
grant all on public.sales_invoices,public.sales_invoice_items,public.sales_payments to service_role;

create function private.org_today(p_org uuid) returns date
language sql stable security definer set search_path='' as $$
 select (now() at time zone coalesce(z.name,'UTC'))::date from public.organizations o
  left join pg_catalog.pg_timezone_names z on z.name=o.timezone where o.id=p_org
$$;

create function private.sales_invoice_can(p_org uuid,p_permission text,p_owner uuid,p_write boolean) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(private.crm_can(p_org,'quotations',p_permission,p_owner,p_write),false)
  and private.quotation_pricing_allowed(p_org,p_write) and private.workspace_quotation_title_allowed(p_org,p_write)
$$;

create function private.lock_sales_invoice(p_invoice uuid,p_permission text) returns public.sales_invoices
language plpgsql security definer set search_path='' as $$
declare i public.sales_invoices%rowtype;
begin
 select * into i from public.sales_invoices where id=p_invoice for update;
 if not found or not private.sales_invoice_can(i.organization_id,p_permission,i.owner_id,true) then perform private.forbid(); end if;
 return i;
end; $$;

create function private.write_sales_invoice_items(p_org uuid,p_invoice uuid,p_items jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare item jsonb; n integer:=0; product public.products%rowtype; category text; rate numeric; qty numeric; price numeric; pct numeric;
 sub numeric; disc numeric; tax numeric;
begin
 if jsonb_typeof(coalesce(p_items,'null'::jsonb))<>'array' or jsonb_array_length(p_items) not between 1 and 200
  then perform private.fail('An invoice needs between 1 and 200 items.'); end if;
 delete from public.sales_invoice_items where organization_id=p_org and invoice_id=p_invoice;
 for item in select * from jsonb_array_elements(p_items) loop
  n:=n+1; product:=null;
  if nullif(item->>'product_id','') is not null then
   select * into product from public.products p where p.id=(item->>'product_id')::uuid and p.organization_id=p_org;
   if not found then perform private.fail('Product on line '||n||' was not found.'); end if;
  end if;
  pct:=coalesce((item->>'discount_percent')::numeric,0);
  if product.max_discount_percent is not null and pct>product.max_discount_percent
   then perform private.fail('Discount on line '||n||' exceeds the maximum allowed for '||product.name||'.'); end if;
  category:=coalesce(item->>'tax_category','standard');
  rate:=case when category='standard' then coalesce((item->>'tax_rate')::numeric,0) else 0 end;
  qty:=round((item->>'quantity')::numeric,3); price:=round((item->>'unit_price')::numeric,2);
  sub:=round(qty*price,2); disc:=round(sub*pct/100,2); tax:=round((sub-disc)*rate/100,2);
  insert into public.sales_invoice_items(organization_id,invoice_id,product_id,item_type,name,description,quantity,unit,unit_price,
   discount_percent,tax_rate,tax_category,line_subtotal,line_discount,line_tax,line_total,sort_order)
  values(p_org,p_invoice,product.id,coalesce(item->>'item_type','custom'),btrim(item->>'name'),nullif(btrim(item->>'description'),''),qty,
   coalesce(nullif(btrim(item->>'unit'),''),'unit'),price,pct,rate,category,sub,disc,tax,sub-disc+tax,n);
 end loop;
 update public.sales_invoices i set subtotal=x.s,discount_total=x.d,tax_total=x.t,total=x.g
  from (select sum(line_subtotal) s,sum(line_discount) d,sum(line_tax) t,sum(line_total) g
   from public.sales_invoice_items where organization_id=p_org and invoice_id=p_invoice) x
  where i.organization_id=p_org and i.id=p_invoice;
end; $$;

create function public.save_sales_invoice(p_org uuid,p_invoice uuid,p_payload jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare i public.sales_invoices%rowtype; target uuid; v_issue date; v_due date;
begin
 v_issue:=coalesce(nullif(p_payload->>'issue_date','')::date,private.org_today(p_org));
 v_due:=coalesce(nullif(p_payload->>'due_date','')::date,v_issue);
 if v_due<v_issue then perform private.fail('The due date must be on or after the invoice date.'); end if;
 if nullif(p_payload->>'deal_id','') is not null and not exists(select 1 from public.deals d where d.organization_id=p_org
  and d.id=(p_payload->>'deal_id')::uuid and d.deleted_at is null
  and private.crm_can(p_org,'deals','deals.read',d.owner_id,false)) then perform private.fail('Deal not found.'); end if;
 perform private.allow_workflow('sales_invoice');
 if p_invoice is null then
  if not private.sales_invoice_can(p_org,'quotations.create',(select auth.uid()),true) then perform private.forbid(); end if;
  insert into public.sales_invoices(organization_id,title,currency,deal_id,contact_id,company_id,issue_date,due_date,terms,customer_notes,payment_details,owner_id,created_by)
  values(p_org,btrim(p_payload->>'title'),p_payload->>'currency',nullif(p_payload->>'deal_id','')::uuid,nullif(p_payload->>'contact_id','')::uuid,
   nullif(p_payload->>'company_id','')::uuid,v_issue,v_due,p_payload->>'terms',p_payload->>'customer_notes',p_payload->>'payment_details',
   (select auth.uid()),(select auth.uid())) returning id into target;
 else
  i:=private.lock_sales_invoice(p_invoice,'quotations.update');
  if i.organization_id is distinct from p_org then perform private.forbid(); end if;
  if i.status<>'draft' then perform private.fail('This invoice is already issued and can no longer be edited.'); end if;
  target:=i.id;
  update public.sales_invoices set title=btrim(p_payload->>'title'),currency=p_payload->>'currency',
   deal_id=nullif(p_payload->>'deal_id','')::uuid,contact_id=nullif(p_payload->>'contact_id','')::uuid,company_id=nullif(p_payload->>'company_id','')::uuid,
   issue_date=v_issue,due_date=v_due,terms=p_payload->>'terms',customer_notes=p_payload->>'customer_notes',payment_details=p_payload->>'payment_details'
   where id=target;
 end if;
 perform private.write_sales_invoice_items(p_org,target,p_payload->'items');
 perform private.end_workflow('sales_invoice');
 return target;
end; $$;

-- A draft with the accepted quotation's own lines and prices.
create function public.create_sales_invoice_from_quotation(p_quotation uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare q public.quotations%rowtype; v public.quotation_versions%rowtype; target uuid; cfg jsonb; today date;
begin
 select * into q from public.quotations where id=p_quotation and deleted_at is null for update;
 if not found or not private.sales_invoice_can(q.organization_id,'quotations.read',q.owner_id,false)
  or not private.sales_invoice_can(q.organization_id,'quotations.create',q.owner_id,true) then perform private.forbid(); end if;
 if q.customer_status<>'accepted' then perform private.fail('Only a quotation the customer accepted can be invoiced.'); end if;
 if exists(select 1 from public.sales_invoices s where s.organization_id=q.organization_id and s.quotation_id=q.id and s.status<>'void')
  then perform private.fail('This quotation already has an invoice.'); end if;
 select * into v from public.quotation_versions where organization_id=q.organization_id and id=q.current_version_id;
 select invoice_settings into cfg from public.organization_settings where organization_id=q.organization_id;
 today:=private.org_today(q.organization_id);
 perform private.allow_workflow('sales_invoice');
 insert into public.sales_invoices(organization_id,title,currency,quotation_id,deal_id,contact_id,company_id,issue_date,due_date,terms,customer_notes,
  payment_details,subtotal,discount_total,tax_total,total,owner_id,created_by)
 select q.organization_id,q.title,q.currency,q.id,q.deal_id,
  (select c.id from public.contacts c where c.organization_id=q.organization_id and c.id=q.contact_id and c.archived_at is null and c.deleted_at is null
    and private.crm_can(q.organization_id,'contacts','contacts.read',c.owner_id,false)),
  (select c.id from public.companies c where c.organization_id=q.organization_id and c.id=q.company_id and c.archived_at is null and c.deleted_at is null
    and private.crm_can(q.organization_id,'companies','companies.read',c.owner_id,false)),
  today,today+coalesce((cfg->>'due_days')::integer,30),nullif(cfg->>'terms',''),null,nullif(cfg->>'payment_details',''),
  v.subtotal,v.discount_total,v.tax_total,v.total,coalesce(q.owner_id,(select auth.uid())),(select auth.uid())
 returning id into target;
 insert into public.sales_invoice_items(organization_id,invoice_id,product_id,item_type,name,description,quantity,unit,unit_price,discount_percent,
  tax_rate,tax_category,line_subtotal,line_discount,line_tax,line_total,sort_order)
 select organization_id,target,product_id,item_type,name,left(description,2000),quantity,unit,unit_price,discount_percent,tax_rate,tax_category,
  line_subtotal,line_discount,line_tax,line_total,sort_order
 from public.quotation_items where organization_id=q.organization_id and version_id=v.id;
 perform private.end_workflow('sales_invoice');
 return target;
end; $$;

create function private.sales_invoice_issuer(p_org uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('name',o.name,'address',nullif(concat_ws(', ',nullif(o.address,''),nullif(o.city,''),nullif(o.country,'')),''),
  'trn',nullif(o.tax_registration_number,''),'email',o.contact_email,'phone',o.contact_phone,'website',o.website)
 from public.organizations o where o.id=p_org
$$;
create function private.sales_invoice_customer(p_org uuid,p_company uuid,p_contact uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('name',coalesce(nullif(c.legal_name,''),c.name,p.full_name),
  'contact',case when c.id is not null then p.full_name end,'trn',nullif(c.tax_registration_number,''),
  'email',coalesce(c.email::text,p.email::text),
  'address',(select nullif(concat_ws(', ',nullif(a->>'line1',''),nullif(a->>'city',''),nullif(a->>'country','')),'')
   from jsonb_array_elements(case when jsonb_typeof(c.addresses)='array' then c.addresses else '[]'::jsonb end) with ordinality x(a,n)
   order by (lower(btrim(a->>'label'))='billing') desc nulls last,(lower(btrim(a->>'label'))='primary') desc nulls last,n limit 1))
 from (select 1) one
 left join public.companies c on c.organization_id=p_org and c.id=p_company
 left join public.contacts p on p.organization_id=p_org and p.id=p_contact
$$;

-- Who may issue: a person who approves quotations, or the seller when the customer accepted at least this amount.
create function private.sales_invoice_issuable(i public.sales_invoices) returns boolean
language sql stable security definer set search_path='' as $$
 select private.sales_invoice_can(i.organization_id,'quotations.approve',i.owner_id,true)
  or (private.sales_invoice_can(i.organization_id,'quotations.send',i.owner_id,true) and exists(
   select 1 from public.quotations q join public.quotation_versions v on v.organization_id=q.organization_id and v.id=q.current_version_id
   where q.organization_id=i.organization_id and q.id=i.quotation_id and q.deleted_at is null and q.customer_status='accepted'
    and q.currency=i.currency and i.total<=v.total
    and q.company_id is not distinct from i.company_id and q.contact_id is not distinct from i.contact_id))
$$;

create function public.sales_invoice_rights(p_invoice uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare i public.sales_invoices%rowtype;
begin
 select * into i from public.sales_invoices where id=p_invoice;
 if not found or not (private.sales_invoice_can(i.organization_id,'quotations.read',i.owner_id,false)
   or private.sales_invoice_can(i.organization_id,'quotations.approve',i.owner_id,false)) then return null; end if;
 return jsonb_build_object(
  'edit',i.status='draft' and private.sales_invoice_can(i.organization_id,'quotations.update',i.owner_id,true),
  'issue',i.status='draft' and private.sales_invoice_issuable(i),
  'pay',i.status in ('issued','partially_paid') and private.sales_invoice_can(i.organization_id,'quotations.approve',i.owner_id,true),
  'correct',i.status<>'void' and private.sales_invoice_can(i.organization_id,'quotations.approve',i.owner_id,true));
end; $$;

create function public.issue_sales_invoice(p_invoice uuid) returns text
language plpgsql security definer set search_path='' as $$
declare i public.sales_invoices%rowtype; buyer jsonb; cfg jsonb; v_number text;
begin
 i:=private.lock_sales_invoice(p_invoice,'quotations.read');
 if i.status<>'draft' then perform private.fail('This invoice is already issued.'); end if;
 if not private.sales_invoice_issuable(i)
  then perform private.fail('A manager has to issue this invoice, because it does not match a quotation the customer accepted.'); end if;
 if i.total<=0 then perform private.fail('An invoice needs an amount above zero.'); end if;
 buyer:=private.sales_invoice_customer(i.organization_id,i.company_id,i.contact_id);
 if nullif(buyer->>'name','') is null then perform private.fail('Choose the customer before issuing the invoice.'); end if;
 if i.issue_date>private.org_today(i.organization_id) then perform private.fail('The invoice date cannot be in the future.'); end if;
 select invoice_settings into cfg from public.organization_settings where organization_id=i.organization_id;
 v_number:=private.next_document_number(i.organization_id::text,'sales_invoice',coalesce(nullif(cfg->>'prefix',''),'INV'));
 perform private.allow_workflow('sales_invoice');
 update public.sales_invoices set status='issued',invoice_number=v_number,issued_at=now(),issued_by=(select auth.uid()),
  issuer=private.sales_invoice_issuer(i.organization_id),customer=buyer where id=i.id;
 perform private.end_workflow('sales_invoice');
 perform private.log_audit('organization',i.organization_id,'sales_invoice.issued','sales_invoices',i.id,v_number,null);
 if i.owner_id is distinct from (select auth.uid()) and i.owner_id is not null then
  perform private.workspace_notice(i.organization_id,i.owner_id,'quotation.invoice_issued','Invoice '||v_number||' was issued',
   'تم إصدار الفاتورة '||v_number,'/app/invoices/'||i.id);
 end if;
 return v_number;
end; $$;

create function private.refresh_sales_invoice_balance(p_invoice uuid) returns text
language plpgsql security definer set search_path='' as $$
declare paid numeric; result text;
begin
 select coalesce(sum(amount),0) into paid from public.sales_payments where invoice_id=p_invoice and removed_at is null;
 perform private.allow_workflow('sales_invoice');
 update public.sales_invoices set amount_paid=paid,
  status=case when paid>=total then 'paid' when paid>0 then 'partially_paid' else 'issued' end where id=p_invoice returning status into result;
 perform private.end_workflow('sales_invoice');
 return result;
end; $$;

create function public.record_sales_payment(p_invoice uuid,p_payload jsonb) returns text
language plpgsql security definer set search_path='' as $$
declare i public.sales_invoices%rowtype; v_amount numeric:=round((p_payload->>'amount')::numeric,2); v_paid date; result text;
begin
 i:=private.lock_sales_invoice(p_invoice,'quotations.approve');
 if exists(select 1 from public.sales_payments where organization_id=i.organization_id and request_id=(p_payload->>'request_id')::uuid)
  then return i.status; end if;
 if i.status not in ('issued','partially_paid') then perform private.fail('Payments can only be recorded on an issued invoice that is not fully paid.'); end if;
 if v_amount is null or v_amount<=0 then perform private.fail('Enter an amount above zero.'); end if;
 if v_amount>i.balance_due then perform private.fail('The payment is more than the amount still due.'); end if;
 v_paid:=coalesce(nullif(p_payload->>'paid_on','')::date,private.org_today(i.organization_id));
 if v_paid>private.org_today(i.organization_id) then perform private.fail('The payment date cannot be in the future.'); end if;
 insert into public.sales_payments(organization_id,invoice_id,amount,method,reference,notes,paid_on,request_id,recorded_by)
 values(i.organization_id,i.id,v_amount,p_payload->>'method',nullif(btrim(p_payload->>'reference'),''),nullif(btrim(p_payload->>'notes'),''),
  v_paid,(p_payload->>'request_id')::uuid,(select auth.uid()));
 result:=private.refresh_sales_invoice_balance(i.id);
 perform private.log_audit('organization',i.organization_id,'sales_invoice.payment_recorded','sales_invoices',i.id,i.invoice_number,
  jsonb_build_object('amount',v_amount,'currency',i.currency));
 if i.owner_id is distinct from (select auth.uid()) and i.owner_id is not null then
  perform private.workspace_notice(i.organization_id,i.owner_id,'quotation.invoice_payment',
   case when result='paid' then 'Invoice '||i.invoice_number||' is fully paid' else 'Part payment received for invoice '||i.invoice_number end,
   case when result='paid' then 'تم سداد الفاتورة '||i.invoice_number||' بالكامل' else 'تم استلام دفعة جزئية للفاتورة '||i.invoice_number end,
   '/app/invoices/'||i.id);
 end if;
 return result;
end; $$;

-- A wrong payment is crossed out with a reason and stays in the history.
create function public.remove_sales_payment(p_payment uuid,p_reason text) returns text
language plpgsql security definer set search_path='' as $$
declare p public.sales_payments%rowtype; i public.sales_invoices%rowtype; result text;
begin
 select * into p from public.sales_payments where id=p_payment;
 if not found then perform private.forbid(); end if;
 i:=private.lock_sales_invoice(p.invoice_id,'quotations.approve');
 if char_length(btrim(coalesce(p_reason,''))) not between 3 and 500 then perform private.fail('Give a short reason.'); end if;
 update public.sales_payments set removed_at=now(),removed_by=(select auth.uid()),removed_reason=btrim(p_reason)
  where id=p.id and removed_at is null;
 if not found then perform private.fail('This payment was already removed.'); end if;
 result:=private.refresh_sales_invoice_balance(i.id);
 perform private.log_audit('organization',i.organization_id,'sales_invoice.payment_removed','sales_invoices',i.id,i.invoice_number,
  jsonb_build_object('amount',p.amount,'reason',btrim(p_reason)));
 return result;
end; $$;

create function public.void_sales_invoice(p_invoice uuid,p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare i public.sales_invoices%rowtype;
begin
 i:=private.lock_sales_invoice(p_invoice,'quotations.approve');
 if i.status not in ('issued','partially_paid','paid') then perform private.fail('Only an issued invoice can be cancelled.'); end if;
 if i.amount_paid>0 then perform private.fail('Remove the recorded payments before cancelling this invoice.'); end if;
 if char_length(btrim(coalesce(p_reason,''))) not between 3 and 500 then perform private.fail('Give a short reason.'); end if;
 perform private.allow_workflow('sales_invoice');
 update public.sales_invoices set status='void',voided_at=now(),voided_by=(select auth.uid()),void_reason=btrim(p_reason) where id=i.id;
 perform private.end_workflow('sales_invoice');
 perform private.log_audit('organization',i.organization_id,'sales_invoice.voided','sales_invoices',i.id,i.invoice_number,jsonb_build_object('reason',btrim(p_reason)));
end; $$;

-- Only a draft can be deleted: it never had a number and nobody received it.
create function public.delete_sales_invoice_draft(p_invoice uuid) returns void
language plpgsql security definer set search_path='' as $$
declare i public.sales_invoices%rowtype;
begin
 i:=private.lock_sales_invoice(p_invoice,'quotations.update');
 if i.status<>'draft' then perform private.fail('An issued invoice cannot be deleted. Cancel it instead.'); end if;
 delete from public.sales_invoices where id=i.id;
end; $$;

create function public.sales_invoice_parties(p_invoice uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare i public.sales_invoices%rowtype;
begin
 select * into i from public.sales_invoices where id=p_invoice;
 if not found or not private.quotation_raw_visible(i.organization_id) or not (
   coalesce(private.crm_can(i.organization_id,'quotations','quotations.read',i.owner_id,false),false)
   or coalesce(private.crm_can(i.organization_id,'quotations','quotations.approve',i.owner_id,false),false)) then return null; end if;
 return jsonb_build_object('issuer',coalesce(i.issuer,private.sales_invoice_issuer(i.organization_id)),
  'customer',case when private.workspace_raw_crm_allowed(i.organization_id,'company') and private.workspace_raw_crm_allowed(i.organization_id,'contact')
   then coalesce(i.customer,private.sales_invoice_customer(i.organization_id,i.company_id,i.contact_id)) end);
end; $$;

-- Row security applies, so each person gets the totals of the invoices they can open. Currencies are never added together.
create function public.sales_invoice_summary(p_org uuid) returns table(currency text,open_total numeric,open_count bigint,overdue_total numeric,
 overdue_count bigint,received_month numeric,today date)
language sql stable security invoker set search_path='' as $$
 with d as (select private.org_today(p_org) t),
 a as (select i.currency::text c,
   coalesce(sum(i.balance_due) filter (where i.status in ('issued','partially_paid')),0) o,count(*) filter (where i.status in ('issued','partially_paid')) oc,
   coalesce(sum(i.balance_due) filter (where i.status in ('issued','partially_paid') and i.due_date<d.t),0) l,
   count(*) filter (where i.status in ('issued','partially_paid') and i.due_date<d.t) lc
  from public.sales_invoices i cross join d where i.organization_id=p_org and i.status not in ('draft','void') group by 1),
 r as (select i.currency::text c,sum(p.amount) s from public.sales_payments p
  join public.sales_invoices i on i.organization_id=p.organization_id and i.id=p.invoice_id cross join d
  where p.organization_id=p_org and p.removed_at is null and p.paid_on>=date_trunc('month',d.t)::date and p.paid_on<=d.t group by 1)
 select a.c,a.o,a.oc,a.l,a.lc,coalesce(r.s,0),d.t from a cross join d left join r on r.c=a.c order by a.o desc,a.c
$$;

create function public.save_sales_invoice_settings(p_org uuid,p_settings jsonb) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not coalesce(private.crm_allowed(p_org,'settings','settings.manage',true),false)
  or not coalesce(private.crm_allowed(p_org,'quotations','quotations.manage',true),false) then perform private.forbid(); end if;
 if coalesce(p_settings->>'prefix','') !~ '^[A-Z0-9-]{1,10}$' then perform private.fail('Use 1 to 10 capital letters, digits or dashes.'); end if;
 if (p_settings->>'due_days')::integer not between 0 and 365 then perform private.fail('Choose between 0 and 365 days.'); end if;
 if char_length(coalesce(p_settings->>'terms',''))>10000 or char_length(coalesce(p_settings->>'payment_details',''))>2000
  then perform private.fail('The text is too long.'); end if;
 update public.organization_settings set invoice_settings=jsonb_build_object('prefix',p_settings->>'prefix','due_days',(p_settings->>'due_days')::integer,
  'terms',btrim(coalesce(p_settings->>'terms','')),'payment_details',btrim(coalesce(p_settings->>'payment_details',''))) where organization_id=p_org;
 perform private.log_audit('organization',p_org,'sales_invoice.settings_saved','organization_settings',null,null,null);
end; $$;

-- One notice for each invoice, the first time it is found overdue.
create function public.emit_sales_invoice_overdue_notices(p_limit integer) returns integer
language plpgsql security definer set search_path='' as $$
declare i record; n integer:=0;
begin
 perform private.allow_workflow('sales_invoice');
 for i in select s.id,s.organization_id,s.owner_id,s.invoice_number from public.sales_invoices s
   join public.organizations o on o.id=s.organization_id and o.status='active'
   where s.status in ('issued','partially_paid') and s.overdue_notified_at is null and s.owner_id is not null
    and s.due_date<current_date+1 and s.due_date<private.org_today(s.organization_id) and private.module_enabled(s.organization_id,'quotations')
   order by s.due_date,s.id limit greatest(1,least(500,coalesce(p_limit,200))) for update of s skip locked loop
  update public.sales_invoices set overdue_notified_at=now() where id=i.id;
  perform private.workspace_notice(i.organization_id,i.owner_id,'quotation.invoice_overdue','Invoice '||i.invoice_number||' is overdue',
   'تأخر سداد الفاتورة '||i.invoice_number,'/app/invoices/'||i.id);
  n:=n+1;
 end loop;
 perform private.end_workflow('sales_invoice');
 return n;
end; $$;

-- When someone leaves, their drafts and unpaid invoices move with their other open work.
do $$
declare def text; part text:='  foreach v_entity in array array[''leads'',''contacts'',''companies'',''deals'',''activities''] loop';
begin
 def:=pg_catalog.pg_get_functiondef('public.complete_workspace_offboarding(uuid,uuid,uuid,boolean)'::regprocedure);
 if length(def)-length(replace(def,part,''))<>length(part) then raise exception 'The leaver function has changed; review this migration'; end if;
 execute replace(def,part,'  if exists(select 1 from public.sales_invoices s where s.organization_id=p_org and s.owner_id=v_departing.user_id
    and s.status in (''draft'',''issued'',''partially_paid'')) then
    if not private.offboarding_quotation_owner_eligible(p_org,v_recipient.role_id,false)
      then perform private.fail(''Choose a receiving member who can handle every active quotation and invoice.''); end if;
    update public.sales_invoices set owner_id=v_recipient.user_id where organization_id=p_org and owner_id=v_departing.user_id
      and status in (''draft'',''issued'',''partially_paid'');
  end if;

'||part);
end $$;

revoke all on function private.org_today(uuid),private.guard_sales_invoice(),private.sales_invoice_can(uuid,text,uuid,boolean),
 private.lock_sales_invoice(uuid,text),private.write_sales_invoice_items(uuid,uuid,jsonb),private.sales_invoice_issuer(uuid),
 private.sales_invoice_customer(uuid,uuid,uuid),private.sales_invoice_issuable(public.sales_invoices),private.refresh_sales_invoice_balance(uuid),
 public.save_sales_invoice(uuid,uuid,jsonb),public.create_sales_invoice_from_quotation(uuid),public.sales_invoice_rights(uuid),
 public.issue_sales_invoice(uuid),public.record_sales_payment(uuid,jsonb),public.remove_sales_payment(uuid,text),
 public.void_sales_invoice(uuid,text),public.delete_sales_invoice_draft(uuid),public.sales_invoice_parties(uuid),
 public.sales_invoice_summary(uuid),public.save_sales_invoice_settings(uuid,jsonb),public.emit_sales_invoice_overdue_notices(integer)
 from public,anon,authenticated,service_role;
grant execute on function private.org_today(uuid),public.save_sales_invoice(uuid,uuid,jsonb),public.create_sales_invoice_from_quotation(uuid),
 public.sales_invoice_rights(uuid),public.issue_sales_invoice(uuid),public.record_sales_payment(uuid,jsonb),public.remove_sales_payment(uuid,text),
 public.void_sales_invoice(uuid,text),public.delete_sales_invoice_draft(uuid),public.sales_invoice_parties(uuid),
 public.sales_invoice_summary(uuid),public.save_sales_invoice_settings(uuid,jsonb) to authenticated;
grant execute on function public.emit_sales_invoice_overdue_notices(integer) to service_role;
