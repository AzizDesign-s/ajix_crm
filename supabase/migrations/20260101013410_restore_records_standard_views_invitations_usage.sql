-- Deleted deals, products, activities and draft quotations can be listed and restored, like contacts and companies.
create function private.workspace_restore_block(p_org uuid,p_entity text,p_id uuid) returns text
language plpgsql stable security definer set search_path='' as $$
declare r jsonb;
begin
 r:=case p_entity when 'deals' then (select to_jsonb(t) from public.deals t where t.organization_id=p_org and t.id=p_id)
  when 'products' then (select to_jsonb(t) from public.products t where t.organization_id=p_org and t.id=p_id)
  when 'activities' then (select to_jsonb(t) from public.activities t where t.organization_id=p_org and t.id=p_id)
  when 'quotations' then (select to_jsonb(t) from public.quotations t where t.organization_id=p_org and t.id=p_id) end;
 if r is null then return 'source'; end if;
 if not private.crm_can(p_org,p_entity,p_entity||'.update',(r->>'owner_id')::uuid,true) then return 'access'; end if;
 if (p_entity<>'products' or r->>'owner_id' is not null) and not exists(select 1 from public.organization_memberships m
  where m.organization_id=p_org and m.user_id=(r->>'owner_id')::uuid and m.status='active' and m.license_key='full') then return 'owner'; end if;
 if exists(select 1 from public.companies c where c.organization_id=p_org and c.id=(r->>'company_id')::uuid and c.deleted_at is not null)
  or exists(select 1 from public.contacts c where c.organization_id=p_org and c.id=(r->>'contact_id')::uuid and c.deleted_at is not null)
  or (p_entity='activities' and exists(select 1 from public.leads l where l.organization_id=p_org and l.id=(r->>'lead_id')::uuid and l.deleted_at is not null))
  or (p_entity<>'deals' and exists(select 1 from public.deals d where d.organization_id=p_org and d.id=(r->>'deal_id')::uuid and d.deleted_at is not null))
  or (p_entity='activities' and exists(select 1 from public.quotations q where q.organization_id=p_org and q.id=(r->>'quotation_id')::uuid and q.deleted_at is not null))
  then return 'linked'; end if;
 if p_entity='deals' and r->>'status'='open' and exists(select 1 from public.pipelines p where p.organization_id=p_org and p.id=(r->>'pipeline_id')::uuid and p.archived_at is not null)
  then return 'pipeline'; end if;
 if p_entity='products' and exists(select 1 from public.product_categories c where c.organization_id=p_org and c.id=(r->>'category_id')::uuid and c.archived_at is not null)
  then return 'category'; end if;
 if p_entity='quotations' and r->>'internal_status'<>'draft' then return 'source'; end if;
 return null;
end; $$;

create function public.workspace_deleted_records(p_org uuid,p_entity text,p_offset integer default 0,p_limit integer default 25) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare named boolean;
begin
 if p_entity is null or p_entity not in ('deals','products','activities','quotations') then raise exception 'Invalid record type' using errcode='22023'; end if;
 if private.has_full_workspace_membership(p_org) is not true or private.crm_allowed(p_org,p_entity,p_entity||'.read',false) is not true then perform private.forbid(); end if;
 named:=case p_entity when 'deals' then private.workspace_field_visible(p_org,'deal','name') when 'products' then private.workspace_field_visible(p_org,'product','name')
  when 'activities' then private.workspace_field_visible(p_org,'activity','subject') else private.workspace_field_visible(p_org,'quotation','quote_number') end is true;
 return (with visible as (
   select t.id,t.deleted_at,t.name label from public.deals t where p_entity='deals' and t.organization_id=p_org and t.deleted_at is not null and private.crm_can(p_org,'deals','deals.read',t.owner_id,false)
   union all select t.id,t.deleted_at,t.name from public.products t where p_entity='products' and t.organization_id=p_org and t.deleted_at is not null and private.crm_can(p_org,'products','products.read',t.owner_id,false)
   union all select t.id,t.deleted_at,t.subject from public.activities t where p_entity='activities' and t.organization_id=p_org and t.deleted_at is not null and private.crm_can(p_org,'activities','activities.read',t.owner_id,false)
   union all select t.id,t.deleted_at,t.quote_number from public.quotations t where p_entity='quotations' and t.organization_id=p_org and t.deleted_at is not null and private.crm_can(p_org,'quotations','quotations.read',t.owner_id,false)
  ), page as (select * from visible order by deleted_at desc,id desc offset greatest(0,least(20000,coalesce(p_offset,0))) limit greatest(1,least(100,coalesce(p_limit,25))))
  select jsonb_build_object('total',(select count(*) from visible),'rows',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',case when named then p.label end,
   'deleted_at',p.deleted_at,'blocked',private.workspace_restore_block(p_org,p_entity,p.id)) order by p.deleted_at desc,p.id desc) from page p),'[]')));
