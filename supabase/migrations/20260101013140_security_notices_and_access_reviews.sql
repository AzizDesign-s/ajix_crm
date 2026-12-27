-- In-app notices for access changes, and a periodic sign-off of who has access. A review never changes access itself.
create function private.notify_membership_security()
returns trigger language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); r public.organization_roles%rowtype; was_admin boolean:=false; v_name text;
begin
 if new.status<>'active' then return null; end if;
 select * into r from public.organization_roles x where x.id=new.role_id and x.organization_id=new.organization_id;
 if not found then return null; end if;
 if tg_op='UPDATE' then
  was_admin:=old.status='active' and exists(select 1 from public.organization_roles x where x.id=old.role_id and x.is_superuser);
  if old.role_id is distinct from new.role_id and new.user_id is distinct from actor and new.license_key='full' then
   insert into public.notifications(organization_id,user_id,type,title,link)
    values(new.organization_id,new.user_id,'security.role_changed','Your role is now '||left(r.name,100),'/app/security');
  end if;
 end if;
 if r.is_superuser and not was_admin then
  select nullif(btrim(p.full_name),'') into v_name from public.profiles p where p.id=new.user_id;
  insert into public.notifications(organization_id,user_id,type,title,link)
   select new.organization_id,m.user_id,'security.admin_added',coalesce(v_name,'A member')||' now has full administrator access','/app/security'
   from public.organization_memberships m join public.organization_roles x on x.id=m.role_id and x.is_superuser
   where m.organization_id=new.organization_id and m.status='active' and m.license_key='full'
    and m.user_id<>new.user_id and m.user_id is distinct from actor;
 end if;
 return null;
end; $$;
create trigger zz_notify_membership_security after insert or update of role_id,status on public.organization_memberships
 for each row execute function private.notify_membership_security();

create table private.workspace_access_reviews(
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id) on delete cascade,
 started_by uuid references auth.users(id) on delete set null, started_at timestamptz not null default now(),
 completed_by uuid references auth.users(id) on delete set null, completed_at timestamptz, next_review_on date,
 unique(organization_id,id), check((completed_at is null)=(next_review_on is null))
);
create unique index workspace_access_reviews_open_idx on private.workspace_access_reviews(organization_id) where completed_at is null;
create table private.workspace_access_review_items(
 id uuid primary key default gen_random_uuid(), organization_id uuid not null, review_id uuid not null,
 membership_id uuid not null, user_id uuid not null references auth.users(id) on delete cascade, role_name text not null,
 decision text check(decision in ('keep','change')), decided_by uuid references auth.users(id) on delete set null, decided_at timestamptz,
 unique(organization_id,id), unique(review_id,membership_id),
 foreign key(organization_id,review_id) references private.workspace_access_reviews(organization_id,id) on delete cascade,
 check((decision is null)=(decided_at is null))
);
alter table private.workspace_access_reviews enable row level security;
alter table private.workspace_access_review_items enable row level security;
revoke all on private.workspace_access_reviews,private.workspace_access_review_items from public,anon,authenticated,service_role;

