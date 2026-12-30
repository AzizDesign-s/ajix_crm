-- Improvements from the three-login QA round (docs/testing/QA-REPORT.md).

-- Every employee can read the whole product catalogue. Editing keeps its own scope; costs stay a separate permission.
CREATE OR REPLACE FUNCTION private.seed_default_roles(p_org uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_admin uuid;
  v_manager uuid;
  v_user uuid;
begin
  insert into public.organization_roles (organization_id, key, name, description, is_system, is_superuser, rank)
  values (p_org, 'org_admin', 'Organization Administrator', 'Full access to the workspace, settings, users and billing information.', true, true, 100)
  returning id into v_admin;

  insert into public.organization_roles (organization_id, key, name, description, is_system, rank)
  values (p_org, 'manager', 'Manager', 'Manages a team: sees and edits team records, approves quotations, views reports.', true, 50)
  returning id into v_manager;

  insert into public.organization_roles (organization_id, key, name, description, is_system, rank)
  values (p_org, 'standard_user', 'Standard User', 'Works on records they own.', true, 10)
  returning id into v_user;

  -- Manager: team scope across CRM, approvals, reports and exports.
  insert into public.role_permissions (organization_id, role_id, permission_key, scope)
  select p_org, v_manager, p.key,
         case when p.key='products.read' then 'all'::public.record_scope when p.supports_scope then 'team'::public.record_scope else 'all'::public.record_scope end
  from public.permissions p
  where p.key not in ('products.cost_read','products.cost_update','roles.manage', 'settings.manage', 'integrations.manage', 'customization.manage', 'audit.read', 'team.manage');

  -- Standard user: own records; no delete, export, approval or admin actions.
  insert into public.role_permissions (organization_id, role_id, permission_key, scope)
  select p_org, v_user, p.key,
         case when p.key='products.read' then 'all'::public.record_scope when p.supports_scope then 'own'::public.record_scope else 'all'::public.record_scope end
  from public.permissions p
  where p.key not in ('products.cost_read','products.cost_update') and p.action in ('read', 'create', 'update', 'convert', 'send', 'log')
    and p.module_key not in ('team', 'roles', 'settings', 'automation', 'customization', 'marketing');

  return v_admin;
end;
$function$;
update public.role_permissions rp set scope='all' from public.organization_roles r
 where r.id=rp.role_id and r.organization_id=rp.organization_id and r.is_system and r.key in ('standard_user','manager')
  and rp.permission_key='products.read' and rp.scope<>'all';

-- One customer state: what the organization can really do, combining its own status and its latest subscription.
create function private.customer_state(p_org uuid) returns text
language sql stable security definer set search_path='' as $$
 select case when o.status::text<>'active' then o.status::text when s.id is null then 'none'
  when s.status::text='trialing' and s.trial_ends_at<=now() then 'expired'
  when s.status::text='grace' and s.grace_ends_at<=now() then 'expired' else s.status::text end
 from public.organizations o left join lateral (select x.* from public.subscriptions x where x.organization_id=o.id
  order by (x.status in ('trialing','active','grace','suspended')) desc,x.created_at desc limit 1) s on true where o.id=p_org;
$$;
create function public.customer_state(o public.organizations) returns text
language sql stable security definer set search_path='' as $$
 select case when private.has_platform_permission('organizations.read') then private.customer_state(o.id) end;
$$;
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

-- Support staff are told about new customer tickets and replies. The assigned person is told first; without one, everyone who handles support.
create function private.notify_support_staff(p_ticket uuid,p_actor uuid,p_reply boolean) returns void
language plpgsql security definer set search_path='' as $$
declare t public.support_tickets%rowtype; org text; assignee uuid;
begin
 select * into t from public.support_tickets where id=p_ticket;
 if t.id is null or p_actor is null or exists(select 1 from public.platform_users u where u.user_id=p_actor and u.status='active') then return; end if;
 select o.name into org from public.organizations o where o.id=t.organization_id;
 select u.user_id into assignee from public.platform_users u where u.user_id=t.assigned_to and u.status='active';
 insert into public.notifications(user_id,organization_id,type,title,body,link)
 select u.user_id,null,case when p_reply then 'support.customer_reply' else 'support.ticket_new' end,
  case when p_reply then case when p.locale='ar' then 'رد من العميل على التذكرة ' else 'Customer replied on ticket ' end
   else case when p.locale='ar' then 'تذكرة دعم جديدة ' else 'New support ticket ' end end||t.ticket_number,
  concat_ws(' · ',org,left(t.subject,160)),'/admin/support?ticket='||t.id
 from public.platform_users u left join public.profiles p on p.id=u.user_id
 where u.status='active' and (assignee is null or u.user_id=assignee)
  and exists(select 1 from public.platform_role_permissions r where r.role_id=u.role_id and r.permission_key in ('support.manage','platform.all'));
end; $$;
-- The first message of a ticket is the ticket itself, so only later messages count as replies.
create or replace function private.notify_support_reply() returns trigger
language plpgsql security definer set search_path='' as $$
declare t public.support_tickets%rowtype; first_message boolean;
begin
 if new.is_internal or new.author_id is null then return null; end if;
 select * into t from public.support_tickets where id=new.ticket_id;
 first_message:=not exists(select 1 from public.support_messages m where m.ticket_id=new.ticket_id and m.id<>new.id);
 perform private.notify_support_staff(t.id,new.author_id,not first_message);
 if t.organization_id is null or t.created_by is null or t.created_by=new.author_id then return null; end if;
 perform private.workspace_notice(t.organization_id,t.created_by,'support.reply',
  'New reply on support ticket '||t.ticket_number,'رد جديد على تذكرة الدعم '||t.ticket_number,'/app/support?ticket='||t.id);
 return null;
end; $$;

-- A customer whose workspace is read-only can still write to support.
CREATE OR REPLACE FUNCTION private.require_customer_ticket_write(p_org uuid, p_creator uuid)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if (select auth.uid()) is null or p_org is null or coalesce(private.org_access_level(p_org),'none') not in ('read','write')
    or not (p_creator is not distinct from (select auth.uid()) or private.has_permission(p_org,'settings.manage'))
    then perform private.forbid(); end if;
end;
$function$;

-- What a customer sees and can do when the workspace itself is closed to them.
create function private.closed_workspace_member(p_org uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=(select auth.uid())
   and m.status='active' and m.license_key='full')
  and private.customer_state(p_org) in ('suspended','archived','cancelled','none');
$$;
create function public.my_closed_workspaces() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=(select auth.uid());
begin
 if actor is null then perform private.forbid(); end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,
   'support_email',(select nullif(btrim(v.value->>'support_email'),'') from public.platform_settings v where v.key='identity'),'state',private.customer_state(o.id),
   'ended_at',(select coalesce(s.suspended_at,s.cancelled_at,s.current_period_end) from public.subscriptions s where s.organization_id=o.id order by s.created_at desc limit 1),
   'invoices',case when r.is_superuser or exists(select 1 from public.role_permissions x where x.organization_id=o.id and x.role_id=r.id and x.permission_key='settings.manage')
    then coalesce((select jsonb_agg(jsonb_build_object('number',i.invoice_number,'balance',i.balance_due,'currency',i.currency,'due_date',i.due_date) order by i.due_date)
     from (select * from public.billing_invoices b where b.organization_id=o.id and b.status in ('issued','partially_paid','overdue') and b.balance_due>0 order by b.due_date limit 5) i),'[]'::jsonb) end,
   'ticket',(select jsonb_build_object('number',t.ticket_number,'status',t.status,'messages',
     (select jsonb_agg(jsonb_build_object('body',left(q.body,2000),'at',q.created_at,'mine',q.author_id=actor) order by q.created_at)
      from (select * from public.support_messages z where z.ticket_id=t.id and not z.is_internal order by z.created_at desc limit 6) q))
    from public.support_tickets t where t.organization_id=o.id and t.created_by=actor and t.category='account' order by t.created_at desc limit 1)
  ) order by o.name) from public.organization_memberships m join public.organizations o on o.id=m.organization_id
   join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
  where m.user_id=actor and private.closed_workspace_member(o.id)),'[]'::jsonb);
