create table private.platform_help_articles (
 id uuid primary key default gen_random_uuid(),
 title_en text not null check (char_length(btrim(title_en)) between 1 and 140),
 title_ar text not null check (char_length(btrim(title_ar)) between 1 and 140),
 body_en text not null check (char_length(btrim(body_en)) between 1 and 12000),
 body_ar text not null check (char_length(btrim(body_ar)) between 1 and 12000),
 created_at timestamptz not null default now(),
 published_at timestamptz
);
alter table private.platform_help_articles enable row level security;
revoke all on private.platform_help_articles from public, anon, authenticated;

create function public.platform_help_listing() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare editor boolean;
begin
 if not private.is_platform_user() then perform private.forbid(); end if;
 editor := private.has_platform_permission('settings.manage') and coalesce(auth.jwt()->>'aal','') = 'aal2';
 return coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at desc, a.id)
 from (select id,title_en,title_ar,body_en,body_ar,created_at,published_at
 from private.platform_help_articles where published_at is not null or editor
 order by created_at desc,id limit 50) a), '[]'::jsonb);
end;
$$;

create function public.platform_help_edit(p_id uuid, p_title_en text, p_title_ar text, p_body_en text, p_body_ar text, p_publish boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare changed uuid;
begin
 if not private.has_platform_permission('settings.manage') or coalesce(auth.jwt()->>'aal','') <> 'aal2' then perform private.forbid(); end if;
 if p_publish is true then
   update private.platform_help_articles set published_at=statement_timestamp() where id=p_id and published_at is null returning id into changed;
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
revoke all on function public.platform_help_listing() from public, anon, authenticated;
revoke all on function public.platform_help_edit(uuid,text,text,text,text,boolean) from public, anon, authenticated;
grant execute on function public.platform_help_listing() to authenticated;
grant execute on function public.platform_help_edit(uuid,text,text,text,text,boolean) to authenticated;
