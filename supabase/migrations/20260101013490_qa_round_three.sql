-- Improvements from the third QA round (docs/testing/QA-REPORT-ROUND-3.md).

-- SA1: the customer's workspace managers are told in the app as soon as an invoice is issued.
create function private.notify_invoice_issued() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into public.notifications(organization_id,user_id,type,title,link)
 select new.organization_id,m.user_id,'subscription.invoice_issued',
  case when p.locale='ar' then 'فاتورة جديدة '||new.invoice_number||' مستحقة في '||new.due_date
   else 'New invoice '||new.invoice_number||', due '||new.due_date end,'/app/billing'
 from public.organization_memberships m
 join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
 left join public.profiles p on p.id=m.user_id
 where m.organization_id=new.organization_id and m.status='active' and m.license_key='full'
  and (r.is_superuser or exists(select 1 from public.role_permissions x where x.organization_id=m.organization_id
   and x.role_id=m.role_id and x.permission_key='settings.manage'));
 return new;
end; $$;
create trigger billing_invoice_issued_notice after update of status on public.billing_invoices
 for each row when (old.status='draft' and new.status='issued') execute function private.notify_invoice_issued();

-- OA2: the quotation's owner, and the people who submitted and approved it, are told what the customer answered.
create function private.notify_quotation_response() returns trigger
language plpgsql security definer set search_path='' as $$
declare q public.quotations%rowtype; person uuid; told boolean:=false; en text; ar text;
begin
 select * into q from public.quotations where id=new.quotation_id and organization_id=new.organization_id;
 if not found then return new; end if;
 en:=case new.event when 'accepted' then 'Customer accepted quotation ' when 'declined' then 'Customer declined quotation '
  else 'Customer asked for changes to quotation ' end||q.quote_number;
 ar:=case new.event when 'accepted' then 'قبل العميل عرض السعر ' when 'declined' then 'رفض العميل عرض السعر '
  else 'طلب العميل تعديل عرض السعر ' end||q.quote_number;
 for person in select distinct u from public.quotation_versions v cross join lateral unnest(array[q.owner_id,v.submitted_by,v.approved_by]) u
  where v.id=new.version_id and v.organization_id=new.organization_id and u is not null loop
  told:=true;
  if person is distinct from new.recorded_by then
   perform private.workspace_notice(new.organization_id,person,'quotation.customer_'||new.event,en,ar,'/app/quotations/'||q.id);
  end if;
 end loop;
 if not told then
  perform private.notify_permission_holders(new.organization_id,'quotations.approve',new.recorded_by,'quotation.customer_'||new.event,en,null,'/app/quotations/'||q.id);
 end if;
 return new;
end; $$;
create trigger quotation_response_notice after insert on public.quotation_responses
 for each row when (new.event in ('accepted','declined','revision_requested')) execute function private.notify_quotation_response();

