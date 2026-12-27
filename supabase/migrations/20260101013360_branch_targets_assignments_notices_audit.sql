-- Monthly targets by branch, with the same rules and calculation as department targets.
create table private.workspace_branch_sales_targets(
 organization_id uuid not null, branch_id uuid not null,
 month_start date not null check(extract(day from month_start)=1),
 currency text not null check(currency ~ '^[A-Z]{3}$'),
 target numeric(14,2) not null check(target>0),
 configured_by uuid references auth.users(id) on delete set null,
 primary key(organization_id,branch_id,month_start,currency),
 foreign key(organization_id,branch_id) references public.workspace_branches(organization_id,id) on delete cascade
);
alter table private.workspace_branch_sales_targets enable row level security;
revoke all on private.workspace_branch_sales_targets from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.workspace_sales_target_branches(p_org uuid)
 RETURNS TABLE(id uuid, name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select t.id,t.name
 from public.organization_memberships m
 join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
 join public.workspace_branches t on t.organization_id=m.organization_id
 where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full'
  and private.crm_allowed(p_org,'reports','reports.read',false)
  and private.crm_allowed(p_org,'deals','deals.read',false)
  and private.permission_scope(p_org,'reports.read') = 'all'
  and private.permission_scope(p_org,'deals.read') = 'all'
  and (r.is_superuser or not exists(
   select 1 from public.field_permissions f where f.organization_id=p_org and f.role_id=r.id and f.entity='deal'
    and f.field in ('value','currency','owner_id','status','won_at') and f.access='hidden'))
  and private.crm_allowed(p_org,'team','team.manage',false) and t.archived_at is null;
$function$
;
CREATE OR REPLACE FUNCTION public.workspace_branch_sales_targets(p_org uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  base record; data jsonb; can_set boolean; forecast_allowed boolean;
  v_now timestamptz:=statement_timestamp(); v_today date; next_month date;
begin
  if not exists(select 1 from private.workspace_sales_target_branches(p_org)) then perform private.forbid(); end if;
  select * into base from private.workspace_sales_target_period(p_org);
  if not found then perform private.forbid(); end if;
  v_today:=(v_now at time zone base.timezone)::date;
  next_month:=(base.month_start+interval '1 month')::date;
  can_set:=coalesce((select auth.jwt())->>'aal','')='aal2'
    and private.crm_allowed(p_org,'settings','settings.manage',true)
    and private.crm_allowed(p_org,'team','team.manage',true);
  select coalesce(r.is_superuser or not exists(
      select 1 from public.field_permissions f where f.organization_id=p_org and f.role_id=r.id and f.entity='deal'
        and f.field in ('probability','stage_id','pipeline_id','expected_close_date') and f.access='hidden'),false)
    into forecast_allowed
    from public.organization_memberships m join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
  if not found then perform private.forbid(); end if;

  with units as (
    select candidate.id,candidate.name,not exists(
      select 1 from public.organization_memberships member
      where member.organization_id=p_org and member.branch_id=candidate.id and member.status='active'
        and (not coalesce(private.crm_can(p_org,'deals','deals.read',member.user_id,false),false)
          or not coalesce(private.crm_can(p_org,'reports','reports.read',member.user_id,false),false))
    ) as complete
    from (select * from private.workspace_sales_target_branches(p_org) order by name,id limit 50) candidate
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',t.id,'name',t.name,'target',s.target::text,
    'won',case when t.complete then a.won::text end,
    'percentage',case when t.complete and s.target>0 then round(a.won*100/s.target,1)::text end,
    'forecast',case when t.complete and forecast_allowed then jsonb_build_object(
      'month',base.month_start,'today',v_today,'timezone',base.timezone,'currency',base.currency,
      'target',s.target::text,'booked',a.won::text,'weighted',f.weighted::text,'open_count',f.open_count,
      'projected',(a.won+f.weighted)::text,
      'variance',case when s.target is not null then (a.won+f.weighted-s.target)::text end) end
  ) order by t.name,t.id),'[]') into data
  from units t
  left join private.workspace_branch_sales_targets s on s.organization_id=p_org and s.branch_id=t.id
    and s.month_start=base.month_start and s.currency=base.currency
  cross join lateral (
    select coalesce(sum(d.value),0) won
      from public.deals d join public.organization_memberships m
        on m.organization_id=d.organization_id and m.user_id=d.owner_id and m.status='active' and m.branch_id=t.id
      where t.complete and d.organization_id=p_org and d.status='won' and d.deleted_at is null and d.currency=base.currency
        and d.won_at>=base.month_start::timestamp at time zone base.timezone and d.won_at<=v_now
        and private.crm_can(p_org,'deals','deals.read',d.owner_id,false)
        and private.crm_can(p_org,'reports','reports.read',d.owner_id,false)
  ) a
  cross join lateral (
    select coalesce(round(sum(d.value*coalesce(d.probability,stage.probability)/100.0),
      case when base.currency in ('BHD','KWD','OMR') then 3 else 2 end),0) weighted,count(*) open_count
      from public.deals d join public.organization_memberships m
        on m.organization_id=d.organization_id and m.user_id=d.owner_id and m.status='active' and m.branch_id=t.id
      join public.pipeline_stages stage
        on stage.organization_id=d.organization_id and stage.pipeline_id=d.pipeline_id and stage.id=d.stage_id
      where t.complete and forecast_allowed and d.organization_id=p_org and d.status='open'
        and d.deleted_at is null and d.currency=base.currency
        and d.expected_close_date>=v_today and d.expected_close_date<next_month
        and private.crm_can(p_org,'deals','deals.read',d.owner_id,false)
        and private.crm_can(p_org,'reports','reports.read',d.owner_id,false)
  ) f;
  return jsonb_build_object('month',base.month_start,'currency',base.currency,'timezone',base.timezone,
    'can_set',can_set,'rows',data,'more',(select count(*)>50 from private.workspace_sales_target_branches(p_org)));