end; $$;

create function public.workspace_restore_record(p_org uuid,p_entity text,p_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare gone timestamptz; owner uuid; n integer;
begin
 if p_entity is null or p_entity not in ('deals','products','activities','quotations') then raise exception 'Invalid record type' using errcode='22023'; end if;
 if private.has_full_workspace_membership(p_org) is not true or private.crm_allowed(p_org,p_entity,p_entity||'.update',true) is not true then perform private.forbid(); end if;
 execute format('select deleted_at,owner_id from public.%I where organization_id=$1 and id=$2 and deleted_at is not null for update',p_entity) into gone,owner using p_org,p_id;
 if gone is null or private.crm_can(p_org,p_entity,p_entity||'.read',owner,false) is not true or private.workspace_restore_block(p_org,p_entity,p_id) is not null then return false; end if;
 execute format('update public.%I set deleted_at=null where organization_id=$1 and id=$2',p_entity) using p_org,p_id;
 get diagnostics n=row_count;
 if n<>1 then return false; end if;
 perform private.log_audit('organization',p_org,case p_entity when 'deals' then 'deal' when 'products' then 'product' when 'activities' then 'activity' else 'quotation' end||'.restored',
  p_entity,p_id,null,jsonb_build_object('previous_deleted_at',gone));
 return true;
end; $$;

-- Meetings a person was added to. The organizer shared the subject and time by adding them; nothing else is opened.
create function public.workspace_my_meeting_invitations(p_org uuid,p_from timestamptz,p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=(select auth.uid());
begin
 if private.has_full_workspace_membership(p_org) is not true or private.crm_allowed(p_org,'calendar','calendar.read',false) is not true
  or private.crm_allowed(p_org,'activities','activities.read',false) is not true then perform private.forbid(); end if;
 if p_from is null or p_to is null or p_to<=p_from or p_to-p_from>interval '62 days' then raise exception 'Invalid period' using errcode='22023'; end if;
 if exists(select 1 from unnest(array['id','type','status','subject','start_at','end_at','participants']) f(name) where private.workspace_field_visible(p_org,'activity',f.name) is not true) then return '[]'::jsonb; end if;
 return coalesce((select jsonb_agg(to_jsonb(x) order by x.start_at,x.id) from (
  select a.id,a.subject,a.start_at,a.end_at,a.all_day,a.status,
   case when private.workspace_field_visible(p_org,'activity','owner_id') then a.owner_id end owner_id,
   private.crm_can(p_org,'activities','activities.read',a.owner_id,false) can_open
  from private.workspace_meeting_participants r join public.activities a on a.organization_id=r.organization_id and a.id=r.meeting_id
  where r.organization_id=p_org and r.user_id=actor and a.type='meeting' and a.deleted_at is null and a.status<>'cancelled' and a.owner_id is distinct from actor
   and a.start_at<p_to and (a.start_at>=p_from or a.end_at>p_from) order by a.start_at,a.id limit 300) x),'[]');
end; $$;
create index if not exists workspace_meeting_participants_person on private.workspace_meeting_participants(organization_id,user_id);

-- The notice opens the calendar day, because the meeting itself may be outside the person's own records.
create or replace function private.notify_meeting_participant() returns trigger
language plpgsql security definer set search_path='' as $$
declare day text;
begin
 if new.user_id is distinct from (select auth.uid()) then
  select to_char(a.start_at at time zone o.timezone,'YYYY-MM-DD') into day from public.activities a join public.organizations o on o.id=a.organization_id
   where a.organization_id=new.organization_id and a.id=new.meeting_id;
  perform private.workspace_notice(new.organization_id,new.user_id,'meeting.invited','You were added to a meeting','تمت إضافتك إلى اجتماع',
   case when day is null then '/app/activities/'||new.meeting_id else '/app/calendar?view=day&date='||day end);
 end if;
 return null;
end; $$;

-- What each automation did in the last 30 days.
create function public.workspace_automation_usage(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if (select auth.uid()) is null or private.crm_allowed(p_org,'automation','automation.manage',false) is not true then perform private.forbid(); end if;
 return coalesce((select jsonb_object_agg(u.workflow_id,jsonb_build_object('succeeded',u.succeeded,'failed',u.failed,'skipped',u.skipped,'waiting',u.waiting)) from (
  select e.workflow_id,count(*) filter(where e.status='succeeded') succeeded,count(*) filter(where e.status='failed') failed,
   count(*) filter(where e.status='skipped') skipped,count(*) filter(where e.status in ('queued','running')) waiting
  from public.automation_executions e where e.organization_id=p_org and e.created_at>now()-interval '30 days' group by e.workflow_id) u),'{}');
end; $$;

-- In-app payment reminders: once within seven days of the due date and once after it. UAE billing days.
create function public.emit_workspace_invoice_notices(p_limit integer) returns integer
language plpgsql security definer set search_path='' as $$
declare sent integer; today date:=(now() at time zone 'Asia/Dubai')::date;
begin
 with open as (
  select i.id,i.organization_id org,i.invoice_number,i.due_date,case when i.due_date<today then 'overdue' else 'due' end step
  from public.billing_invoices i join public.organizations o on o.id=i.organization_id and o.status='active'
  where i.status in ('issued','partially_paid','overdue') and i.balance_due>0 and i.due_date between today-30 and today+7
 ), claimed as (
  insert into private.workspace_due_notices(organization_id,kind,subject_id,recipient_id,due_key)
  select p.org,'invoice_payment',p.id,m.user_id,p.step||':'||p.due_date from open p
   join public.organization_memberships m on m.organization_id=p.org and m.status='active' and m.license_key='full'
   join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
  where (r.is_superuser or exists(select 1 from public.role_permissions x where x.organization_id=m.organization_id and x.role_id=m.role_id and x.permission_key='settings.manage'))
   and not exists(select 1 from private.workspace_due_notices d where (d.organization_id,d.kind,d.subject_id,d.recipient_id,d.due_key)=(p.org,'invoice_payment',p.id,m.user_id,p.step||':'||p.due_date))
  order by p.due_date,p.id limit greatest(1,least(500,coalesce(p_limit,100))) on conflict do nothing returning organization_id,subject_id,recipient_id
 )
 insert into public.notifications(organization_id,user_id,type,title,link)
 select c.organization_id,c.recipient_id,'subscription.invoice_'||p.step,
  case when u.locale='ar' then case p.step when 'due' then 'موعد سداد الفاتورة ' else 'تجاوزت موعد السداد الفاتورة ' end||p.invoice_number||case p.step when 'due' then ' هو ' else ' المستحقة في ' end||p.due_date
   else 'Invoice '||p.invoice_number||case p.step when 'due' then ' is due on ' else ' is overdue since ' end||p.due_date end,'/app/settings/subscription'
 from claimed c join open p on p.org=c.organization_id and p.id=c.subject_id left join public.profiles u on u.id=c.recipient_id;
 get diagnostics sent=row_count;
 return sent;
end; $$;

-- A shared view or dashboard can be the starting one for its audience. A person's own default still wins.
alter table private.workspace_shared_presets add column is_standard boolean not null default false;
create unique index workspace_shared_presets_standard on private.workspace_shared_presets(organization_id,kind,
 coalesce(team_id,'00000000-0000-0000-0000-000000000000'::uuid),coalesce(role_id,'00000000-0000-0000-0000-000000000000'::uuid)) where is_standard;
CREATE OR REPLACE FUNCTION public.workspace_presets(p_org uuid, p_kind text, p_operation text, p_id uuid DEFAULT NULL::uuid, p_value jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=(select auth.uid()); me record; can_share boolean; source record; target uuid; audience text; new_id uuid; n text;
begin
 if actor is null or p_kind is null or p_kind not in ('leads','contacts','companies','products','deals','dashboard','reports')
  or private.crm_allowed(p_org,p_kind,p_kind||'.read',false) is not true then perform private.forbid(); end if;
 select m.team_id,m.role_id into me from public.organization_memberships m
  where m.organization_id=p_org and m.user_id=actor and m.status='active' and m.license_key='full';
 if not found then perform private.forbid(); end if;
 can_share:=coalesce((select auth.jwt())->>'aal','')='aal2' and private.crm_allowed(p_org,'settings','settings.manage',true) is true;

 if p_operation='list' then
  return jsonb_build_object('can_share',can_share,
   'own',(select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,'available',private.workspace_preset_usable(p_org,p_kind,o.settings),
      'is_default',coalesce(c.is_default,false),'is_pinned',coalesce(c.is_pinned,false)) order by o.slot),'[]'::jsonb)
     from (select v.id,v.name,v.settings,v.slot from private.workspace_named_list_views v where v.organization_id=p_org and v.user_id=actor and v.entity=p_kind
       union all select l.id,l.name,l.layout,l.slot from private.workspace_named_dashboard_layouts l where p_kind='dashboard' and l.organization_id=p_org and l.user_id=actor) o
     left join private.workspace_preset_choices c on c.organization_id=p_org and c.user_id=actor and c.kind=p_kind and c.preset_id=o.id),
   'shared',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'available',private.workspace_preset_usable(p_org,p_kind,s.settings),
      'audience',case when s.team_id is not null then 'team' when s.role_id is not null then 'role' else 'organization' end,'audience_name',coalesce(t.name,r.name),
      'settings',case when p_kind='reports' then s.settings end,'is_standard',s.is_standard,
      'is_default',coalesce(c.is_default,false),'is_pinned',coalesce(c.is_pinned,false)) order by lower(s.name),s.id),'[]'::jsonb)
     from private.workspace_shared_presets s left join public.teams t on t.organization_id=p_org and t.id=s.team_id
      left join public.organization_roles r on r.organization_id=p_org and r.id=s.role_id
      left join private.workspace_preset_choices c on c.organization_id=p_org and c.user_id=actor and c.kind=p_kind and c.preset_id=s.id
     where s.organization_id=p_org and s.kind=p_kind and (can_share or ((s.team_id is null or s.team_id=me.team_id) and (s.role_id is null or s.role_id=me.role_id)))),
   'teams',case when can_share then (select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'name',t.name) order by t.name),'[]'::jsonb) from public.teams t where t.organization_id=p_org and t.archived_at is null) end,
   'roles',case when can_share then (select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'name',r.name) order by r.name),'[]'::jsonb) from public.organization_roles r where r.organization_id=p_org) end);
 end if;

 if p_operation='share' then
  if not can_share then perform private.forbid(); end if;
  audience:=p_value->>'audience';
  if audience is null or audience not in ('organization','team','role') then perform private.fail('Choose who can use this.'); end if;
  if audience<>'organization' then
   target:=(p_value->>'target')::uuid;
   if not exists(select 1 from public.teams t where audience='team' and t.organization_id=p_org and t.id=target and t.archived_at is null
     union all select 1 from public.organization_roles r where audience='role' and r.organization_id=p_org and r.id=target) then perform private.fail('Choose who can use this.'); end if;
  end if;
  if p_kind='reports' then
   n:=regexp_replace(btrim(coalesce(p_value->>'name','')),'\s+',' ','g');
   if char_length(n) not between 1 and 40 then return '{"status":"name"}'::jsonb; end if;
   select n name,p_value->'settings' settings into source;
  else
   select o.name,o.settings into source from (
    select v.name,v.settings from private.workspace_named_list_views v where v.organization_id=p_org and v.user_id=actor and v.entity=p_kind and v.id=p_id
    union all select l.name,l.layout from private.workspace_named_dashboard_layouts l where p_kind='dashboard' and l.organization_id=p_org and l.user_id=actor and l.id=p_id) o;
   if not found then return '{"status":"unavailable"}'::jsonb; end if;
  end if;
  if not private.workspace_preset_usable(p_org,p_kind,source.settings) then return '{"status":"unavailable"}'::jsonb; end if;
  perform pg_advisory_xact_lock(hashtextextended('presets:'||p_org::text||p_kind,0));
  if exists(select 1 from private.workspace_shared_presets s where s.organization_id=p_org and s.kind=p_kind and lower(s.name)=lower(source.name)) then return '{"status":"duplicate"}'::jsonb; end if;
  if (select count(*) from private.workspace_shared_presets s where s.organization_id=p_org and s.kind=p_kind)>=20 then return '{"status":"limit"}'::jsonb; end if;
  insert into private.workspace_shared_presets(organization_id,kind,name,settings,team_id,role_id,created_by)
   values(p_org,p_kind,source.name,source.settings,case when audience='team' then target end,case when audience='role' then target end,actor) returning id into new_id;
  perform private.log_audit('organization',p_org,'workspace.preset.shared','workspace_shared_presets',new_id,null,jsonb_build_object('kind',p_kind,'audience',audience));
  return '{"status":"ok"}'::jsonb;
 end if;

 if p_operation='unshare' then
  if not can_share then perform private.forbid(); end if;
  delete from private.workspace_shared_presets s where s.organization_id=p_org and s.kind=p_kind and s.id=p_id;
  if not found then return '{"status":"unavailable"}'::jsonb; end if;
  perform private.log_audit('organization',p_org,'workspace.preset.unshared','workspace_shared_presets',p_id,null,jsonb_build_object('kind',p_kind));
  return '{"status":"ok"}'::jsonb;
 end if;

 if p_operation in ('set_standard','clear_standard') then
  if not can_share or p_kind='reports' then perform private.forbid(); end if;
  perform pg_advisory_xact_lock(hashtextextended('presets:'||p_org::text||p_kind,0));
  select s.team_id,s.role_id,s.settings into source from private.workspace_shared_presets s where s.organization_id=p_org and s.kind=p_kind and s.id=p_id;
  if not found then return '{"status":"unavailable"}'::jsonb; end if;
  update private.workspace_shared_presets s set is_standard=false where s.organization_id=p_org and s.kind=p_kind and s.is_standard
   and s.team_id is not distinct from source.team_id and s.role_id is not distinct from source.role_id;
  if p_operation='set_standard' then update private.workspace_shared_presets s set is_standard=true where s.organization_id=p_org and s.kind=p_kind and s.id=p_id; end if;
  perform private.log_audit('organization',p_org,'workspace.preset.'||case p_operation when 'set_standard' then 'standard_set' else 'standard_cleared' end,
   'workspace_shared_presets',p_id,null,jsonb_build_object('kind',p_kind));
  return '{"status":"ok"}'::jsonb;
 end if;

 if p_operation='clear_default' then
  delete from private.workspace_preset_choices c where c.organization_id=p_org and c.user_id=actor and c.kind=p_kind and c.is_default and not c.is_pinned;
  update private.workspace_preset_choices c set is_default=false where c.organization_id=p_org and c.user_id=actor and c.kind=p_kind and c.is_default;
  return '{"status":"ok"}'::jsonb;
 end if;

 if p_operation='load_default' then
  select c.preset_id into p_id from private.workspace_preset_choices c where c.organization_id=p_org and c.user_id=actor and c.kind=p_kind and c.is_default;
  if not found then
   -- The most specific starting view this person can use: role, then team, then everyone.
   select s.id into p_id from private.workspace_shared_presets s where s.organization_id=p_org and s.kind=p_kind and s.is_standard
    and (s.team_id is null or s.team_id=me.team_id) and (s.role_id is null or s.role_id=me.role_id) and private.workspace_preset_usable(p_org,p_kind,s.settings)
    order by (s.role_id is not null) desc,(s.team_id is not null) desc limit 1;
   if not found then return '{"status":"none"}'::jsonb; end if;
  end if;
 elsif p_operation is null or p_operation not in ('load','default','pin','unpin') then perform private.forbid(); end if;

 select o.origin,o.settings into source from (
  select 'view' origin,v.settings from private.workspace_named_list_views v where v.organization_id=p_org and v.user_id=actor and v.entity=p_kind and v.id=p_id
  union all select 'layout',l.layout from private.workspace_named_dashboard_layouts l where p_kind='dashboard' and l.organization_id=p_org and l.user_id=actor and l.id=p_id
  union all select 'shared',s.settings from private.workspace_shared_presets s where s.organization_id=p_org and s.kind=p_kind and s.id=p_id
   and (can_share or ((s.team_id is null or s.team_id=me.team_id) and (s.role_id is null or s.role_id=me.role_id)))) o;
 if not found then return '{"status":"unavailable"}'::jsonb; end if;
 if p_operation='unpin' then
  delete from private.workspace_preset_choices c where c.organization_id=p_org and c.user_id=actor and c.kind=p_kind and c.preset_id=p_id and not c.is_default;
  update private.workspace_preset_choices c set is_pinned=false where c.organization_id=p_org and c.user_id=actor and c.kind=p_kind and c.preset_id=p_id;
  return '{"status":"ok"}'::jsonb;
 end if;
 if not private.workspace_preset_usable(p_org,p_kind,source.settings) then return '{"status":"unavailable"}'::jsonb; end if;
 if p_operation in ('load','load_default') then
  return jsonb_build_object('status','ok','view',case when p_kind='dashboard'
   then private.workspace_dashboard_layout_projection(source.settings,private.workspace_dashboard_widget_ids(p_org)) else source.settings end);
 end if;
 perform pg_advisory_xact_lock(hashtextextended('choice:'||p_org::text||actor::text||p_kind,0));
 if p_operation='default' then perform public.workspace_presets(p_org,p_kind,'clear_default'); end if;
 insert into private.workspace_preset_choices as c(organization_id,user_id,kind,view_id,layout_id,shared_id,is_default,is_pinned)
  values(p_org,actor,p_kind,case when source.origin='view' then p_id end,case when source.origin='layout' then p_id end,case when source.origin='shared' then p_id end,
   p_operation='default',p_operation='pin')
  on conflict(organization_id,user_id,kind,preset_id) do update set is_default=c.is_default or excluded.is_default,is_pinned=c.is_pinned or excluded.is_pinned;
 return '{"status":"ok"}'::jsonb;
