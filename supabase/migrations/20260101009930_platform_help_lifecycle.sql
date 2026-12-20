alter table private.platform_help_articles
  add column archived_at timestamptz,
  add column revises_id uuid references private.platform_help_articles(id),
  add constraint help_archive_requires_publication check (archived_at is null or published_at is not null);
create unique index help_one_revision_per_article on private.platform_help_articles(revises_id) where revises_id is not null;
create or replace function public.platform_help_listing() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare editor boolean;
begin
 if not private.is_platform_user() then perform private.forbid(); end if;
 editor := private.has_platform_permission('settings.manage') and coalesce(auth.jwt()->>'aal','') = 'aal2';
 return coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at desc, a.id)
 from (select id,title_en,title_ar,body_en,body_ar,created_at,published_at,archived_at,revises_id
 from private.platform_help_articles where (published_at is not null and archived_at is null) or editor
 order by created_at desc,id limit 50) a), '[]'::jsonb);
end;
$$;


create function public.platform_help_lifecycle(p_id uuid, p_intent text, p_confirm boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare source private.platform_help_articles%rowtype; changed uuid;
begin
  if not private.has_platform_permission('settings.manage') or coalesce(auth.jwt()->>'aal','') <> 'aal2' then perform private.forbid(); end if;
  if p_confirm is distinct from true or p_intent is null or p_intent not in ('archive','revise') then
    raise exception 'Confirmation required' using errcode='22023';
  end if;
  select * into source from private.platform_help_articles where id=p_id and published_at is not null for update;
  if not found then raise exception 'Published version unavailable' using errcode='22023'; end if;
  if p_intent='archive' then
    if source.archived_at is not null then raise exception 'Already archived' using errcode='22023'; end if;
    update private.platform_help_articles set archived_at=statement_timestamp() where id=p_id returning id into changed;
  else
    insert into private.platform_help_articles(title_en,title_ar,body_en,body_ar,revises_id)
    values(source.title_en,source.title_ar,source.body_en,source.body_ar,p_id)
    on conflict (revises_id) where revises_id is not null do nothing returning id into changed;
    if changed is null then raise exception 'Revision already exists' using errcode='22023'; end if;
  end if;
  insert into public.audit_logs(scope,actor_id,actor_type,action,entity_type,entity_id)
  values('platform',auth.uid(),'platform','help.article.'||p_intent,'help_article',changed);
end;
$$;
revoke all on function public.platform_help_lifecycle(uuid,text,boolean) from public, anon, authenticated;
grant execute on function public.platform_help_lifecycle(uuid,text,boolean) to authenticated;
create or replace function public.platform_help_edit(p_id uuid, p_title_en text, p_title_ar text, p_body_en text, p_body_ar text, p_publish boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare changed uuid; predecessor uuid;
begin
 if not private.has_platform_permission('settings.manage') or coalesce(auth.jwt()->>'aal','') <> 'aal2' then perform private.forbid(); end if;
 if p_publish is true then
   update private.platform_help_articles set published_at=statement_timestamp() where id=p_id and published_at is null returning id,revises_id into changed,predecessor;
   if predecessor is not null then
     update private.platform_help_articles set archived_at=statement_timestamp()
     where id=predecessor and published_at is not null and archived_at is null;
     if found then
       insert into public.audit_logs(scope,actor_id,actor_type,action,entity_type,entity_id)
       values('platform',auth.uid(),'platform','help.article.supersede','help_article',predecessor);
     end if;
   end if;
 elsif p_id is null then
   insert into private.platform_help_articles(title_en,title_ar,body_en,body_ar)
   values(btrim(p_title_en),btrim(p_title_ar),btrim(p_body_en),btrim(p_body_ar)) returning id into changed;
 else
   update private.platform_help_articles set title_en=btrim(p_title_en),title_ar=btrim(p_title_ar),
    body_en=btrim(p_body_en),body_ar=btrim(p_body_ar) where id=p_id and published_at is null returning id into changed;
 end if;
 if changed is null then raise exception 'Draft unavailable' using errcode='22023'; end if;
 insert into public.audit_logs(scope,actor_id,actor_type,action,entity_type,entity_id)
 values('platform',auth.uid(),'platform',case when p_publish is true then 'help.article.publish' else 'help.draft.save' end,'help_article',changed);
end;
$$;