end; $function$
;
CREATE OR REPLACE FUNCTION public.set_workspace_branch_sales_target(p_org uuid, p_branch uuid, p_month date, p_currency text, p_target numeric)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare period record;
begin
 if coalesce((select auth.jwt())->>'aal','')<>'aal2'
   or not coalesce(private.crm_allowed(p_org,'settings','settings.manage',true),false)
   or not coalesce(private.crm_allowed(p_org,'team','team.manage',true),false)
   or not exists(select 1 from private.workspace_sales_target_branches(p_org) where id=p_branch)
  then perform private.forbid(); end if;
 if p_target is null or p_target<=0 or p_target>=1000000000000 or p_target<>trunc(p_target,2)
   then perform private.fail('Invalid branch sales target.'); end if;
 select * into period from private.workspace_sales_target_period(p_org);
 if p_month is distinct from period.month_start or p_currency is distinct from period.currency then return 'stale'; end if;
 insert into private.workspace_branch_sales_targets as prev(organization_id,branch_id,month_start,currency,target,configured_by)
 values(p_org,p_branch,p_month,p_currency,p_target,(select auth.uid()))
 on conflict(organization_id,branch_id,month_start,currency)
 do update set target=excluded.target,configured_by=excluded.configured_by where prev.target is distinct from excluded.target;
 if not found then return 'unchanged'; end if;
 perform private.log_audit('organization',p_org,'branch_sales_target.configured','workspace_branches',p_branch,null,
   jsonb_build_object('month',p_month,'currency',p_currency,'target',p_target));
 return 'saved';
end;
$function$
;
revoke all on function private.workspace_sales_target_branches(uuid),public.workspace_branch_sales_targets(uuid),
 public.set_workspace_branch_sales_target(uuid,uuid,date,text,numeric) from public,anon,authenticated,service_role;
grant execute on function public.workspace_branch_sales_targets(uuid),
 public.set_workspace_branch_sales_target(uuid,uuid,date,text,numeric) to authenticated;

-- When each activity was given to its current owner, and by whom. Earlier assignments are unknown and stay absent.
create table private.workspace_activity_assignments(
 organization_id uuid not null, activity_id uuid not null,
 assigned_by uuid references auth.users(id) on delete set null,
 assigned_at timestamptz not null default now(),
 primary key(organization_id,activity_id),
 foreign key(organization_id,activity_id) references public.activities(organization_id,id) on delete cascade
);
alter table private.workspace_activity_assignments enable row level security;
revoke all on private.workspace_activity_assignments from public,anon,authenticated,service_role;

