-- Every historic and future draft is internal until an editor explicitly changes its audience.
alter table private.platform_help_articles add column audience text not null default 'internal'
  check(audience in ('internal','workspace')),
  add column review_generation bigint not null default 0;

create function private.bump_help_review_generation() returns trigger
language plpgsql set search_path='' as $generation$
begin
  new.review_generation:=old.review_generation+1;
  return new;
end;
$generation$;
create trigger bump_help_review_generation before update on private.platform_help_articles
  for each row execute function private.bump_help_review_generation();
revoke all on function private.bump_help_review_generation() from public,anon,authenticated,service_role;
create index help_workspace_published on private.platform_help_articles(published_at desc,id)
  where audience='workspace' and published_at is not null and archived_at is null and review_state='approved';

create function public.platform_help_set_audience(p_id uuid,p_audience text,p_confirm boolean)
returns text language plpgsql security definer set search_path='' as $$
declare a private.platform_help_articles%rowtype; v_actor uuid:=(select auth.uid());
begin
  if v_actor is null or coalesce((select auth.jwt())->>'aal','')<>'aal2'
    or not private.has_platform_permission('settings.manage') then perform private.forbid(); end if;
  if p_confirm is distinct from true or p_audience is null or p_audience not in ('internal','workspace')
    then raise exception 'Explicit audience confirmation required' using errcode='22023'; end if;
  select * into a from private.platform_help_articles where id=p_id and published_at is null for update;
  if not found then return 'unavailable'; end if;
  if a.audience=p_audience then return 'unchanged'; end if;
  update private.platform_help_articles set audience=p_audience,review_state='draft',last_editor=v_actor,
    submitted_by=null,reviewed_by=null where id=a.id;
  perform private.log_audit('platform',null,'help.article.audience_changed','help_article',a.id,null,
    jsonb_build_object('previous',a.audience,'audience',p_audience));
  return 'updated';
end;
$$;

create or replace function public.platform_help_listing() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare editor boolean;
begin
  if not private.is_platform_user() then perform private.forbid(); end if;
  editor:=private.has_platform_permission('settings.manage') and coalesce((select auth.jwt())->>'aal','')='aal2';
  return coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at desc,a.id) from (
    select id,title_en,title_ar,body_en,body_ar,created_at,published_at,archived_at,revises_id,review_state,audience,review_generation,
      case when editor then (submitted_by is distinct from (select auth.uid()) and last_editor is distinct from (select auth.uid())) else false end as may_review
    from private.platform_help_articles where (published_at is not null and archived_at is null) or editor
    order by created_at desc,id limit 50
  ) a),'[]'::jsonb);
end;
$$;

-- Version inheritance is intentional rather than accidentally retiring a customer article with an internal replacement.
create or replace function public.platform_help_lifecycle(p_id uuid,p_intent text,p_confirm boolean)
returns void language plpgsql security definer set search_path='' as $$
declare source private.platform_help_articles%rowtype; changed uuid;
begin
  if not private.has_platform_permission('settings.manage') or coalesce((select auth.jwt())->>'aal','')<>'aal2' then perform private.forbid(); end if;
  if p_confirm is distinct from true or p_intent is null or p_intent not in ('archive','revise')
    then raise exception 'Confirmation required' using errcode='22023'; end if;
  select * into source from private.platform_help_articles where id=p_id and published_at is not null for update;
  if not found then raise exception 'Published version unavailable' using errcode='22023'; end if;
  if p_intent='archive' then
    if source.archived_at is not null then raise exception 'Already archived' using errcode='22023'; end if;
    update private.platform_help_articles set archived_at=statement_timestamp() where id=p_id returning id into changed;
  else
    insert into private.platform_help_articles(title_en,title_ar,body_en,body_ar,revises_id,last_editor,audience)
      values(source.title_en,source.title_ar,source.body_en,source.body_ar,p_id,(select auth.uid()),source.audience)
      on conflict(revises_id) where revises_id is not null do nothing returning id into changed;
    if changed is null then raise exception 'Revision already exists' using errcode='22023'; end if;
  end if;
  perform private.log_audit('platform',null,'help.article.'||p_intent,'help_article',changed,null,null);
