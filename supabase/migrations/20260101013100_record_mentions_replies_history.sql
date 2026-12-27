-- Mentions, one-level replies and edit history for record notes and activity comments.
-- Everything stays private; access always follows the parent record.
alter table private.workspace_activity_comments add column parent_id uuid references private.workspace_activity_comments(id) on delete cascade;
create index workspace_activity_comments_parent_idx on private.workspace_activity_comments(parent_id) where parent_id is not null;

create table private.workspace_mentions(
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id) on delete cascade,
 note_id uuid references public.notes(id) on delete cascade,
 comment_id uuid references private.workspace_activity_comments(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 mentioned_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 unique(organization_id,id), check(num_nonnulls(note_id,comment_id)=1)
);
create unique index workspace_mentions_note_idx on private.workspace_mentions(note_id,user_id) where note_id is not null;
create unique index workspace_mentions_comment_idx on private.workspace_mentions(comment_id,user_id) where comment_id is not null;
create table private.workspace_text_versions(
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id) on delete cascade,
 note_id uuid references public.notes(id) on delete cascade,
 comment_id uuid references private.workspace_activity_comments(id) on delete cascade,
 body text not null, replaced_at timestamptz not null default clock_timestamp(),
 unique(organization_id,id), check(num_nonnulls(note_id,comment_id)=1)
);
create index workspace_text_versions_note_idx on private.workspace_text_versions(note_id,replaced_at desc) where note_id is not null;
create index workspace_text_versions_comment_idx on private.workspace_text_versions(comment_id,replaced_at desc) where comment_id is not null;
alter table private.workspace_mentions enable row level security;
alter table private.workspace_text_versions enable row level security;
revoke all on private.workspace_mentions,private.workspace_text_versions from public,anon,authenticated,service_role;

create function private.keep_text_version()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.body is distinct from old.body then
  if tg_argv[0]='note' then insert into private.workspace_text_versions(organization_id,note_id,body) values(old.organization_id,old.id,old.body);
  else insert into private.workspace_text_versions(organization_id,comment_id,body) values(old.organization_id,old.id,old.body); end if;
 end if;
 return null;
end; $$;
create trigger zz_keep_text_version after update of body on public.notes for each row execute function private.keep_text_version('note');
create trigger zz_keep_text_version after update of body on private.workspace_activity_comments for each row execute function private.keep_text_version('comment');

create function private.collaboration_access(p_org uuid,p_entity text,p_record uuid,p_write boolean)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare v_owner uuid;
begin
 if p_entity is distinct from 'activity' then return private.workspace_record_note_scope(p_org,p_entity,p_record,p_write) is true; end if;
 if private.has_full_workspace_membership(p_org) is not true then return false; end if;
 select a.owner_id into v_owner from public.activities a where a.organization_id=p_org and a.id=p_record and a.deleted_at is null;
 return found and private.crm_can(p_org,'activities','activities.read',v_owner,false) is true
  and (not p_write or private.crm_can(p_org,'activities','activities.update',v_owner,true) is true);
end; $$;