create function private.record_activity_assignment() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and new.owner_id is not distinct from old.owner_id then return null; end if;
 if new.owner_id is null then
  delete from private.workspace_activity_assignments a where a.organization_id=new.organization_id and a.activity_id=new.id;
 else
  insert into private.workspace_activity_assignments values(new.organization_id,new.id,(select auth.uid()),now())
   on conflict(organization_id,activity_id) do update set assigned_by=excluded.assigned_by,assigned_at=excluded.assigned_at;
 end if;
 return null;
end; $$;
create trigger workspace_record_assignment after insert or update of owner_id on public.activities
 for each row execute function private.record_activity_assignment();

-- Work someone else (or an automation) gave to the caller in the current and previous six workspace days.
create function public.workspace_my_recent_assignments(p_org uuid)
returns table(id uuid,subject text,due_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
#variable_conflict use_column
declare v_actor uuid:=(select auth.uid()); v_timezone text; v_start timestamptz;
begin
 select o.timezone into v_timezone from public.organization_memberships m join public.organizations o on o.id=m.organization_id
  where m.organization_id=p_org and m.user_id=v_actor and m.status='active' and m.license_key='full';
 if not found or private.crm_can(p_org,'activities','activities.read',v_actor,false) is not true
  or exists(select 1 from unnest(array['subject','owner_id','status']) f(name) where private.workspace_field_visible(p_org,'activity',f.name) is not true)
 then perform private.forbid(); end if;
 v_start:=(((statement_timestamp() at time zone v_timezone)::date-6)::timestamp at time zone v_timezone);
 return query select a.id,a.subject,s.assigned_at
  from private.workspace_activity_assignments s
  join public.activities a on a.organization_id=s.organization_id and a.id=s.activity_id
  where s.organization_id=p_org and a.owner_id=v_actor and a.deleted_at is null and a.status in ('open','in_progress')
   and s.assigned_at>=v_start and s.assigned_by is distinct from v_actor
  order by s.assigned_at desc,a.id;
end; $$;

-- Notices. Text follows the recipient's language and never repeats record contents.
create function private.workspace_notice(p_org uuid,p_user uuid,p_type text,p_en text,p_ar text,p_link text) returns void
language sql security definer set search_path='' as $$
 insert into public.notifications(organization_id,user_id,type,title,link)
 select p_org,m.user_id,p_type,case when p.locale='ar' then p_ar else p_en end,p_link
 from public.organization_memberships m left join public.profiles p on p.id=m.user_id
 where m.organization_id=p_org and m.user_id=p_user and m.status='active' and m.license_key='full';
$$;

-- One notice per person per change, so moving hundreds of records does not fill an inbox.
create function private.notify_assigned() returns trigger
language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); r record; one_en text; one_ar text; many_en text; many_ar text;
begin
 if actor is null then return null; end if;
 case tg_table_name
  when 'leads' then one_en:='A lead was assigned to you'; one_ar:='تم إسناد عميل محتمل إليك'; many_en:='Leads assigned to you: '; many_ar:='عملاء محتملون أُسندوا إليك: ';
  when 'deals' then one_en:='A deal was assigned to you'; one_ar:='تم إسناد صفقة إليك'; many_en:='Deals assigned to you: '; many_ar:='صفقات أُسندت إليك: ';
  else one_en:='An activity was assigned to you'; one_ar:='تم إسناد نشاط إليك'; many_en:='Activities assigned to you: '; many_ar:='أنشطة أُسندت إليك: ';
 end case;
 for r in execute
  case when tg_op='INSERT' then 'select n.organization_id org,n.owner_id who,count(*) n,min(n.id::text) id from new_rows n where n.owner_id is not null'
   else 'select n.organization_id org,n.owner_id who,count(*) n,min(n.id::text) id from new_rows n join old_rows o on o.id=n.id where n.owner_id is not null and n.owner_id is distinct from o.owner_id' end
  ||' and n.owner_id<>$1 and n.deleted_at is null'
  ||case when tg_table_name='activities' then ' and n.status in (''open'',''in_progress'') and n.recurrence_parent_id is null' else '' end
  ||' group by 1,2' using actor
 loop
  -- People who asked for the lead rule notice already get one for the same change.
  continue when tg_table_name='leads' and exists(select 1 from private.workspace_lead_notice_plans p
   where p.organization_id=r.org and p.actor_id=r.who and p.expires_at>statement_timestamp());
  perform private.workspace_notice(r.org,r.who,'assignment.'||tg_table_name,
   case when r.n=1 then one_en else many_en||r.n end,case when r.n=1 then one_ar else many_ar||r.n end,
   '/app/'||tg_table_name||case when r.n=1 then '/'||r.id else '' end);
 end loop;
 return null;
