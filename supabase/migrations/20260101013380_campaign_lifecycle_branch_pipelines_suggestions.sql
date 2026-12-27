-- Campaign ownership, archive and safe removal.
create table private.workspace_campaign_archive(
 organization_id uuid not null, campaign_id uuid not null,
 archived_by uuid references auth.users(id) on delete set null, archived_at timestamptz not null default now(),
 primary key(organization_id,campaign_id),
 foreign key(organization_id,campaign_id) references public.campaigns(organization_id,id) on delete cascade
);
alter table private.workspace_campaign_archive enable row level security;
revoke all on private.workspace_campaign_archive from public,anon,authenticated,service_role;

create function private.campaign_in_use(p_org uuid,p_campaign uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.leads x where x.organization_id=p_org and x.campaign_id=p_campaign)
  or exists(select 1 from public.web_forms x where x.organization_id=p_org and x.campaign_id=p_campaign)
  or exists(select 1 from public.meta_page_connections x where x.organization_id=p_org and x.campaign_id=p_campaign)
  or exists(select 1 from private.workspace_campaign_spend x where x.organization_id=p_org and x.campaign_id=p_campaign);
$$;

-- Attribution and recorded spend must survive: a used campaign can be archived, never deleted by a person.
create function private.guard_campaign_removal() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if (select auth.uid()) is not null and not private.workflow_allowed('purge') and private.campaign_in_use(old.organization_id,old.id) then
  raise exception 'This campaign has leads, forms or spend. Archive it instead.' using errcode='P0001'; end if;
 return old;
end; $$;
create trigger workspace_guard_campaign_removal before delete on public.campaigns for each row execute function private.guard_campaign_removal();

create function private.guard_archived_campaign_edit() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if (select auth.uid()) is not null and exists(select 1 from private.workspace_campaign_archive a where a.organization_id=new.organization_id and a.campaign_id=new.id) then
  raise exception 'Restore this campaign before changing it.' using errcode='P0001'; end if;
 return new;
end; $$;
create trigger workspace_guard_archived_campaign before update on public.campaigns for each row execute function private.guard_archived_campaign_edit();

-- Only signed-in choices are checked, so a form or webhook lead is never lost.
create function private.guard_archived_campaign_choice() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.campaign_id is null or (select auth.uid()) is null then return new; end if;
 if tg_op='UPDATE' and new.campaign_id is not distinct from old.campaign_id then return new; end if;
 if exists(select 1 from private.workspace_campaign_archive a where a.organization_id=new.organization_id and a.campaign_id=new.campaign_id) then
  raise exception 'This campaign is archived. Choose another one.' using errcode='P0001'; end if;
 return new;
end; $$;
create trigger workspace_guard_campaign_choice before insert or update of campaign_id on public.leads for each row execute function private.guard_archived_campaign_choice();
create trigger workspace_guard_campaign_choice before insert or update of campaign_id on public.web_forms for each row execute function private.guard_archived_campaign_choice();
create trigger workspace_guard_campaign_choice before insert or update of campaign_id on public.meta_page_connections for each row execute function private.guard_archived_campaign_choice();

create function public.workspace_archived_campaigns(p_org uuid) returns uuid[]
language plpgsql stable security definer set search_path='' as $$
begin
 if private.has_full_workspace_membership(p_org) is not true or private.org_can_read(p_org) is not true then perform private.forbid(); end if;
 return array(select a.campaign_id from private.workspace_campaign_archive a where a.organization_id=p_org);
end; $$;

create function private.require_campaign_manager(p_org uuid,p_write boolean) returns void
language plpgsql stable security definer set search_path='' as $$
begin
 if (select auth.uid()) is null or private.has_full_workspace_membership(p_org) is not true
  or private.crm_allowed(p_org,'marketing','marketing.manage',p_write) is not true then perform private.forbid(); end if;
end; $$;