-- OA3 and OA10: the customer sees what they are answering, and the link lasts as long as the quotation is valid.
CREATE OR REPLACE FUNCTION public.workspace_quotation_response_link(p_org uuid, p_quote uuid, p_version uuid, p_intent text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare q public.quotations%rowtype; raw_token text; v_until timestamptz;
begin
 select * into q from public.quotations where organization_id=p_org and id=p_quote and deleted_at is null for update;
 if not found or not private.quotation_pricing_allowed(p_org,false)
  or not coalesce(private.crm_can(p_org,'quotations','quotations.send',q.owner_id,true),false)
  then perform private.forbid(); end if;
 if p_intent is null or p_intent not in ('issue','revoke') then perform private.forbid(); end if;
 if p_version is null or p_version is distinct from q.current_version_id then perform private.forbid(); end if;
 if p_intent='issue' then
   if not private.quote_link_usable(p_org,p_quote,p_version) then perform private.forbid(); end if;
   if q.contact_id is not null then
     perform 1 from public.contacts c where c.organization_id=p_org and c.id=q.contact_id and c.deleted_at is null and c.archived_at is null for share;
     if not found then perform private.forbid(); end if;
   end if;
 end if;
 update private.quotation_customer_links set revoked_at=statement_timestamp()
  where organization_id=p_org and quote_id=p_quote and used_at is null and revoked_at is null;
 if p_intent='issue' then
   -- The link works until the end of the quotation's last valid day, in the workspace's own time.
   select ((v.valid_until+1)::timestamp at time zone coalesce(z.name,'UTC')) into v_until
    from public.quotation_versions v join public.organizations o on o.id=v.organization_id
    left join pg_catalog.pg_timezone_names z on z.name=o.timezone
    where v.organization_id=p_org and v.id=p_version;
   raw_token:=private.random_token(32);
   insert into private.quotation_customer_links(digest,organization_id,quote_id,version_id,expires_at,issued_by)
   values(private.sha256_hex(raw_token),p_org,p_quote,p_version,v_until,(select auth.uid()));
 end if;
 perform private.log_audit('organization',p_org,'quotation.response_link_'||p_intent,'quotations',p_quote,null,
    jsonb_build_object('version_id',p_version));
 return raw_token;
end; $function$;

CREATE OR REPLACE FUNCTION public.redeem_quotation_response_link(p_digest text, p_intent text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  -- Only what the customer's own document shows: no internal notes, owner, cost or other versions.
  return (select jsonb_build_object('quote_number',q.quote_number,'version_no',revision,'title',q.title,'currency',q.currency,
    'organization',o.name,'issue_date',v.issue_date,'valid_until',v.valid_until,'terms',v.terms,'customer_notes',v.customer_notes,
    'subtotal',v.subtotal,'discount_total',v.discount_total,'tax_total',v.tax_total,'total',v.total,
    'items',coalesce((select jsonb_agg(jsonb_build_object('name',i.name,'description',i.description,'quantity',i.quantity,'unit',i.unit,
      'unit_price',i.unit_price,'discount_percent',i.discount_percent,'line_total',i.line_total) order by i.sort_order,i.id)
      from public.quotation_items i where i.organization_id=l.organization_id and i.version_id=l.version_id),'[]'::jsonb))
   from public.quotation_versions v join public.organizations o on o.id=v.organization_id
   where v.organization_id=l.organization_id and v.id=l.version_id);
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
end; $function$;

-- SA2: any unpaid invoice past its due date counts, also when part of it is paid.
CREATE OR REPLACE FUNCTION public.platform_analytics(p_months integer DEFAULT 12)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.has_platform_permission('analytics.read') then perform private.forbid(); end if;
  return jsonb_build_object(
    'monthly', coalesce((select jsonb_agg(x order by x.month) from (
      select to_char(m, 'YYYY-MM') as month,
        (select count(*) from public.organizations o where date_trunc('month', o.created_at) = m) as new_organizations,
        (select coalesce(sum(p.amount), 0) from public.billing_payments p join public.billing_invoices i on i.id = p.invoice_id where i.currency = 'AED' and i.status <> 'void' and date_trunc('month', p.paid_on) = m) as collected,
        (select coalesce(sum(i.total), 0) from public.billing_invoices i where i.currency = 'AED' and i.status not in ('draft', 'void') and date_trunc('month', i.issue_date) = m) as invoiced,
        (select count(*) from public.subscription_history h where h.event in ('cancel', 'grace_expired') and date_trunc('month', h.created_at) = m) as churn_events,
        (select count(*) from public.subscription_history h where h.event = 'renew' and date_trunc('month', h.created_at) = m) as renewals,
        (select count(*) from public.subscription_history h where h.event = 'period_ended' and date_trunc('month', h.created_at) = m) as periods_ended,
        (select count(*) from public.organization_memberships mm where date_trunc('month', mm.joined_at) = m) as users_joined
      from generate_series(date_trunc('month', now()) - make_interval(months => greatest(1, least(p_months, 36)) - 1), date_trunc('month', now()), interval '1 month') m) x), '[]'::jsonb),
    'module_adoption', coalesce((select jsonb_agg(x order by x.sort_order) from (
      select m.key, m.name, m.sort_order,
        (select count(*) from public.organization_module_activations a where a.module_key = m.key and a.is_active) as active_organizations
      from public.modules m where m.category <> 'system') x), '[]'::jsonb),
    'engagement', coalesce((select jsonb_agg(x order by x.records_30d desc, x.active_users desc, x.id) from (
      select o.id, o.name,
        (select count(*) from public.organization_memberships mm where mm.organization_id = o.id and mm.status = 'active') as active_users,
        (select count(*) from public.leads l where l.organization_id = o.id and l.created_at > now() - interval '30 days')
          + (select count(*) from public.deals d where d.organization_id = o.id and d.created_at > now() - interval '30 days')
          + (select count(*) from public.activities a where a.organization_id = o.id and a.created_at > now() - interval '30 days') as records_30d,
        o.storage_used_bytes
      from public.organizations o where o.status = 'active' order by records_30d desc, active_users desc, o.id limit 15) x), '[]'::jsonb),
    'churn_risk', coalesce((select jsonb_agg(x) from (
      select o.id, o.name, s.status, s.current_period_end,
        case when s.status = 'grace' then 'In grace period'
             when s.status = 'trialing' and s.trial_ends_at between now() and now() + interval '5 days' then 'Trial ending'
             when exists (select 1 from public.billing_invoices i where i.organization_id = o.id and i.status in ('issued','partially_paid','overdue') and i.balance_due > 0 and i.due_date < (now() at time zone 'Asia/Dubai')::date) then 'Overdue invoice'
             else 'Low activity' end as indicator
      from public.organizations o join public.subscriptions s on s.organization_id = o.id and s.status in ('trialing', 'active', 'grace')
      where s.status = 'grace'
         or (s.status = 'trialing' and s.trial_ends_at between now() and now() + interval '5 days')
         or exists (select 1 from public.billing_invoices i where i.organization_id = o.id and i.status in ('issued','partially_paid','overdue') and i.balance_due > 0 and i.due_date < (now() at time zone 'Asia/Dubai')::date)
         or (o.created_at <= now() - interval '14 days'
             and not exists (select 1 from public.activities a where a.organization_id = o.id and a.created_at > now() - interval '14 days'))
      order by case when s.status = 'grace' then 0 else 1 end, s.current_period_end nulls last, o.id, s.id
      limit 25) x), '[]'::jsonb)
  );
end;
$function$;

-- SA6: paying, trial and no access add up to the total.
CREATE OR REPLACE FUNCTION public.platform_dashboard(p_from timestamp with time zone, p_to timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.has_platform_permission('dashboard.read') then perform private.forbid(); end if;
  return jsonb_build_object(
    'organizations', (select jsonb_build_object(
        'total', count(*),
        'active', count(*) filter (where private.customer_state(o.id) in ('active','trialing','grace')),
        'paying', count(*) filter (where private.customer_state(o.id) in ('active','grace')),
        'on_trial', count(*) filter (where private.customer_state(o.id) = 'trialing'),
        'suspended', count(*) filter (where o.status = 'suspended'),
        'archived', count(*) filter (where o.status = 'archived'),
        'offboarding', count(*) filter (where o.status = 'offboarding'),
        'trial', (select count(*) from public.subscriptions s where s.status = 'trialing'),
        'new_in_period', count(*) filter (where o.created_at between p_from and p_to))
      from public.organizations o),
    'users', jsonb_build_object(
      'total', (select count(*) from public.organization_memberships where status <> 'invited'),
      'active', (select count(*) from public.organization_memberships where status = 'active'),
      'platform_staff', (select count(*) from public.platform_users where status = 'active')),
    'subscriptions', coalesce((select jsonb_object_agg(status, n) from (
      select status::text, count(*) n from public.subscriptions where status in ('trialing', 'active', 'grace', 'suspended') group by status) x), '{}'::jsonb),
    'packages', coalesce((select jsonb_agg(x order by x.count desc) from (
      select pk.name, count(*) as count from public.subscriptions s
      join public.package_versions pv on pv.id = s.package_version_id join public.packages pk on pk.id = pv.package_id
      where s.status in ('trialing', 'active', 'grace') group by pk.name) x), '[]'::jsonb),
    'revenue', jsonb_build_object(
      'mrr', (select coalesce(round(sum(case when s.billing_cycle = 'annual' then s.price / 12 else s.price end), 2), 0)
              from public.subscriptions s where s.currency = 'AED' and s.status in ('active', 'grace')),
      'arr', (select coalesce(round(sum(case when s.billing_cycle = 'annual' then s.price else s.price * 12 end), 2), 0)
              from public.subscriptions s where s.currency = 'AED' and s.status in ('active', 'grace')),
      'collected_in_period', (select coalesce(sum(p.amount), 0) from public.billing_payments p join public.billing_invoices i on i.id = p.invoice_id where i.currency = 'AED' and i.status <> 'void' and p.paid_on between p_from::date and p_to::date),
      'invoiced_in_period', (select coalesce(sum(i.total), 0) from public.billing_invoices i where i.currency = 'AED' and i.status not in ('draft', 'void') and i.issue_date between p_from::date and p_to::date),
      'outstanding', (select coalesce(sum(i.balance_due), 0) from public.billing_invoices i where i.currency = 'AED' and i.status in ('issued', 'partially_paid', 'overdue')),
      'overdue', (select coalesce(sum(i.balance_due), 0) from public.billing_invoices i where i.currency = 'AED' and i.status in ('issued', 'partially_paid', 'overdue') and i.due_date < (now() at time zone 'Asia/Dubai')::date)),
    'renewals', coalesce((select jsonb_agg(x order by x.current_period_end) from (
      select s.organization_id, o.name, s.status, s.current_period_end, s.price, s.billing_cycle
      from public.subscriptions s join public.organizations o on o.id = s.organization_id
      where s.status in ('active', 'trialing', 'grace') and s.current_period_end between now() and now() + interval '30 days'
      order by s.current_period_end, s.id limit 10) x), '[]'::jsonb),
    'growth', coalesce((select jsonb_agg(x order by x.month) from (
      select to_char(m, 'YYYY-MM') as month,
             (select count(*) from public.organizations o where o.created_at < m + interval '1 month') as total,
             (select count(*) from public.organizations o where date_trunc('month', o.created_at) = m) as added
      from generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') m) x), '[]'::jsonb),
    'storage', jsonb_build_object(
      'used_bytes', (select coalesce(sum(storage_used_bytes), 0) from public.organizations),
      'top', coalesce((select jsonb_agg(x) from (select id, name, storage_used_bytes from public.organizations order by storage_used_bytes desc limit 5) x), '[]'::jsonb)),
    'activity', jsonb_build_object(
      'leads_created', (select count(*) from public.leads where created_at between p_from and p_to),
      'deals_created', (select count(*) from public.deals where created_at between p_from and p_to),
      'quotations_created', (select count(*) from public.quotations where created_at between p_from and p_to)),
    'health', jsonb_build_object(
      'failed_jobs', (select count(*) from public.background_jobs where status in ('failed', 'dead')),
      'queued_jobs', (select count(*) from public.background_jobs where status = 'queued'),
      'failed_webhooks_24h', (select count(*) from public.webhook_events where status in ('failed', 'rejected') and received_at > now() - interval '24 hours'),
      'open_tickets', (select count(*) from public.support_tickets where status in ('open', 'in_progress', 'waiting_on_customer'))),
    'recent_actions', case when private.has_platform_permission('audit.read') then
      coalesce((select jsonb_agg(x order by x.created_at desc, x.id desc) from (
        select a.id, a.created_at, a.action, coalesce(nullif(btrim(p.full_name),''),p.email::text) actor, o.name organization, a.organization_id
        from public.audit_logs a left join public.profiles p on p.id=a.actor_id left join public.organizations o on o.id=a.organization_id
        where a.scope = 'platform'
        order by a.created_at desc, a.id desc limit 10) x), '[]'::jsonb)
      else '[]'::jsonb end
  );
end;
$function$;

-- SA5: a staff member's last sign-in is kept on their account.
CREATE OR REPLACE FUNCTION public.record_my_sign_in(p_device text, p_ip text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=(select auth.uid()); sid uuid; v_device text:=nullif(btrim(left(p_device,80)),''); v_ip text:=nullif(btrim(left(p_ip,64)),''); v_new boolean;
begin
 if actor is null then perform private.forbid(); end if;
 begin sid:=((select auth.jwt())->>'session_id')::uuid; exception when invalid_text_representation then sid:=null; end;
 if sid is null then return; end if;
 perform pg_advisory_xact_lock(hashtextextended(actor::text,1));
 v_new:=v_device is not null and exists(select 1 from private.account_sign_ins s where s.user_id=actor)
  and not exists(select 1 from private.account_sign_ins s where s.user_id=actor and s.device=v_device);
 insert into private.account_sign_ins(session_id,user_id,device,ip,new_device) values(sid,actor,v_device,v_ip,v_new) on conflict do nothing;
 if not found then return; end if;
 update public.platform_users p set last_seen_at=now() where p.user_id=actor and p.status='active';
 delete from private.account_sign_ins s where s.user_id=actor and s.signed_in_at<now()-interval '180 days';
 if v_new then
  insert into public.notifications(organization_id,user_id,type,title,body,link)
   select m.organization_id,actor,'security.new_device','New sign-in from '||v_device,
    'If this was not you, sign the session out and change your password.','/app/security'
   from public.organization_memberships m where m.user_id=actor and m.status='active' and m.license_key='full';
 end if;
end; $function$;

update public.platform_users u set last_seen_at=s.at
 from (select user_id,max(signed_in_at) at from private.account_sign_ins group by user_id) s
 where s.user_id=u.user_id and u.last_seen_at is null;

-- SA3: a pending staff invitation can be cancelled, or replaced with a fresh link.
create function private.require_staff_invitation(p_invite uuid) returns public.invitations
language plpgsql security definer set search_path='' as $$
declare i public.invitations%rowtype;
begin
 if not private.has_platform_permission('platform_users.manage') or coalesce((select auth.jwt())->>'aal','')<>'aal2'
  then perform private.forbid(); end if;
 select * into i from public.invitations where id=p_invite and kind='platform' and status='pending' for update;
 if found and (select r.key from public.platform_roles r where r.id=i.platform_role_id)='super_admin'
  and not private.has_platform_permission('platform.all') then perform private.forbid(); end if;
 return i;
end; $$;
create function public.platform_revoke_staff_invite(p_invite uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare i public.invitations%rowtype;
begin
 i:=private.require_staff_invitation(p_invite);
 if i.id is null then return false; end if;
 update public.invitations set status='revoked' where id=i.id;
 perform private.log_audit('platform',null,'platform_invitation.revoked','invitations',i.id,null,null);
 return true;
end; $$;
create function public.platform_reissue_staff_invite(p_invite uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare i public.invitations%rowtype; token text;
begin
 i:=private.require_staff_invitation(p_invite);
 if i.id is null then return null; end if;
 -- Creating the new row withdraws the earlier one for the same person.
 token:=private.create_invitation_row('platform',null,i.email::text,i.full_name,null,i.platform_role_id,null);
 perform private.log_audit('platform',null,'platform_invitation.reissued','invitations',i.id,null,null);
 return jsonb_build_object('token',token,'email',i.email,'full_name',i.full_name);
end; $$;

revoke all on function private.notify_invoice_issued(),private.notify_quotation_response(),private.require_staff_invitation(uuid),
 public.platform_revoke_staff_invite(uuid),public.platform_reissue_staff_invite(uuid) from public,anon,authenticated,service_role;
grant execute on function public.platform_revoke_staff_invite(uuid),public.platform_reissue_staff_invite(uuid) to authenticated;