end; $$;
create trigger workspace_notify_assigned_insert after insert on public.leads referencing new table as new_rows for each statement execute function private.notify_assigned();
create trigger workspace_notify_assigned_update after update on public.leads referencing old table as old_rows new table as new_rows for each statement execute function private.notify_assigned();
create trigger workspace_notify_assigned_insert after insert on public.deals referencing new table as new_rows for each statement execute function private.notify_assigned();
create trigger workspace_notify_assigned_update after update on public.deals referencing old table as old_rows new table as new_rows for each statement execute function private.notify_assigned();
create trigger workspace_notify_assigned_insert after insert on public.activities referencing new table as new_rows for each statement execute function private.notify_assigned();
create trigger workspace_notify_assigned_update after update on public.activities referencing old table as old_rows new table as new_rows for each statement execute function private.notify_assigned();

create function private.notify_deal_closed() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if (select auth.uid()) is null or new.owner_id is null or new.owner_id=(select auth.uid()) or new.deleted_at is not null
  or new.status is not distinct from old.status or new.status not in ('won','lost') then return null; end if;
 perform private.workspace_notice(new.organization_id,new.owner_id,'deal.'||new.status,
  case new.status when 'won' then 'Your deal was marked as won' else 'Your deal was marked as lost' end,
  case new.status when 'won' then 'تم تسجيل صفقتك كصفقة رابحة' else 'تم تسجيل صفقتك كصفقة خاسرة' end,'/app/deals/'||new.id);
 return null;
end; $$;
create trigger workspace_notify_deal_closed after update of status on public.deals for each row execute function private.notify_deal_closed();

create function private.notify_meeting_participant() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.user_id is distinct from (select auth.uid()) then
  perform private.workspace_notice(new.organization_id,new.user_id,'meeting.invited','You were added to a meeting','تمت إضافتك إلى اجتماع','/app/activities/'||new.meeting_id);
 end if;
 return null;
end; $$;
create trigger workspace_notify_participant after insert on private.workspace_meeting_participants for each row execute function private.notify_meeting_participant();

create function private.notify_invitation_accepted() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.kind='organization' and new.status='accepted' and old.status is distinct from 'accepted' and new.invited_by is distinct from new.accepted_by then
  perform private.workspace_notice(new.organization_id,new.invited_by,'invitation.accepted','An invitation you sent was accepted','تم قبول دعوة أرسلتها','/app/team');
 end if;
 return null;
end; $$;
create trigger workspace_notify_invitation_accepted after update of status on public.invitations for each row execute function private.notify_invitation_accepted();

-- Storage: once when 80% is passed and once at 95%, at most weekly for each.
create function private.notify_storage_use() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_limit bigint; step int;
begin
 if new.storage_used_bytes<=old.storage_used_bytes then return null; end if;
 select s.storage_limit_mb::bigint*1048576 into v_limit from public.subscriptions s
  where s.organization_id=new.id and s.status in ('trialing','active','grace') limit 1;
 if coalesce(v_limit,0)=0 then return null; end if;
 step:=case when old.storage_used_bytes<v_limit*0.95 and new.storage_used_bytes>=v_limit*0.95 then 95
  when old.storage_used_bytes<v_limit*0.8 and new.storage_used_bytes>=v_limit*0.8 then 80 end;
 if step is null then return null; end if;
 perform private.workspace_notice(new.id,m.user_id,'usage.storage_'||step,'File storage is '||step||'% full','امتلأت مساحة تخزين الملفات بنسبة '||step||'%','/app/settings/subscription')
  from public.organization_memberships m join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
  where m.organization_id=new.id and m.status='active'
   and (r.is_superuser or exists(select 1 from public.role_permissions x where x.organization_id=new.id and x.role_id=r.id and x.permission_key='settings.manage'))
   and not exists(select 1 from public.notifications n where n.organization_id=new.id and n.user_id=m.user_id
    and n.type='usage.storage_'||step and n.created_at>now()-interval '7 days');
 return null;