end;
$$;

create function public.workspace_published_help(p_org uuid,p_locale text,p_article uuid default null,p_page integer default 1)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_article jsonb; v_skip integer;
begin
  if (select auth.uid()) is null or coalesce(private.org_access_level(p_org),'none') not in ('read','write') then perform private.forbid(); end if;
  if p_locale is null or p_locale not in ('en','ar') or p_page is null or p_page not between 1 and 10000
    then raise exception 'Invalid workspace Help query' using errcode='22023'; end if;
  v_skip:=(p_page-1)*30;
  if p_article is not null then
    select jsonb_build_object('id',id,'title',case when p_locale='ar' then title_ar else title_en end,
      'body',case when p_locale='ar' then body_ar else body_en end,'published_at',published_at)
    into v_article from private.platform_help_articles where id=p_article and audience='workspace'
      and archived_at is null and review_state='approved' and published_at<=statement_timestamp();
  end if;
  return jsonb_build_object('article',v_article,'titles',coalesce((select jsonb_agg(to_jsonb(q) order by q.published_at desc,q.id)
    from (select id,case when p_locale='ar' then title_ar else title_en end as title,published_at
      from private.platform_help_articles where audience='workspace' and archived_at is null
        and review_state='approved' and published_at<=statement_timestamp()
      order by published_at desc,id limit 31 offset v_skip) q),'[]'::jsonb));
