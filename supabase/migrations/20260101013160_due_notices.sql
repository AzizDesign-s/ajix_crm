-- Reminders for waiting approvals, due access reviews and expiring integration credentials. In-app only.
create table private.workspace_approval_timing(
 organization_id uuid primary key references public.organizations(id) on delete cascade,
 remind_hours integer not null default 24 check(remind_hours between 1 and 720),
 deadline_hours integer check(deadline_hours between 1 and 2160)
);
create table private.workspace_due_notices(
 organization_id uuid not null references public.organizations(id) on delete cascade,
 kind text not null, subject_id uuid not null, recipient_id uuid not null references auth.users(id) on delete cascade,
 due_key text not null, sent_at timestamptz not null default now(), primary key(organization_id,kind,subject_id,recipient_id,due_key)
);
alter table private.workspace_approval_timing enable row level security;
alter table private.workspace_due_notices enable row level security;
revoke all on private.workspace_approval_timing,private.workspace_due_notices from public,anon,authenticated,service_role;

create function public.workspace_approval_timing(p_org uuid,p_save boolean default false,p_remind integer default null,p_deadline integer default null)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare t private.workspace_approval_timing%rowtype;
begin
 if (select auth.uid()) is null or private.has_full_workspace_membership(p_org) is not true
  or private.crm_allowed(p_org,'quotations','quotations.read',false) is not true then perform private.forbid(); end if;
 if p_save then
  if private.crm_allowed(p_org,'settings','settings.manage',true) is not true then perform private.forbid(); end if;
  if p_remind is null or p_remind not between 1 and 720 or (p_deadline is not null and p_deadline not between 1 and 2160) then perform private.fail('Enter valid approval times.'); end if;
  insert into private.workspace_approval_timing values(p_org,p_remind,p_deadline)
   on conflict(organization_id) do update set remind_hours=excluded.remind_hours,deadline_hours=excluded.deadline_hours;
  perform private.log_audit('organization',p_org,'workspace.approval_timing.updated','organization_settings',p_org,null,jsonb_build_object('remind_hours',p_remind,'deadline_hours',p_deadline));
 end if;
 select * into t from private.workspace_approval_timing x where x.organization_id=p_org;
 return jsonb_build_object('remind_hours',coalesce(t.remind_hours,24),'deadline_hours',t.deadline_hours);
end; $$;

create function private.member_can_approve(p_org uuid,p_user uuid,p_owner uuid)
returns boolean language plpgsql volatile security definer set search_path='' as $$
declare saved text:=coalesce(current_setting('request.jwt.claims',true),''); saved_sub text:=coalesce(current_setting('request.jwt.claim.sub',true),''); allowed boolean;
begin
 perform set_config('request.jwt.claim.sub','',true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',p_user,'role','authenticated','aal','aal2')::text,true);
 allowed:=auth.uid()=p_user and private.crm_can(p_org,'quotations','quotations.approve',p_owner,true);
 perform set_config('request.jwt.claims',saved,true);
 perform set_config('request.jwt.claim.sub',saved_sub,true);
 return coalesce(allowed,false);
end; $$;

create function public.emit_workspace_due_notices(p_limit integer default 100)
returns integer language plpgsql security definer set search_path='' as $$
declare x record; sent integer:=0; cap integer:=greatest(1,least(500,coalesce(p_limit,100)));
begin
 for x in
  select a.organization_id org,'approval' kind,a.id subject,m.user_id recipient,
   least(5,floor(extract(epoch from now()-a.requested_at)/3600/coalesce(t.remind_hours,24)))::text due_key,
   q.owner_id owner,'quotation.approval_reminder' type,'Approval still waiting: '||q.quote_number title,'/app/approvals' link
  from public.quotation_approvals a join public.organizations o on o.id=a.organization_id and o.status='active'
   join public.quotations q on q.organization_id=a.organization_id and q.id=a.quotation_id and q.deleted_at is null and q.internal_status='pending_approval' and q.current_version_id=a.version_id
   join public.quotation_versions v on v.organization_id=a.organization_id and v.id=a.version_id
   join public.organization_memberships m on m.organization_id=a.organization_id and m.status='active' and m.license_key='full'
    and m.user_id is distinct from a.requested_by and m.user_id is distinct from q.owner_id and m.user_id is distinct from v.created_by and m.user_id is distinct from v.submitted_by
   left join private.workspace_approval_timing t on t.organization_id=a.organization_id
  where a.decision='pending' and a.requested_at<=now()-make_interval(hours=>coalesce(t.remind_hours,24))
  union all
  select r.organization_id,'access_review',r.id,m.user_id,r.next_review_on::text,null,'security.access_review_due','Access review is due','/app/security'
  from (select distinct on(organization_id) * from private.workspace_access_reviews order by organization_id,started_at desc) r
   join public.organizations o on o.id=r.organization_id and o.status='active'
   join public.organization_memberships m on m.organization_id=r.organization_id and m.status='active' and m.license_key='full'
   join public.organization_roles g on g.id=m.role_id and g.is_superuser
  where r.completed_at is not null and r.next_review_on<=current_date
  union all
  select c.organization_id,'credential',c.id,m.user_id,c.credential_expires_on::text,null,'security.credential_expiring',
   left(coalesce(c.page_name,'Integration'),100)||': access expires on '||c.credential_expires_on,'/app/settings/integrations'
  from public.meta_page_connections c join public.organizations o on o.id=c.organization_id and o.status='active'
   join public.organization_memberships m on m.organization_id=c.organization_id and m.status='active' and m.license_key='full'
   join public.organization_roles g on g.id=m.role_id and g.is_superuser
  where c.is_active and c.credential_expires_on<=current_date+14
 loop
  exit when sent>=cap;
  continue when exists(select 1 from private.workspace_due_notices d where (d.organization_id,d.kind,d.subject_id,d.recipient_id,d.due_key)=(x.org,x.kind,x.subject,x.recipient,x.due_key));
  continue when x.kind='approval' and private.member_can_approve(x.org,x.recipient,x.owner) is not true;
  insert into private.workspace_due_notices(organization_id,kind,subject_id,recipient_id,due_key) values(x.org,x.kind,x.subject,x.recipient,x.due_key) on conflict do nothing;
  if found then insert into public.notifications(organization_id,user_id,type,title,link) values(x.org,x.recipient,x.type,x.title,x.link); sent:=sent+1; end if;
 end loop;
 return sent;
end; $$;
revoke all on function public.workspace_approval_timing(uuid,boolean,integer,integer),private.member_can_approve(uuid,uuid,uuid),public.emit_workspace_due_notices(integer) from public,anon,authenticated,service_role;
grant execute on function public.workspace_approval_timing(uuid,boolean,integer,integer) to authenticated;
grant execute on function public.emit_workspace_due_notices(integer) to service_role;