create function public.workspace_access_review(p_org uuid,p_operation text default 'read',p_review uuid default null,p_membership uuid default null,p_decision text default null,p_days integer default null)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); v private.workspace_access_reviews%rowtype; item private.workspace_access_review_items%rowtype;
begin
 perform private.workspace_restricted_inviter_proof(p_org,false);
 if p_operation is null or p_operation not in ('read','start','decide','complete') then perform private.fail('Invalid access review.'); end if;
 if p_operation<>'read' then
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
  perform private.workspace_restricted_inviter_proof(p_org,true);
 end if;
 select * into v from private.workspace_access_reviews x where x.organization_id=p_org and x.completed_at is null;
 if p_operation='start' then
  if v.id is not null then perform private.fail('An access review is already open.'); end if;
  insert into private.workspace_access_reviews(organization_id,started_by) values(p_org,actor) returning * into v;
  insert into private.workspace_access_review_items(organization_id,review_id,membership_id,user_id,role_name)
   select p_org,v.id,m.id,m.user_id,r.name from public.organization_memberships m join public.organization_roles r on r.id=m.role_id
   where m.organization_id=p_org and m.status='active';
  perform private.log_audit('organization',p_org,'workspace.access_review.create','workspace_access_reviews',v.id);
 elsif p_operation in ('decide','complete') then
  if v.id is null or v.id is distinct from p_review then raise exception 'Access review changed; refresh' using errcode='40001'; end if;
  if p_operation='decide' then
   if p_decision is null or p_decision not in ('keep','change') then perform private.fail('Invalid access review.'); end if;
   select * into item from private.workspace_access_review_items i where i.review_id=v.id and i.membership_id=p_membership for update;
   if not found then perform private.forbid(); end if;
   if item.user_id=actor and exists(select 1 from public.organization_memberships m join public.organization_roles r on r.id=m.role_id
     where m.organization_id=p_org and m.status='active' and m.license_key='full' and r.is_superuser and m.user_id<>actor)
    then perform private.fail('Another administrator must review your access.'); end if;
   update private.workspace_access_review_items set decision=p_decision,decided_by=actor,decided_at=now() where id=item.id;
   perform private.log_audit('organization',p_org,'workspace.access_review.update','workspace_access_reviews',v.id,null,
    jsonb_build_object('membership_id',p_membership,'decision',p_decision));
  else
   if p_days is null or p_days not in (30,90,180,365) then perform private.fail('Invalid access review.'); end if;
   if exists(select 1 from private.workspace_access_review_items i join public.organization_memberships m on m.id=i.membership_id
     where i.review_id=v.id and i.decision is null and m.status='active') then perform private.fail('Review every active member first.'); end if;
   update private.workspace_access_reviews set completed_by=actor,completed_at=now(),next_review_on=current_date+p_days where id=v.id;
   perform private.log_audit('organization',p_org,'workspace.access_review.updated','workspace_access_reviews',v.id,'Access review completed');
   v:=null;
  end if;
 end if;
 return jsonb_build_object(
  'open',case when v.id is not null then jsonb_build_object('id',v.id,'started_at',v.started_at,'items',(
    select coalesce(jsonb_agg(jsonb_build_object('membership',i.membership_id,'name',coalesce(nullif(btrim(p.full_name),''),'–'),
      'role',i.role_name,'current_role',r.name,'active',coalesce(m.status='active',false),'decision',i.decision,
      'decided_by',nullif(btrim(d.full_name),''),'mine',i.user_id=actor) order by p.full_name,i.id),'[]'::jsonb)
    from private.workspace_access_review_items i left join public.organization_memberships m on m.id=i.membership_id and m.organization_id=p_org
     left join public.organization_roles r on r.id=m.role_id left join public.profiles p on p.id=i.user_id left join public.profiles d on d.id=i.decided_by
    where i.review_id=v.id)) end,
  'history',(select coalesce(jsonb_agg(jsonb_build_object('completed_at',h.completed_at,'by',nullif(btrim(p.full_name),''),'next_review_on',h.next_review_on,
     'kept',(select count(*) from private.workspace_access_review_items i where i.review_id=h.id and i.decision='keep'),
     'changed',(select count(*) from private.workspace_access_review_items i where i.review_id=h.id and i.decision='change')) order by h.completed_at desc),'[]'::jsonb)
    from (select * from private.workspace_access_reviews x where x.organization_id=p_org and x.completed_at is not null order by x.completed_at desc limit 5) h
    left join public.profiles p on p.id=h.completed_by));
end; $$;
revoke all on function private.notify_membership_security(),public.workspace_access_review(uuid,text,uuid,uuid,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.workspace_access_review(uuid,text,uuid,uuid,text,integer) to authenticated;