create function public.workspace_change_campaign(p_org uuid,p_campaign uuid,p_action text,p_owner uuid default null) returns text
language plpgsql security definer set search_path='' as $$
declare c public.campaigns%rowtype; is_archived boolean;
begin
 perform private.require_campaign_manager(p_org,true);
 select * into c from public.campaigns where organization_id=p_org and id=p_campaign for update;
 if not found then perform private.forbid(); end if;
 is_archived:=exists(select 1 from private.workspace_campaign_archive a where a.organization_id=p_org and a.campaign_id=p_campaign);
 if p_action='owner' then
  if p_owner is null or not exists(select 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=p_owner
    and m.status='active' and m.license_key='full') then perform private.fail('Choose an active employee.'); end if;
  if c.owner_id is not distinct from p_owner then return 'unchanged'; end if;
  update public.campaigns set owner_id=p_owner where organization_id=p_org and id=p_campaign;
 elsif p_action='archive' then
  if is_archived then return 'unchanged'; end if;
  if exists(select 1 from public.web_forms f where f.organization_id=p_org and f.campaign_id=p_campaign and f.is_active)
   or exists(select 1 from public.meta_page_connections f where f.organization_id=p_org and f.campaign_id=p_campaign and f.is_active)
   then return 'in_use'; end if;
  insert into private.workspace_campaign_archive values(p_org,p_campaign,(select auth.uid()),now());
  perform private.log_audit('organization',p_org,'campaign.archived','campaigns',p_campaign,c.name,null);
 elsif p_action='restore' then
  if not is_archived then return 'unchanged'; end if;
  delete from private.workspace_campaign_archive where organization_id=p_org and campaign_id=p_campaign;
  perform private.log_audit('organization',p_org,'campaign.restored','campaigns',p_campaign,c.name,null);
 elsif p_action='delete' then
  if private.campaign_in_use(p_org,p_campaign) then return 'in_use'; end if;
  delete from public.campaigns where organization_id=p_org and id=p_campaign;
 else perform private.fail('Invalid campaign action.');
 end if;
 return 'saved';
end; $$;