end;
$$;
revoke all on function public.platform_help_set_audience(uuid,text,boolean),
  public.workspace_published_help(uuid,text,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.platform_help_set_audience(uuid,text,boolean),
  public.workspace_published_help(uuid,text,uuid,integer) to authenticated;

-- A separate explicit customer publication RPC prevents an old staff-only UI from publishing to customers.
create function public.publish_workspace_help_version(p_id uuid,p_confirm boolean,p_generation bigint)
returns text language plpgsql security definer set search_path='' as $$
declare a private.platform_help_articles%rowtype; v_actor uuid:=(select auth.uid());
begin
  if v_actor is null or coalesce((select auth.jwt())->>'aal','')<>'aal2'
    or not private.has_platform_permission('settings.manage') then perform private.forbid(); end if;
  if p_confirm is distinct from true then raise exception 'Customer publication confirmation required' using errcode='22023'; end if;
  update private.platform_help_articles set published_at=statement_timestamp()
    where id=p_id and published_at is null and audience='workspace' and review_state='approved' and review_generation=p_generation
      and reviewed_by is not null and reviewed_by is distinct from submitted_by and reviewed_by is distinct from last_editor
    returning * into a;
  if not found then return 'unavailable'; end if;
  if a.revises_id is not null then
    update private.platform_help_articles set archived_at=statement_timestamp()
      where id=a.revises_id and published_at is not null and archived_at is null;
    if found then perform private.log_audit('platform',null,'help.article.supersede','help_article',a.revises_id,null,null); end if;
  end if;
  perform private.log_audit('platform',null,'help.article.publish','help_article',a.id,null,jsonb_build_object('audience','workspace'));
  return 'published';
end;
$$;
revoke all on function public.publish_workspace_help_version(uuid,boolean,bigint) from public,anon,authenticated,service_role;
grant execute on function public.publish_workspace_help_version(uuid,boolean,bigint) to authenticated;

create or replace function public.platform_help_edit(p_id uuid, p_title_en text, p_title_ar text, p_body_en text, p_body_ar text, p_publish boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare changed uuid; predecessor uuid;
begin
 if not private.has_platform_permission('settings.manage') or coalesce(auth.jwt()->>'aal','') <> 'aal2' then perform private.forbid(); end if;
 if p_publish is true then
   update private.platform_help_articles set published_at=statement_timestamp() where id=p_id and published_at is null and review_state='approved' and audience='internal' returning id,revises_id into changed,predecessor;
   if predecessor is not null then
     update private.platform_help_articles set archived_at=statement_timestamp()
     where id=predecessor and published_at is not null and archived_at is null;
     if found then
       insert into public.audit_logs(scope,actor_id,actor_type,action,entity_type,entity_id)
       values('platform',auth.uid(),'platform','help.article.supersede','help_article',predecessor);
     end if;
   end if;
 elsif p_id is null then
   insert into private.platform_help_articles(title_en,title_ar,body_en,body_ar,last_editor)
   values(btrim(p_title_en),btrim(p_title_ar),btrim(p_body_en),btrim(p_body_ar),auth.uid()) returning id into changed;
 else
   update private.platform_help_articles set title_en=btrim(p_title_en),title_ar=btrim(p_title_ar),
    body_en=btrim(p_body_en),body_ar=btrim(p_body_ar),last_editor=auth.uid(),review_state='draft',submitted_by=null,reviewed_by=null where id=p_id and published_at is null returning id into changed;
 end if;
 if changed is null then raise exception 'Draft unavailable' using errcode='22023'; end if;
 insert into public.audit_logs(scope,actor_id,actor_type,action,entity_type,entity_id)
 values('platform',auth.uid(),'platform',case when p_publish is true then 'help.article.publish' else 'help.draft.save' end,'help_article',changed);
end;
$$;

create or replace function public.platform_help_review(p_id uuid,p_intent text,p_confirm boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare article private.platform_help_articles%rowtype; actor uuid := auth.uid();
begin
 if not private.has_platform_permission('settings.manage') or coalesce(auth.jwt()->>'aal','') <> 'aal2' then perform private.forbid(); end if;
 if p_confirm is distinct from true then raise exception 'Confirmation required' using errcode='22023'; end if;
 select * into article from private.platform_help_articles where id=p_id and published_at is null and (audience='internal' or p_intent='submit') for update;
 if not found then raise exception 'Draft unavailable' using errcode='22023'; end if;
 if p_intent='submit' and article.review_state in ('draft','changes_requested') then
   update private.platform_help_articles set review_state='submitted',submitted_by=actor,reviewed_by=null where id=p_id;
 elsif p_intent in ('approve','request_changes') and article.review_state='submitted' then
   if actor is not distinct from article.submitted_by or actor is not distinct from article.last_editor then perform private.forbid(); end if;
   update private.platform_help_articles set review_state=case when p_intent='approve' then 'approved' else 'changes_requested' end,
    reviewed_by=actor where id=p_id;
 else
   raise exception 'Invalid review transition' using errcode='22023';
 end if;
 insert into public.audit_logs(scope,actor_id,actor_type,action,entity_type,entity_id)
 values('platform',actor,'platform','help.review.'||p_intent,'help_article',p_id);
end;
$$;
create function public.review_workspace_help_version(p_id uuid,p_intent text,p_confirm boolean,p_generation bigint)
returns text language plpgsql security definer set search_path='' as $customer_review$
declare a private.platform_help_articles%rowtype; v_actor uuid:=(select auth.uid());
begin
  if v_actor is null or coalesce((select auth.jwt())->>'aal','')<>'aal2'
    or not private.has_platform_permission('settings.manage') then perform private.forbid(); end if;
  if p_confirm is distinct from true or p_intent is null or p_intent not in ('approve','request_changes')
    then raise exception 'Review confirmation required' using errcode='22023'; end if;
  select * into a from private.platform_help_articles where id=p_id and audience='workspace'
    and published_at is null and review_state='submitted' for update;
  if not found or a.review_generation is distinct from p_generation then return 'stale'; end if;
  if v_actor is not distinct from a.submitted_by or v_actor is not distinct from a.last_editor then perform private.forbid(); end if;
  update private.platform_help_articles set review_state=case when p_intent='approve' then 'approved' else 'changes_requested' end,
    reviewed_by=v_actor where id=a.id;
  perform private.log_audit('platform',null,'help.review.'||p_intent,'help_article',a.id,null,jsonb_build_object('audience','workspace'));
  return 'updated';
end;
$customer_review$;
revoke all on function public.review_workspace_help_version(uuid,text,boolean,bigint) from public,anon,authenticated,service_role;
grant execute on function public.review_workspace_help_version(uuid,text,boolean,bigint) to authenticated;