end; $$;
create function public.contact_ajix_from_closed_workspace(p_org uuid,p_message text) returns text
language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); t public.support_tickets%rowtype; body text:=btrim(coalesce(p_message,''));
begin
 if actor is null or p_org is null or private.closed_workspace_member(p_org) is not true then perform private.forbid(); end if;
 if char_length(body) not between 5 and 4000 then perform private.fail('Write a message between 5 and 4000 characters.'); end if;
 perform pg_advisory_xact_lock(hashtextextended('closed-workspace:'||actor::text,0));
 if (select count(*) from public.support_messages m where m.author_id=actor and m.created_at>now()-interval '1 day')>=10 then
  perform private.fail('You have sent many messages today. Please wait for a reply.'); end if;
 select * into t from public.support_tickets x where x.organization_id=p_org and x.created_by=actor and x.category='account'
  and x.status in ('open','in_progress','waiting_on_customer') order by x.created_at desc limit 1 for update;
 if t.id is null then
  insert into public.support_tickets(ticket_number,organization_id,subject,category,priority,created_by)
   values(private.next_document_number('platform','ticket','SUP'),p_org,'Workspace access: '||private.customer_state(p_org),'account','high',actor) returning * into t;
 elsif t.status='waiting_on_customer' then update public.support_tickets set status='open' where id=t.id;
 end if;
 insert into public.support_messages(ticket_id,author_id,body) values(t.id,actor,body);
 return t.ticket_number;