-- Owner, whether it can be deleted, and the latest changes. Field names only; values stay in the audit log.
create function public.workspace_campaign_details(p_org uuid,p_campaign uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare c public.campaigns%rowtype;
begin
 perform private.require_campaign_manager(p_org,false);
 select * into c from public.campaigns where organization_id=p_org and id=p_campaign;
 if not found then perform private.forbid(); end if;
 return jsonb_build_object('owner_id',c.owner_id,'in_use',private.campaign_in_use(p_org,p_campaign),
  'archived',exists(select 1 from private.workspace_campaign_archive a where a.organization_id=p_org and a.campaign_id=p_campaign),
  'history',coalesce((select jsonb_agg(jsonb_build_object('action',h.action,'actor_id',h.actor_id,'at',h.created_at,
    'fields',coalesce((select jsonb_agg(k order by k) from jsonb_object_keys(case when jsonb_typeof(h.changes)='object' then h.changes else '{}' end) k),'[]')) order by h.created_at desc,h.id desc)
   from (select l.id,l.action,l.actor_id,l.created_at,l.changes from public.audit_logs l where l.organization_id=p_org and l.entity_type='campaigns' and l.entity_id=p_campaign
    order by l.created_at desc,l.id desc limit 20) h),'[]'));
end; $$;

-- The pipeline a branch normally works in. It sets a starting choice and never limits access.
create table private.workspace_branch_pipelines(
 organization_id uuid not null, branch_id uuid not null, pipeline_id uuid not null,
 primary key(organization_id,branch_id),
 foreign key(organization_id,branch_id) references public.workspace_branches(organization_id,id) on delete cascade,
 foreign key(organization_id,pipeline_id) references public.pipelines(organization_id,id) on delete cascade
);
create index on private.workspace_branch_pipelines(organization_id,pipeline_id);
alter table private.workspace_branch_pipelines enable row level security;
revoke all on private.workspace_branch_pipelines from public,anon,authenticated,service_role;

create function public.workspace_branch_pipelines(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if private.has_full_workspace_membership(p_org) is not true or private.org_can_read(p_org) is not true
  or private.crm_allowed(p_org,'deals','deals.read',false) is not true then perform private.forbid(); end if;
 return jsonb_build_object(
  'mine',(select b.pipeline_id from public.organization_memberships m
   join private.workspace_branch_pipelines b on b.organization_id=m.organization_id and b.branch_id=m.branch_id
   join public.workspace_branches w on w.organization_id=b.organization_id and w.id=b.branch_id and w.archived_at is null
   join public.pipelines p on p.organization_id=b.organization_id and p.id=b.pipeline_id and p.archived_at is null
   where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active'),
  'branches',case when private.crm_allowed(p_org,'team','team.read',false) then coalesce((select jsonb_object_agg(b.branch_id,b.pipeline_id)
   from private.workspace_branch_pipelines b where b.organization_id=p_org),'{}') else '{}' end);
end; $$;
create function public.set_workspace_branch_pipeline(p_org uuid,p_branch uuid,p_pipeline uuid) returns void
language plpgsql security definer set search_path='' as $$
declare v_name text;
begin
 if private.has_full_workspace_membership(p_org) is not true or private.crm_allowed(p_org,'team','team.manage',true) is not true
  or private.crm_allowed(p_org,'pipelines','pipelines.manage',true) is not true then perform private.forbid(); end if;
 select w.name into v_name from public.workspace_branches w where w.organization_id=p_org and w.id=p_branch and w.archived_at is null for update;
 if not found then perform private.forbid(); end if;
 if p_pipeline is null then delete from private.workspace_branch_pipelines where organization_id=p_org and branch_id=p_branch;
 else
  perform 1 from public.pipelines p where p.organization_id=p_org and p.id=p_pipeline and p.archived_at is null for share;
  if not found then perform private.fail('Choose an available pipeline.'); end if;
  insert into private.workspace_branch_pipelines as b values(p_org,p_branch,p_pipeline)
   on conflict(organization_id,branch_id) do update set pipeline_id=excluded.pipeline_id where b.pipeline_id is distinct from excluded.pipeline_id;
 end if;
 if found then perform private.log_audit('organization',p_org,'workspace.branch_pipeline_changed','workspace_branches',p_branch,v_name,jsonb_build_object('pipeline_id',p_pipeline)); end if;
end; $$;

-- Up to six of the caller's own records that need attention, for the empty search box.
create function public.workspace_search_suggestions(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); today date;
begin
 if actor is null or private.org_can_read(p_org) is not true or private.has_full_workspace_membership(p_org) is not true then perform private.forbid(); end if;
 select (now() at time zone o.timezone)::date into today from public.organizations o where o.id=p_org;
 return coalesce((select jsonb_agg(jsonb_build_object('kind',s.kind,'id',s.id,'label',s.label,'reason',s.reason) order by s.rank,s.at,s.id) from (
  select x.*,private.workspace_bookmark_label(p_org,x.kind,x.id) label from (
   (select 1 rank,'activity' kind,a.id,a.due_at at,'overdue' reason from public.activities a
     where a.organization_id=p_org and a.owner_id=actor and a.deleted_at is null and a.status in ('open','in_progress') and a.due_at<now()
      and private.workspace_field_visible(p_org,'activity','due_at') order by a.due_at desc,a.id limit 2)
   union all
   (select 2,'deal',d.id,d.expected_close_date::timestamptz,case when d.expected_close_date<today then 'close_passed' else 'closing_soon' end from public.deals d
     where d.organization_id=p_org and d.owner_id=actor and d.deleted_at is null and d.status='open' and d.expected_close_date between today-30 and today+7
      and private.workspace_field_visible(p_org,'deal','expected_close_date') order by abs(d.expected_close_date-today),d.id limit 2)
   union all
   (select 3,'lead',l.id,l.created_at,'not_contacted' from public.leads l
     where l.organization_id=p_org and l.owner_id=actor and l.deleted_at is null and l.archived_at is null and l.converted_at is null and l.last_contacted_at is null
      and l.created_at>now()-interval '30 days' and private.workspace_field_visible(p_org,'lead','last_contacted_at') order by l.created_at,l.id limit 2)
  ) x) s where s.label is not null),'[]');
end; $$;

-- Subscription end dates for administrators, and published announcements for everyone they address.
create function public.emit_workspace_account_notices(p_limit integer) returns integer
language plpgsql security definer set search_path='' as $$
declare sent integer; more integer; cap integer:=greatest(1,least(500,coalesce(p_limit,100)));
begin
 with ending as (
  select s.organization_id org,s.id,s.status::text status,e.at,case when e.at<=now()+interval '1 day' then '1' else '7' end step,o.timezone
  from public.subscriptions s join public.organizations o on o.id=s.organization_id and o.status='active'
   cross join lateral (select case s.status when 'trialing' then s.trial_ends_at when 'grace' then s.grace_ends_at end at) e
  where s.status in ('trialing','grace') and e.at>now() and e.at<=now()+interval '7 days'
  union all
  select s.organization_id,s.id,'active',s.current_period_end,'30',o.timezone from public.subscriptions s join public.organizations o on o.id=s.organization_id and o.status='active'
  where s.status='active' and s.current_period_end>now()+interval '7 days' and s.current_period_end<=now()+interval '30 days'
   and s.current_period_end-s.current_period_start>interval '60 days'
 ), claimed as (
  insert into private.workspace_due_notices(organization_id,kind,subject_id,recipient_id,due_key)
  select e.org,'subscription_end',e.id,m.user_id,e.status||':'||e.at::date||':'||e.step from ending e
   join public.organization_memberships m on m.organization_id=e.org and m.status='active' and m.license_key='full'
   join public.organization_roles r on r.id=m.role_id and r.is_superuser
  where not exists(select 1 from private.workspace_due_notices d where (d.organization_id,d.kind,d.subject_id,d.recipient_id,d.due_key)=(e.org,'subscription_end',e.id,m.user_id,e.status||':'||e.at::date||':'||e.step))
  order by e.at limit cap on conflict do nothing returning organization_id,subject_id,recipient_id,due_key
 )
 insert into public.notifications(organization_id,user_id,type,title,link)
 select c.organization_id,c.recipient_id,'subscription.'||e.status||'_ending',
  case when p.locale='ar' then case e.status when 'trialing' then 'تنتهي الفترة التجريبية وتراخيصها في ' when 'grace' then 'تنتهي فترة السماح وتتوقف التراخيص في ' else 'ينتهي الاشتراك وتراخيصه في ' end
   else case e.status when 'trialing' then 'Your trial and its licenses end on ' when 'grace' then 'Your grace period ends and licenses stop on ' else 'Your subscription and its licenses end on ' end end
   ||to_char(e.at at time zone e.timezone,'YYYY-MM-DD'),'/app/settings/subscription'
 from claimed c join ending e on e.org=c.organization_id and e.id=c.subject_id left join public.profiles p on p.id=c.recipient_id;
 get diagnostics sent=row_count;
 if sent>=cap then return sent; end if;
 with claimed as (
  insert into private.workspace_due_notices(organization_id,kind,subject_id,recipient_id,due_key)
  select m.organization_id,'announcement',a.id,m.user_id,'published' from public.platform_announcements a
   join public.organizations o on o.status='active' and (a.audience='global' or (a.audience='organization' and a.organization_id=o.id))
   join public.organization_memberships m on m.organization_id=o.id and m.status='active' and m.license_key='full'
  where a.is_published and a.starts_at<=now() and a.starts_at>now()-interval '2 days' and (a.ends_at is null or a.ends_at>now())
   and not exists(select 1 from private.workspace_due_notices d where (d.organization_id,d.kind,d.subject_id,d.recipient_id,d.due_key)=(m.organization_id,'announcement',a.id,m.user_id,'published'))
  order by a.starts_at,a.id,m.organization_id,m.user_id limit cap-sent on conflict do nothing returning organization_id,subject_id,recipient_id
 )
 insert into public.notifications(organization_id,user_id,type,title,link)
 select c.organization_id,c.recipient_id,'announcement.published',left(a.title,160),'/app/help/updates' from claimed c join public.platform_announcements a on a.id=c.subject_id;
 get diagnostics more=row_count;
 return sent+more;
end; $$;

alter table private.workspace_notification_mutes drop constraint workspace_notification_mutes_category_check;
alter table private.workspace_notification_mutes add constraint workspace_notification_mutes_category_check
 check(category in ('quotations','tasks','leads','automation','mentions','assignments','meetings','deals','invitations','announcements'));
CREATE OR REPLACE FUNCTION private.skip_muted_notification()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v text:=case when new.type like 'quotation.%' then 'quotations' when new.type like 'task.%' then 'tasks' when new.type like 'lead.%' then 'leads'
 when new.type='automation' or new.type like 'automation.%' then 'automation' when new.type like 'mention.%' then 'mentions'
 when new.type like 'assignment.%' then 'assignments' when new.type like 'meeting.%' then 'meetings'
 when new.type like 'deal.%' then 'deals' when new.type like 'invitation.%' then 'invitations'
 when new.type like 'announcement.%' then 'announcements' end;
begin
 if v is not null and new.organization_id is not null and exists(select 1 from private.workspace_notification_mutes m
   where m.organization_id=new.organization_id and m.user_id=new.user_id and m.category=v) then return null; end if;
 return new;
end; $function$

;
CREATE OR REPLACE FUNCTION public.workspace_notification_choices(p_org uuid, p_muted text[] DEFAULT NULL::text[])
 RETURNS text[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=(select auth.uid());
begin
 if actor is null or private.has_full_workspace_membership(p_org) is not true or private.org_can_read(p_org) is not true then perform private.forbid(); end if;
 if p_muted is not null then
  if array_position(p_muted,null) is not null or not p_muted<@array['quotations','tasks','leads','automation','mentions','assignments','meetings','deals','invitations','announcements']
   then perform private.fail('Invalid notification choice.'); end if;
  delete from private.workspace_notification_mutes m where m.organization_id=p_org and m.user_id=actor and not m.category=any(p_muted);
  insert into private.workspace_notification_mutes select p_org,actor,c from (select distinct unnest(p_muted) c) x on conflict do nothing;
 end if;
 return array(select m.category from private.workspace_notification_mutes m where m.organization_id=p_org and m.user_id=actor order by 1);
end; $function$

;

revoke all on function private.campaign_in_use(uuid,uuid),private.guard_campaign_removal(),private.guard_archived_campaign_edit(),private.guard_archived_campaign_choice(),
 private.require_campaign_manager(uuid,boolean),public.workspace_archived_campaigns(uuid),public.workspace_change_campaign(uuid,uuid,text,uuid),
 public.workspace_campaign_details(uuid,uuid),public.workspace_branch_pipelines(uuid),public.set_workspace_branch_pipeline(uuid,uuid,uuid),
 public.workspace_search_suggestions(uuid),public.emit_workspace_account_notices(integer) from public,anon,authenticated,service_role;
grant execute on function public.workspace_archived_campaigns(uuid),public.workspace_change_campaign(uuid,uuid,text,uuid),
 public.workspace_campaign_details(uuid,uuid),public.workspace_branch_pipelines(uuid),public.set_workspace_branch_pipeline(uuid,uuid,uuid),
 public.workspace_search_suggestions(uuid) to authenticated;
grant execute on function public.emit_workspace_account_notices(integer) to service_role;