end; $function$;

CREATE OR REPLACE FUNCTION public.workspace_calendar_availability(p_org uuid, p_day date DEFAULT NULL::date, p_owner uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := (select auth.uid()); v_role uuid; v_super boolean; zone text; hours jsonb; today date;
  start_wall timestamp; end_wall timestamp; start_at timestamptz; end_at timestamptz; result jsonb;
begin
  select r.id,r.is_superuser into v_role,v_super from public.organization_memberships m
    join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
    where m.organization_id=p_org and m.user_id=actor and m.status='active' and m.license_key='full';
  if not found or private.crm_can(p_org,'calendar','calendar.read',actor,false) is not true
    or private.crm_can(p_org,'activities','activities.read',actor,false) is not true
    or (private.workspace_remove_hidden_projection(p_org,v_role,'activity',v_super,
      jsonb_build_object('start_at',true,'end_at',true,'owner_id',true,'status',true))
      ?& array['start_at','end_at','owner_id','status']) is not true then perform private.forbid(); end if;
  if p_day is null and p_owner is null then
    return jsonb_build_object('status','people','owners',coalesce((
      select jsonb_agg(person.user_id order by (person.user_id=actor) desc,person.user_id)
      from (select m.user_id from public.organization_memberships m where m.organization_id=p_org
        and m.status='active' and m.license_key='full'
        and private.crm_can(p_org,'calendar','calendar.read',m.user_id,false)
        and private.crm_can(p_org,'activities','activities.read',m.user_id,false)
        order by (m.user_id=actor) desc,m.user_id limit 100) person
    ),'[]'));
  end if;
  if p_day is null or p_owner is null or not exists(select 1 from public.organization_memberships m
    where m.organization_id=p_org and m.user_id=p_owner and m.status='active' and m.license_key='full')
    or private.crm_can(p_org,'calendar','calendar.read',p_owner,false) is not true
    or private.crm_can(p_org,'activities','activities.read',p_owner,false) is not true then perform private.forbid(); end if;

  select o.timezone,s.business_hours into zone,hours from public.organizations o
    join public.organization_settings s on s.organization_id=o.id where o.id=p_org;
  if zone is null or not exists(select 1 from pg_catalog.pg_timezone_names where name=zone)
    or (hours->>'start' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') is not true
    or (hours->>'end' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') is not true
    or (jsonb_typeof(hours->'days')='array') is not true then return jsonb_build_object('status','missingHours'); end if;
  today := (statement_timestamp() at time zone zone)::date;
  if p_day<today or p_day>today+14 then return jsonb_build_object('status','invalid'); end if;
  if not (hours->'days' @> to_jsonb(array[extract(isodow from p_day)::int-1])) then
    return jsonb_build_object('status','nonworking');
  end if;
  start_wall := p_day + (hours->>'start')::time;
  end_wall := p_day + (hours->>'end')::time;
  start_at := start_wall at time zone zone;
  end_at := end_wall at time zone zone;
  if start_at>=end_at or (start_at at time zone zone)<>start_wall or (end_at at time zone zone)<>end_wall
    or end_at-start_at>interval '25 hours' then return jsonb_build_object('status','missingHours'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('from',slot.slot_start,'to',slot.slot_end,'busy',exists(
    select 1 from public.activities a where a.organization_id=p_org and a.owner_id=p_owner
      and a.deleted_at is null and a.status<>'cancelled'
      and a.start_at<slot.slot_end and a.end_at>slot.slot_start and a.end_at>a.start_at
      and private.crm_can(p_org,'activities','activities.read',a.owner_id,false)
    -- Being a participant makes a person busy. Whose meeting it is stays private.
    union all select 1 from private.workspace_meeting_participants r join public.activities a on a.organization_id=r.organization_id and a.id=r.meeting_id
      where r.organization_id=p_org and r.user_id=p_owner and a.type='meeting' and a.deleted_at is null and a.status<>'cancelled'
      and a.start_at<slot.slot_end and a.end_at>slot.slot_start and a.end_at>a.start_at
  )) order by slot.slot_start),'[]') into result
  from (
    select i as slot_start,least(i+interval '30 minutes',end_at) as slot_end
    from generate_series(start_at,end_at-interval '1 microsecond',interval '30 minutes') as i
  ) slot;
  return jsonb_build_object('status','available','slots',result);
end;
$function$;

revoke all on function private.workspace_restore_block(uuid,text,uuid),private.notify_meeting_participant(),public.workspace_deleted_records(uuid,text,integer,integer),
 public.workspace_restore_record(uuid,text,uuid),public.workspace_my_meeting_invitations(uuid,timestamptz,timestamptz),public.workspace_automation_usage(uuid),
 public.emit_workspace_invoice_notices(integer) from public,anon,authenticated,service_role;
grant execute on function public.workspace_deleted_records(uuid,text,integer,integer),public.workspace_restore_record(uuid,text,uuid),
 public.workspace_my_meeting_invitations(uuid,timestamptz,timestamptz),public.workspace_automation_usage(uuid) to authenticated;
grant execute on function public.emit_workspace_invoice_notices(integer) to service_role;