-- Asks the ordinary access rules as another member, so a mention can never reach someone who cannot open the record.
create function private.member_can_open_record(p_org uuid,p_user uuid,p_entity text,p_record uuid)
returns boolean language plpgsql volatile security definer set search_path='' as $$
declare saved text:=coalesce(current_setting('request.jwt.claims',true),''); saved_sub text:=coalesce(current_setting('request.jwt.claim.sub',true),''); allowed boolean;
begin
 perform set_config('request.jwt.claim.sub','',true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',p_user,'role','authenticated','aal','aal2')::text,true);
 allowed:=auth.uid()=p_user and private.collaboration_access(p_org,p_entity,p_record,false);
 perform set_config('request.jwt.claims',saved,true);
 perform set_config('request.jwt.claim.sub',saved_sub,true);
 return coalesce(allowed,false);
end; $$;

create function private.collaboration_source(p_org uuid,p_entity text,p_record uuid,p_source uuid,p_author uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select case when p_entity='activity' then exists(select 1 from private.workspace_activity_comments c where c.organization_id=p_org
   and c.activity_id=p_record and c.id=p_source and c.deleted_at is null and (p_author is null or c.author_id=p_author))
  else exists(select 1 from public.notes n where n.organization_id=p_org and n.id=p_source and n.deleted_at is null and (p_author is null or n.owner_id=p_author)
   and case p_entity when 'lead' then n.lead_id when 'contact' then n.contact_id when 'company' then n.company_id
    when 'deal' then n.deal_id when 'quotation' then n.quotation_id end=p_record) end
$$;

create function private.collaboration_link(p_entity text,p_record uuid)
returns text language sql immutable set search_path='' as $$
 select '/app/'||case p_entity when 'lead' then 'leads' when 'contact' then 'contacts' when 'company' then 'companies'
  when 'deal' then 'deals' when 'quotation' then 'quotations' when 'activity' then 'activities' end||'/'||p_record::text
$$;

create function public.workspace_collaboration(p_org uuid,p_entity text,p_record uuid)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); people jsonb:='[]'; person record;
begin
 if actor is null or private.collaboration_access(p_org,p_entity,p_record,false) is not true then perform private.forbid(); end if;
 if private.collaboration_access(p_org,p_entity,p_record,true) then
  for person in select m.user_id,coalesce(nullif(btrim(p.full_name),''),'–') name from public.organization_memberships m
    left join public.profiles p on p.id=m.user_id where m.organization_id=p_org and m.status='active' and m.license_key='full'
     and m.user_id<>actor order by 2,1 limit 200 loop
   if private.member_can_open_record(p_org,person.user_id,p_entity,p_record) then
    people:=people||jsonb_build_object('id',person.user_id,'name',person.name); end if;
  end loop;
 end if;
 return jsonb_build_object('candidates',people,'items',(
  with items as (
   select n.id,null::uuid parent from public.notes n where p_entity<>'activity' and n.organization_id=p_org and n.deleted_at is null
    and case p_entity when 'lead' then n.lead_id when 'contact' then n.contact_id when 'company' then n.company_id
     when 'deal' then n.deal_id when 'quotation' then n.quotation_id end=p_record
   union all select c.id,c.parent_id from private.workspace_activity_comments c where p_entity='activity' and c.organization_id=p_org
    and c.activity_id=p_record and c.deleted_at is null)
  select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'parent',i.parent,
   'mentions',(select coalesce(jsonb_agg(coalesce(nullif(btrim(p.full_name),''),'–') order by x.created_at,x.id),'[]'::jsonb)
     from private.workspace_mentions x left join public.profiles p on p.id=x.user_id where i.id in (x.note_id,x.comment_id)),
   'versions',(select count(*) from private.workspace_text_versions v where i.id in (v.note_id,v.comment_id)))),'[]'::jsonb) from items i));
end; $$;

create function public.workspace_add_mentions(p_org uuid,p_entity text,p_record uuid,p_source uuid,p_users uuid[])
returns integer language plpgsql volatile security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); person uuid; added integer:=0; v_name text; v_kind text:=case when p_entity='activity' then 'comment' else 'note' end;
begin
 if actor is null or private.collaboration_access(p_org,p_entity,p_record,true) is not true
  or private.collaboration_source(p_org,p_entity,p_record,p_source,actor) is not true then perform private.forbid(); end if;
 if p_users is null or cardinality(p_users) not between 1 and 10 or array_position(p_users,null) is not null then perform private.fail('Choose up to 10 people.'); end if;
 select coalesce(nullif(btrim(p.full_name),''),'A colleague') into v_name from public.profiles p where p.id=actor;
 for person in select distinct u from unnest(p_users) u loop
  if person=actor or not exists(select 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=person and m.status='active' and m.license_key='full')
   or private.member_can_open_record(p_org,person,p_entity,p_record) is not true then perform private.forbid(); end if;
  insert into private.workspace_mentions(organization_id,note_id,comment_id,user_id,mentioned_by)
   values(p_org,case when v_kind='note' then p_source end,case when v_kind='comment' then p_source end,person,actor) on conflict do nothing;
  if found then
   added:=added+1;
   -- No note text: opening the record applies the reader's own access.
   insert into public.notifications(organization_id,user_id,type,title,link)
    values(p_org,person,'mention.'||v_kind,coalesce(v_name,'A colleague')||' mentioned you in a '||v_kind,private.collaboration_link(p_entity,p_record));
  end if;
 end loop;
 if added>0 then perform private.log_audit('organization',p_org,'workspace.mention.add',case when v_kind='note' then 'notes' else 'activity_comment' end,
  p_source,null,jsonb_build_object('count',added,'record_entity',p_entity,'record_id',p_record)); end if;
 return added;