end; $$;
create trigger workspace_notify_storage_use after update of storage_used_bytes on public.organizations for each row execute function private.notify_storage_use();

alter table private.workspace_notification_mutes drop constraint workspace_notification_mutes_category_check;
alter table private.workspace_notification_mutes add constraint workspace_notification_mutes_category_check
 check(category in ('quotations','tasks','leads','automation','mentions','assignments','meetings','deals','invitations'));
create or replace function private.skip_muted_notification() returns trigger
language plpgsql security definer set search_path='' as $$
declare v text:=case when new.type like 'quotation.%' then 'quotations' when new.type like 'task.%' then 'tasks' when new.type like 'lead.%' then 'leads'
 when new.type='automation' or new.type like 'automation.%' then 'automation' when new.type like 'mention.%' then 'mentions'
 when new.type like 'assignment.%' then 'assignments' when new.type like 'meeting.%' then 'meetings'
 when new.type like 'deal.%' then 'deals' when new.type like 'invitation.%' then 'invitations' end;
begin
 if v is not null and new.organization_id is not null and exists(select 1 from private.workspace_notification_mutes m
   where m.organization_id=new.organization_id and m.user_id=new.user_id and m.category=v) then return null; end if;
 return new;
end; $$;
create or replace function public.workspace_notification_choices(p_org uuid,p_muted text[] default null) returns text[]
language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid());
begin
 if actor is null or private.has_full_workspace_membership(p_org) is not true or private.org_can_read(p_org) is not true then perform private.forbid(); end if;
 if p_muted is not null then
  if array_position(p_muted,null) is not null or not p_muted<@array['quotations','tasks','leads','automation','mentions','assignments','meetings','deals','invitations']
   then perform private.fail('Invalid notification choice.'); end if;
  delete from private.workspace_notification_mutes m where m.organization_id=p_org and m.user_id=actor and not m.category=any(p_muted);
  insert into private.workspace_notification_mutes select p_org,actor,c from (select distinct unnest(p_muted) c) x on conflict do nothing;
 end if;
 return array(select m.category from private.workspace_notification_mutes m where m.organization_id=p_org and m.user_id=actor order by 1);
end; $$;

-- Audit for settings and work a signed-in person can change directly. Field names are always kept;
-- values only when they are plain settings. Text, contact details and credentials are never copied.
create function private.audit_workspace_change() returns trigger
language plpgsql security definer set search_path='' as $$
declare
 o jsonb:=case when tg_op<>'INSERT' then to_jsonb(old) end; n jsonb:=case when tg_op<>'DELETE' then to_jsonb(new) end;
 r jsonb:=coalesce(n,o); v_org uuid:=(r->>'organization_id')::uuid; k text; c jsonb:='{}'; open_value boolean;
