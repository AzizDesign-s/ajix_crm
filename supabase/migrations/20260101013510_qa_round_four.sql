-- Improvements from the fourth QA round (docs/testing/QA-REPORT-ROUND-4.md).

-- EM1: a phone number is found however it is typed: 050 123 4567, +971501234567 or 00971501234567.
-- Keep in step with phoneSearchDigits in src/lib/phone.ts.
create function private.phone_search_digits(p_term text) returns text
language sql immutable set search_path='' as $$
 select case when length(d)<5 then null when length(d)>9 then right(d,9) else d end
 from (select case when btrim(coalesce(p_term,'')) ~ '^[+0-9 ()./-]+$'
  then ltrim(regexp_replace(p_term,'[^0-9]','','g'),'0') end as d) x where d is not null
$$;

do $$
declare def text; part text; next_part text; pair text[];
begin
 def:=pg_catalog.pg_get_functiondef('public.global_search(uuid,text)'::regprocedure);
 foreach pair slice 1 in array array[
  ['  v_result jsonb;','  v_result jsonb;
  v_digits text;'],
  ['  v_lead := private.','  v_digits := private.phone_search_digits(left(btrim(p_query),80));
  v_lead := private.'],
  ['(v_lead?''phone'' and l.phone ilike v_pattern)','(v_lead?''phone'' and (l.phone ilike v_pattern or l.phone_normalized like ''%''||v_digits||''%''))'],
  ['(v_contact?''phone'' and c.phone ilike v_pattern)','(v_contact?''phone'' and (c.phone ilike v_pattern or c.phone_normalized like ''%''||v_digits||''%''))']
 ] loop
  part:=pair[1]; next_part:=pair[2];
  if length(def)-length(replace(def,part,''))<>length(part) then raise exception 'The search function has changed; review this migration'; end if;
  def:=replace(def,part,next_part);
 end loop;
 execute def;
end $$;

-- SA5: the customer's workspace managers are told in the app about changes to their trial and invoices.
create function private.notify_customer_managers(p_org uuid,p_type text,p_en text,p_ar text,p_link text) returns void
language sql security definer set search_path='' as $$
 insert into public.notifications(organization_id,user_id,type,title,link)
 select p_org,m.user_id,p_type,case when p.locale='ar' then p_ar else p_en end,p_link
 from public.organization_memberships m
 join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
 left join public.profiles p on p.id=m.user_id
 where m.organization_id=p_org and m.status='active' and m.license_key='full'
  and (r.is_superuser or exists(select 1 from public.role_permissions x where x.organization_id=m.organization_id
   and x.role_id=m.role_id and x.permission_key='settings.manage'));
$$;

create function private.notify_billing_change() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_number text; v_currency text;
begin
 if tg_table_name='billing_invoices' then
  perform private.notify_customer_managers(new.organization_id,'subscription.invoice_voided',
   'Invoice '||new.invoice_number||' was cancelled. Nothing is due on it.',
   'أُلغيت الفاتورة '||new.invoice_number||' ولا يوجد مبلغ مستحق عليها','/app/billing');
 elsif tg_table_name='billing_credit_adjustments' then
  select invoice_number,currency into v_number,v_currency from public.billing_invoices where id=new.invoice_id;
  perform private.notify_customer_managers(new.organization_id,'subscription.invoice_credited',
   v_currency||' '||to_char(new.amount,'FM999,999,999,990.00')||' was credited to invoice '||v_number,
   'أُضيف رصيد بقيمة '||to_char(new.amount,'FM999,999,999,990.00')||' '||v_currency||' إلى الفاتورة '||v_number,'/app/billing');
 else
  perform private.notify_customer_managers(new.organization_id,'subscription.trial_changed',
   'Your trial now ends on '||to_char(new.trial_ends_at at time zone 'Asia/Dubai','YYYY-MM-DD'),
   'تنتهي الفترة التجريبية الآن في '||to_char(new.trial_ends_at at time zone 'Asia/Dubai','YYYY-MM-DD'),'/app/billing');
 end if;
 return new;
end; $$;
create trigger billing_invoice_voided_notice after update of status on public.billing_invoices
 for each row when (old.status<>'draft' and old.status<>'void' and new.status='void') execute function private.notify_billing_change();
create trigger billing_credit_notice after insert on public.billing_credit_adjustments
 for each row execute function private.notify_billing_change();
create trigger subscription_trial_notice after update of trial_ends_at on public.subscriptions
 for each row when (new.status='trialing' and new.trial_ends_at is not null and new.trial_ends_at is distinct from old.trial_ends_at)
 execute function private.notify_billing_change();

revoke all on function private.phone_search_digits(text),private.notify_customer_managers(uuid,text,text,text,text),
 private.notify_billing_change() from public,anon,authenticated,service_role;