end; $$;

create function public.workspace_text_versions(p_org uuid,p_entity text,p_record uuid,p_source uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if (select auth.uid()) is null or private.collaboration_access(p_org,p_entity,p_record,false) is not true
  or private.collaboration_source(p_org,p_entity,p_record,p_source,null) is not true then perform private.forbid(); end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('body',v.body,'replaced_at',v.replaced_at) order by v.replaced_at desc,v.id),'[]'::jsonb)
  from (select * from private.workspace_text_versions x where x.organization_id=p_org and p_source in (x.note_id,x.comment_id)
   order by x.replaced_at desc,x.id limit 20) v);
end; $$;

create function public.workspace_reply_to_comment(p_org uuid,p_activity uuid,p_parent uuid,p_comment uuid,p_body text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); target private.workspace_activity_comments%rowtype; result jsonb; v_name text; fresh boolean;
begin
 if actor is null or private.collaboration_access(p_org,'activity',p_activity,true) is not true then perform private.forbid(); end if;
 select * into target from private.workspace_activity_comments c where c.organization_id=p_org and c.activity_id=p_activity and c.id=p_parent
  and c.deleted_at is null and c.parent_id is null for share;
 if not found or p_parent=p_comment then perform private.forbid(); end if;
 fresh:=not exists(select 1 from private.workspace_activity_comments c where c.id=p_comment);
 result:=public.workspace_activity_comments(p_org,p_activity,'add',p_comment,p_body,null);
 if fresh then
  update private.workspace_activity_comments set parent_id=p_parent where id=p_comment and organization_id=p_org and author_id=actor;
  if target.author_id is not null and target.author_id<>actor and exists(select 1 from public.organization_memberships m where m.organization_id=p_org
    and m.user_id=target.author_id and m.status='active' and m.license_key='full')
   and private.member_can_open_record(p_org,target.author_id,'activity',p_activity) then
   select nullif(btrim(p.full_name),'') into v_name from public.profiles p where p.id=actor;
   insert into public.notifications(organization_id,user_id,type,title,link)
    values(p_org,target.author_id,'mention.reply',coalesce(v_name,'A colleague')||' replied to your comment',private.collaboration_link('activity',p_activity));
  end if;
 end if;
 return result;
end; $$;
revoke all on function private.keep_text_version(),private.collaboration_access(uuid,text,uuid,boolean),private.member_can_open_record(uuid,uuid,text,uuid),
 private.collaboration_source(uuid,text,uuid,uuid,uuid),private.collaboration_link(text,uuid),public.workspace_collaboration(uuid,text,uuid),
 public.workspace_add_mentions(uuid,text,uuid,uuid,uuid[]),public.workspace_text_versions(uuid,text,uuid,uuid),
 public.workspace_reply_to_comment(uuid,uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_collaboration(uuid,text,uuid),public.workspace_add_mentions(uuid,text,uuid,uuid,uuid[]),
 public.workspace_text_versions(uuid,text,uuid,uuid),public.workspace_reply_to_comment(uuid,uuid,uuid,uuid,text) to authenticated;