begin
 if (select auth.uid()) is null or private.workflow_allowed('purge') then return null; end if;
 -- A workspace being created brings its own defaults; a workspace being removed has no history to add to.
 if not exists(select 1 from public.organizations w where w.id=v_org and w.created_at<now()) then return null; end if;
 if tg_op='UPDATE' then
  for k in select jsonb_object_keys(n) loop
   continue when k in ('updated_at','updated_by','run_count','last_run_at','submissions_count','completed_by',
    'response_tracking_started_at','first_staff_public_reply_at','first_response_due_at')
    or n->k is not distinct from o->k;
   open_value:=k ~ '^(status|kind|type|priority|probability|sort_order|color|field_type|category|trigger_event|max_runs_per_hour|quantity|owner_id|default_owner_id|credential_expires_on|total_rows|valid_rows|invalid_rows|duplicate_rows|imported_rows|failed_rows)$|^is_|_(at|on)$';
   c:=c||jsonb_build_object(k,case when open_value then jsonb_build_object('from',o->k,'to',n->k)
    else jsonb_build_object('from','[redacted]','to','[redacted]') end);
  end loop;
  if c='{}'::jsonb then return null; end if;
 end if;
 insert into public.audit_logs(scope,organization_id,actor_id,actor_type,action,entity_type,entity_id,summary,changes)
 values('organization',v_org,(select auth.uid()),case when private.is_platform_user() then 'platform' else 'user' end,
  tg_table_name||'.'||lower(tg_op),tg_table_name,(r->>'id')::uuid,
  case when tg_argv[0]='named' then left(coalesce(r->>'name',r->>'label',r->>'page_name'),200)
   when tg_table_name='import_jobs' then r->>'entity' end,nullif(c,'{}'::jsonb));
 return null;
end; $$;
do $$ declare t text; begin
 foreach t in array array['campaigns','custom_field_definitions','email_templates','lead_sources','lead_statuses','pipelines',
  'pipeline_stages','tags','web_forms','automation_workflows','meta_page_connections'] loop
  execute format('create trigger workspace_change_audit after insert or update or delete on public.%I for each row execute function private.audit_workspace_change(''named'')',t);
 end loop;
 foreach t in array array['activities','deal_products','import_jobs','support_tickets'] loop
  execute format('create trigger workspace_change_audit after insert or update or delete on public.%I for each row execute function private.audit_workspace_change()',t);
 end loop;
end $$;

-- A person's own display choices, copied to their account when they ask.
create table private.workspace_display_copies(
 organization_id uuid not null, user_id uuid not null,
 choices jsonb not null check(jsonb_typeof(choices)='object' and octet_length(choices::text)<=65536),
 saved_at timestamptz not null default now(),
 primary key(organization_id,user_id),
 foreign key(organization_id,user_id) references public.organization_memberships(organization_id,user_id) on delete cascade
);
alter table private.workspace_display_copies enable row level security;
revoke all on private.workspace_display_copies from public,anon,authenticated,service_role;
-- Without choices it reads; an empty object removes the copy.
create function public.workspace_display_copy(p_org uuid,p_choices jsonb default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid());
begin
 if actor is null or private.has_full_workspace_membership(p_org) is not true or private.org_can_read(p_org) is not true then perform private.forbid(); end if;
 if p_choices='{}'::jsonb then
  delete from private.workspace_display_copies where organization_id=p_org and user_id=actor;
 elsif p_choices is not null then
  if jsonb_typeof(p_choices)<>'object' or octet_length(p_choices::text)>65536 then perform private.fail('Invalid display choices.'); end if;
  if (select count(*) from jsonb_object_keys(p_choices))>60 or exists(select 1 from jsonb_each(p_choices) e
    where jsonb_typeof(e.value)<>'string' or char_length(e.value#>>'{}')>8000
     or e.key !~ '^(theme|ajix-ui|ajix-formats|ajix-appearance-[a-z]{2,20}|ajix-(workspace-favorites|workspace-navigation-order|record-columns|record-widths-v1):.{1,300})$')
   then perform private.fail('Invalid display choices.'); end if;
  insert into private.workspace_display_copies values(p_org,actor,p_choices,now())
   on conflict(organization_id,user_id) do update set choices=excluded.choices,saved_at=excluded.saved_at;
 end if;
 return (select jsonb_build_object('choices',d.choices,'saved_at',d.saved_at) from private.workspace_display_copies d
  where d.organization_id=p_org and d.user_id=actor);
end; $$;

revoke all on function private.record_activity_assignment(),private.workspace_notice(uuid,uuid,text,text,text,text),private.notify_assigned(),
 private.notify_deal_closed(),private.notify_meeting_participant(),private.notify_invitation_accepted(),private.notify_storage_use(),
 private.audit_workspace_change(),public.workspace_my_recent_assignments(uuid),public.workspace_display_copy(uuid,jsonb)
 from public,anon,authenticated,service_role;
grant execute on function public.workspace_my_recent_assignments(uuid),public.workspace_display_copy(uuid,jsonb) to authenticated;