end; $$;

-- A decided approval no longer sits in the approvers' inbox as something to do.
create function private.clear_approval_notices() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.decision='pending' and new.decision<>'pending' then
  update public.notifications set read_at=now() where organization_id=new.organization_id and type like 'quotation.approval_%'
   and link='/app/quotations/'||new.quotation_id and read_at is null; end if;
 return null;
end; $$;
create trigger clear_approval_notices after update of decision on public.quotation_approvals
 for each row execute function private.clear_approval_notices();
update public.notifications n set read_at=now() where n.read_at is null and n.type like 'quotation.approval_%' and n.link like '/app/quotations/%'
 and not exists(select 1 from public.quotation_approvals a where a.organization_id=n.organization_id and a.decision='pending' and n.link='/app/quotations/'||a.quotation_id);

-- Workload counts every kind of activity, not only tasks.
CREATE OR REPLACE FUNCTION public.workspace_employee_workload(p_org uuid, p_membership uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare card jsonb; target uuid; tz text; as_of timestamptz:=statement_timestamp();
  period_start timestamptz; pending_count bigint; overdue_count bigint; completed_count bigint;
begin
  card:=public.workspace_employee_card(p_org,p_membership);
  if card->>'status' is distinct from 'active' or card->>'license' is distinct from 'full' then return null; end if;
  select m.user_id,o.timezone into target,tz from public.organization_memberships m join public.organizations o on o.id=m.organization_id
    where m.organization_id=p_org and m.id=p_membership and m.status='active' and m.license_key='full';
  if not found then return null; end if;
  if private.crm_can(p_org,'activities','activities.read',target,false) is not true
    or exists(select 1 from unnest(array['owner_id','type','status']) f(field)
       where private.workspace_field_visible(p_org,'activity',f.field) is not true) then return null; end if;
  period_start:=(((as_of at time zone tz)::date-29)::timestamp at time zone tz);
  select count(*) into pending_count from public.activities a where a.organization_id=p_org and a.owner_id=target
    and a.deleted_at is null and a.status in ('open','in_progress');
  if private.workspace_field_visible(p_org,'activity','due_at') is true then
    select count(*) into overdue_count from public.activities a where a.organization_id=p_org and a.owner_id=target
      and a.deleted_at is null and a.status in ('open','in_progress') and a.due_at<as_of;
  end if;
  if private.workspace_field_visible(p_org,'activity','completed_at') is true then
    select count(*) into completed_count from public.activities a where a.organization_id=p_org and a.owner_id=target
      and a.deleted_at is null and a.status='completed' and a.completed_at>=period_start and a.completed_at<=as_of;
  end if;
  return jsonb_build_object('scope',card->>'scope','pending',pending_count,'overdue',overdue_count,'completed',completed_count);
end; $function$;
CREATE OR REPLACE FUNCTION public.workspace_unit_workload(p_org uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare team_scope public.record_scope; activity_scope public.record_scope; actor_team uuid; current_scope text; tz text; since timestamptz; as_of timestamptz:=statement_timestamp();
 can_team boolean; can_department boolean; show_due boolean; show_completed boolean; result jsonb;
begin
 if private.crm_allowed(p_org,'team','team.read',false) is not true
   or private.crm_allowed(p_org,'activities','activities.read',false) is not true then perform private.forbid(); end if;
 team_scope:=private.permission_scope(p_org,'team.read');
 activity_scope:=private.permission_scope(p_org,'activities.read');
 if team_scope not in ('team','all') or activity_scope not in ('team','all') or team_scope is null or activity_scope is null then perform private.forbid(); end if;
 select m.team_id,o.timezone into actor_team,tz from public.organization_memberships m join public.organizations o on o.id=m.organization_id
 where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
 if not found then perform private.forbid(); end if;
 current_scope:=case when team_scope='all' and activity_scope='all' then 'all' else 'team' end;
 if current_scope='team' and actor_team is null then perform private.forbid(); end if;
 if exists(select 1 from unnest(array['owner_id','type','status']) f(field) where private.workspace_field_visible(p_org,'activity',f.field) is not true) then return null; end if;
 can_team:=private.workspace_field_visible(p_org,'employee','team_id');
 can_department:=current_scope='all' and private.workspace_field_visible(p_org,'employee','department_id');
 if not can_team and not can_department then return null; end if;
 show_due:=private.workspace_field_visible(p_org,'activity','due_at');
 show_completed:=private.workspace_field_visible(p_org,'activity','completed_at');
 since:=(((as_of at time zone tz)::date-29)::timestamp at time zone tz);
 with groups as (
   select 'team'::text kind,t.id,t.name from public.teams t where can_team and t.organization_id=p_org and t.archived_at is null and (current_scope='all' or t.id=actor_team)
   union all
   select 'department'::text,d.id,d.name from public.departments d where can_department and d.organization_id=p_org and d.archived_at is null
 ), eligible as (
   select g.* from groups g where not exists(
    select 1 from public.organization_memberships m where m.organization_id=p_org and m.status='active' and m.license_key='full'
      and (case when g.kind='team' then m.team_id else m.department_id end)=g.id
      and private.crm_can(p_org,'activities','activities.read',m.user_id,false) is not true)
 ), bounded as (
   select * from eligible order by kind,name,id limit 101
 ), totals as (
   select g.kind,g.id,g.name,
     count(a.id) filter(where a.status in ('open','in_progress')) pending,
     case when show_due then count(a.id) filter(where a.status in ('open','in_progress') and a.due_at<as_of) end overdue,
     case when show_completed then count(a.id) filter(where a.status='completed' and a.completed_at>=since and a.completed_at<=as_of) end completed
   from (select * from bounded order by kind,name,id limit 100) g
   left join public.organization_memberships m on m.organization_id=p_org and m.status='active' and m.license_key='full' and (case when g.kind='team' then m.team_id else m.department_id end)=g.id
   left join public.activities a on a.organization_id=p_org and a.owner_id=m.user_id and a.deleted_at is null and private.crm_can(p_org,'activities','activities.read',m.user_id,false)
   group by g.kind,g.id,g.name
 )
 select jsonb_build_object('scope',current_scope,'rows',coalesce((select jsonb_agg(jsonb_build_object('kind',kind,'id',id,'name',name,'pending',pending,'overdue',overdue,'completed',completed) order by kind,name,id) from totals),'[]'::jsonb),'more',(select count(*)>100 from bounded)) into result;
 return result;
end; $function$;

-- Leads without their own branch are also counted under the branch of the person who owns them.
CREATE OR REPLACE FUNCTION public.workspace_branch_lead_counts(p_org uuid, p_branch uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_scope public.record_scope;
  v_role uuid; v_super boolean;
  v_rows jsonb; v_more boolean; v_unassigned bigint; v_loose bigint;
begin
  if (select auth.uid()) is null or not private.crm_allowed(p_org,'team','team.read',false)
    or not private.crm_allowed(p_org,'leads','leads.read',false)
    or not private.workspace_lead_branch_field_allowed(p_org,false) then return null; end if;
  select r.id,r.is_superuser into v_role,v_super
    from public.organization_memberships m join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
  if not found then return null; end if;
  if not v_super and exists(select 1 from public.field_permissions f where f.organization_id=p_org and f.role_id=v_role
      and f.entity='lead' and f.access='hidden' and f.field in ('deleted_at','archived_at','converted_at')) then return null; end if;
  v_scope:=private.permission_scope(p_org,'leads.read');
  if v_scope is null or (p_branch is not null and not exists(select 1 from public.workspace_branches b
    where b.organization_id=p_org and b.id=p_branch)) then return null; end if;
  with candidates as materialized (
    select b.id,b.name from public.workspace_branches b where b.organization_id=p_org and (p_branch is null or b.id=p_branch)
    order by b.name,b.id limit 101
  ), branches as materialized (
    select c.id,c.name from candidates c order by c.name,c.id limit 100
  ), scoped as (
    select a.branch_id,case when a.branch_id is null then m.branch_id end owner_branch,count(*) n from public.leads l
    left join public.organization_memberships m on m.organization_id=l.organization_id and m.user_id=l.owner_id
    left join private.workspace_lead_branches a on a.organization_id=l.organization_id and a.lead_id=l.id
    where l.organization_id=p_org and l.deleted_at is null and l.archived_at is null and l.converted_at is null
       and private.can_scope(p_org,'leads.read',l.owner_id)
       and (a.branch_id in (select id from branches) or (a.branch_id is null and (p_branch is null or m.branch_id=p_branch)))
    group by 1,2
  )
  select coalesce((select jsonb_agg(jsonb_build_object('branchId',b.id,'activeLeads',coalesce((select sum(s.n) from scoped s where s.branch_id=b.id),0),
      'ownerLeads',coalesce((select sum(s.n) from scoped s where s.owner_branch=b.id),0)) order by b.name,b.id)
    from branches b),'[]'::jsonb),
    (select count(*)>100 from candidates),
    case when p_branch is null then coalesce((select sum(n) from scoped where branch_id is null),0) end,
    case when p_branch is null then coalesce((select sum(n) from scoped where branch_id is null and owner_branch is null),0) end
  into v_rows,v_more,v_unassigned,v_loose;
  return jsonb_build_object('scope',v_scope,'branches',v_rows,'unassigned',v_unassigned,'withoutAny',v_loose,'hasMore',v_more);
end; $function$;

-- Announcements in Arabic. Empty Arabic text means the English text is shown.
alter table public.platform_announcements add column title_ar text check(char_length(title_ar)<=200), add column body_ar text check(char_length(body_ar)<=10000);
grant update(title_ar,body_ar) on public.platform_announcements to authenticated;
CREATE OR REPLACE FUNCTION public.workspace_product_updates(p_org uuid, p_page integer DEFAULT 1, p_limit integer DEFAULT 10, p_kind text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare v_now timestamptz:=statement_timestamp();
begin
  if (select auth.uid()) is null or coalesce(private.org_access_level(p_org),'none') not in ('read','write') then
    perform private.forbid(); end if;
  if p_page is null or p_page not between 1 and 10000 or p_limit is null or p_limit not between 1 and 20
    or (p_kind is not null and p_kind not in ('general','maintenance','subscription','feature')) then
    raise exception 'Invalid announcement page' using errcode='22023'; end if;
  return coalesce((select jsonb_agg(to_jsonb(q) order by q.starts_at desc,q.id desc)
    from (select a.id,left(a.title,160) title,left(a.body,5000) body,left(a.title_ar,160) title_ar,left(a.body_ar,5000) body_ar,a.kind,a.audience,a.starts_at,a.ends_at,
      (char_length(a.title)>160 or char_length(a.body)>5000) truncated
      from public.platform_announcements a where a.is_published and a.starts_at<=v_now
        and (a.ends_at is null or a.ends_at>v_now)
        and (a.audience='global' or (a.audience='organization' and a.organization_id=p_org))
        and (p_kind is null or a.kind=p_kind)
      order by a.starts_at desc,a.id desc limit p_limit+1 offset (p_page-1)*p_limit) q),'[]'::jsonb);
end;
$function$;

-- Real use of each module: customers that added at least one record in the last 30 days.
create function public.platform_module_usage() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare since timestamptz:=now()-interval '30 days';
begin
 if private.has_platform_permission('analytics.read') is not true then perform private.forbid(); end if;
 return (select jsonb_object_agg(k,jsonb_build_object('customers',c,'records',n)) from (
  select 'leads' k,count(distinct organization_id) c,count(*) n from public.leads where created_at>=since
  union all select 'contacts',count(distinct organization_id),count(*) from public.contacts where created_at>=since
  union all select 'companies',count(distinct organization_id),count(*) from public.companies where created_at>=since
  union all select 'deals',count(distinct organization_id),count(*) from public.deals where created_at>=since
  union all select 'products',count(distinct organization_id),count(*) from public.products where created_at>=since
  union all select 'quotations',count(distinct organization_id),count(*) from public.quotations where created_at>=since
  union all select 'activities',count(distinct organization_id),count(*) from public.activities where created_at>=since
  union all select 'marketing',count(distinct organization_id),count(*) from public.campaigns where created_at>=since
  union all select 'automation',count(distinct organization_id),count(*) from public.automation_executions where created_at>=since) x);
end; $$;

-- Possible duplicates while a lead is being typed. Only records this person may already read are named.
create function public.workspace_lead_matches(p_org uuid,p_email text,p_phone text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_email text; v_tail text;
begin
 if private.crm_allowed(p_org,'leads','leads.create',true) is not true then perform private.forbid(); end if;
 if private.workspace_field_visible(p_org,'lead','email') then v_email:=private.normalize_email(left(p_email,254)); end if;
 if private.workspace_field_visible(p_org,'lead','phone') then v_tail:=right(private.normalize_phone(left(p_phone,40)),9); end if;
 if char_length(v_tail)<7 then v_tail:=null; end if;
 if v_email is null and v_tail is null then return '[]'::jsonb; end if;
 return coalesce((select jsonb_agg(to_jsonb(q)) from (
  select 'lead' kind,l.id,l.full_name name,l.created_at,l.email_normalized=v_email is true by_email from public.leads l
   where l.organization_id=p_org and l.deleted_at is null and (l.email_normalized=v_email or (v_tail is not null and right(l.phone_normalized,9)=v_tail))
    and private.crm_can(p_org,'leads','leads.read',l.owner_id,false)
  union all
  select 'contact',c.id,c.full_name,c.created_at,c.email_normalized=v_email is true from public.contacts c
   where c.organization_id=p_org and c.deleted_at is null and (c.email_normalized=v_email or (v_tail is not null and right(c.phone_normalized,9)=v_tail))
    and private.crm_can(p_org,'contacts','contacts.read',c.owner_id,false)
  order by created_at desc limit 5) q),'[]'::jsonb);
end; $$;

-- Assignment notices name the one record they are about, unless the receiver's role hides that field.
create function private.notice_may_name(p_org uuid,p_user uuid,p_entity text) returns boolean
language sql stable security definer set search_path='' as $$
 select not exists(select 1 from public.organization_memberships m join public.field_permissions f on f.organization_id=m.organization_id and f.role_id=m.role_id
  where m.organization_id=p_org and m.user_id=p_user and f.access='hidden' and f.entity=p_entity
   and f.field in (case p_entity when 'activity' then 'subject' when 'deal' then 'name' else 'first_name' end,case p_entity when 'lead' then 'last_name' else '' end));
$$;
CREATE OR REPLACE FUNCTION private.notify_assigned()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=(select auth.uid()); r record; one_en text; one_ar text; many_en text; many_ar text;
begin
 if actor is null then return null; end if;
 case tg_table_name
  when 'leads' then one_en:='A lead was assigned to you'; one_ar:='تم إسناد عميل محتمل إليك'; many_en:='Leads assigned to you: '; many_ar:='عملاء محتملون أُسندوا إليك: ';
  when 'deals' then one_en:='A deal was assigned to you'; one_ar:='تم إسناد صفقة إليك'; many_en:='Deals assigned to you: '; many_ar:='صفقات أُسندت إليك: ';
  else one_en:='An activity was assigned to you'; one_ar:='تم إسناد نشاط إليك'; many_en:='Activities assigned to you: '; many_ar:='أنشطة أُسندت إليك: ';
 end case;
 for r in execute replace(
  case when tg_op='INSERT' then 'select n.organization_id org,n.owner_id who,count(*) n,min(n.id::text) id,min(@name@) label from new_rows n where n.owner_id is not null'
   else 'select n.organization_id org,n.owner_id who,count(*) n,min(n.id::text) id,min(@name@) label from new_rows n join old_rows o on o.id=n.id where n.owner_id is not null and n.owner_id is distinct from o.owner_id' end
  ||' and n.owner_id<>$1 and n.deleted_at is null'
  ||case when tg_table_name='activities' then ' and n.status in (''open'',''in_progress'') and n.recurrence_parent_id is null' else '' end
  ||' group by 1,2','@name@',case tg_table_name when 'leads' then 'n.full_name' when 'deals' then 'n.name' else 'n.subject' end) using actor
 loop
  -- People who asked for the lead rule notice already get one for the same change.
  continue when tg_table_name='leads' and exists(select 1 from private.workspace_lead_notice_plans p
   where p.organization_id=r.org and p.actor_id=r.who and p.expires_at>statement_timestamp());
  if r.n=1 and private.notice_may_name(r.org,r.who,case tg_table_name when 'leads' then 'lead' when 'deals' then 'deal' else 'activity' end) then
   r.label:=': '||left(btrim(r.label),120); else r.label:=null; end if;
  perform private.workspace_notice(r.org,r.who,'assignment.'||tg_table_name,
   case when r.n=1 then one_en||coalesce(r.label,'') else many_en||r.n end,case when r.n=1 then one_ar||coalesce(r.label,'') else many_ar||r.n end,
   '/app/'||tg_table_name||case when r.n=1 then '/'||r.id else '' end);
 end loop;
 return null;
end; $function$;

-- Support queue order: waiting for AJIX first, then the most urgent.
alter table public.support_tickets add column queue_rank smallint generated always as (
 (case when status in ('open','in_progress') then 0 when status='waiting_on_customer' then 10 else 20 end)
 +(case priority when 'urgent' then 0 when 'high' then 1 when 'normal' then 2 else 3 end)) stored;
create index support_tickets_queue on public.support_tickets(queue_rank,updated_at,id);

CREATE OR REPLACE FUNCTION public.platform_audit_read(p jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_scope text;
  v_organization_id uuid;
  v_actor text;
  v_query text;
  v_from date;
  v_to date;
  v_limit int;
  v_offset int;
  v_read_org boolean;
  v_result jsonb;
begin
  if not private.has_platform_permission('audit.read') then
    raise exception 'You do not have permission to read the platform audit.' using errcode = '42501';
  end if;
  v_scope := nullif(p ->> 'scope', '');
  v_actor := nullif(p ->> 'actor_type', '');
  v_query := lower(left(btrim(coalesce(p ->> 'q','')), 100));
  v_from := nullif(p ->> 'from', '')::date;
  v_to := nullif(p ->> 'to', '')::date;
  v_limit := least(100, greatest(1, coalesce((p ->> 'limit')::int, 25)));
  v_offset := least(100000, greatest(0, coalesce((p ->> 'offset')::int, 0)));
  if (v_scope is not null and v_scope not in ('platform','organization'))
     or (v_actor is not null and v_actor not in ('system','platform','user','support','integration'))
     or (v_from is not null and (v_from not between date '0001-01-01' and date '9999-12-31'))
     or (v_to is not null and (v_to not between date '0001-01-01' and date '9999-12-31'))
     or (v_from is not null and v_to is not null and v_from > v_to) then
    raise exception 'Invalid audit filters.';
  end if;
  v_read_org := private.has_platform_permission('organizations.read');
  if p ->> 'organization_id' is not null then
    if not v_read_org then
      raise exception 'You do not have permission to filter by organization.' using errcode = '42501';
    end if;
    if (p ->> 'organization_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Invalid organization filter.' using errcode = '22023';
    end if;
    v_organization_id := (p ->> 'organization_id')::uuid;
  end if;

  with matches as (
    select l.id, l.created_at
    from public.audit_logs l
    where (v_scope is null or l.scope = v_scope)
      and (v_organization_id is null or l.organization_id = v_organization_id)
      and (v_actor is null or l.actor_type = v_actor)
      and (v_from is null or l.created_at >= (v_from::timestamp at time zone 'UTC'))
      and (v_to is null or l.created_at < ((v_to + 1)::timestamp at time zone 'UTC'))
      -- Row-by-row lines written by the system itself (creating a workspace writes dozens) are left out when asked.
      and (coalesce(p ->> 'automatic','') <> 'hide' or l.actor_type in ('user','support') or l.action !~ '[.](insert|update|delete)$')
      and (v_query = '' or strpos(lower(l.action), v_query) > 0 or strpos(lower(coalesce(l.entity_type,'')), v_query) > 0)
  ),
  result_page as (
    select id from matches order by created_at desc, id desc limit v_limit offset v_offset
  ),
  visible as (
    select l.id, l.created_at, l.scope, left(l.action, 160) as action,
      left(l.entity_type, 80) as entity_type, l.entity_id, l.actor_id, l.actor_type,
      case when v_read_org then left(o.name, 160) end as organization_name,
      l.organization_id is not null as has_organization,
      case when l.request_id ~ '^[a-zA-Z0-9_.:-]{1,100}$' then l.request_id end as request_id,
      (select count(*) from jsonb_object_keys(case when jsonb_typeof(l.changes) = 'object' then l.changes else '{}'::jsonb end)) as field_count
    from result_page p
    join public.audit_logs l on l.id = p.id
    left join public.organizations o on v_read_org and o.id = l.organization_id
  )
  select jsonb_build_object(
    'total', (select count(*) from matches),
    'rows', coalesce((select jsonb_agg(to_jsonb(v) order by v.created_at desc, v.id desc) from visible v), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$function$;

-- The agreed amount and the win are saved together or not at all. Runs as the caller, so every deal rule still applies.
create function public.win_deal(p_deal_id uuid,p_stage_id uuid,p_value numeric) returns jsonb
language plpgsql security invoker set search_path='' as $$
begin
 if p_value is null or p_value<0 or p_value>999999999999 then perform private.fail('Enter the final value.'); end if;
 if not exists(select 1 from public.pipeline_stages s where s.id=p_stage_id and s.kind='won') then perform private.fail('Choose a won stage.'); end if;
 update public.deals set value=round(p_value,2) where id=p_deal_id and deleted_at is null and status='open';
 if not found then perform private.forbid(); end if;
 return public.move_deal_stage(p_deal_id,p_stage_id,null,null);
end; $$;

revoke all on function private.customer_state(uuid),public.win_deal(uuid,uuid,numeric),private.notify_support_staff(uuid,uuid,boolean),private.closed_workspace_member(uuid),
 private.clear_approval_notices(),private.notice_may_name(uuid,uuid,text),public.customer_state(public.organizations),public.my_closed_workspaces(),
 public.contact_ajix_from_closed_workspace(uuid,text),public.platform_module_usage(),public.workspace_lead_matches(uuid,text,text)
 from public,anon,authenticated,service_role;
grant execute on function public.win_deal(uuid,uuid,numeric),public.customer_state(public.organizations),public.my_closed_workspaces(),
 public.contact_ajix_from_closed_workspace(uuid,text),public.platform_module_usage(),public.workspace_lead_matches(uuid,text,text) to authenticated;
