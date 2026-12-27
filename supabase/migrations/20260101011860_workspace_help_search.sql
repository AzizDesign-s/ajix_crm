-- Search the same exact current customer-public versions the Help viewer can open.
create function public.search_workspace_published_help(p_org uuid,p_locale text,p_query text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare term text;
begin
  if (select auth.uid()) is null or coalesce(private.org_access_level(p_org),'none') not in ('read','write') then
    perform private.forbid(); end if;
  if p_locale is null or p_locale not in ('en','ar') or p_query is null or char_length(p_query)>80
    then raise exception 'Invalid Help search query' using errcode='22023'; end if;
  term:=lower(btrim(p_query));
  if char_length(term)<2 then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'label',q.title,'sublabel',
     case when q.body_pos>0 then substring(q.body from greatest(1,q.body_pos-45) for 140) end)
     order by (q.title_pos>0) desc,q.published_at desc,q.id) from (
    select a.id,a.published_at,localized.title,localized.body,found.title_pos,found.body_pos
    from private.platform_help_articles a
    cross join lateral (select case when p_locale='ar' then a.title_ar else a.title_en end title,
      case when p_locale='ar' then a.body_ar else a.body_en end body) localized
    cross join lateral (select strpos(lower(localized.title),term) title_pos,
      strpos(lower(localized.body),term) body_pos) found
    where a.audience='workspace' and a.archived_at is null and a.review_state='approved'
      and a.published_at<=statement_timestamp() and (found.title_pos>0 or found.body_pos>0)
    order by (found.title_pos>0) desc,a.published_at desc,a.id limit 5
  ) q),'[]'::jsonb);
end;
$$;
revoke all on function public.search_workspace_published_help(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.search_workspace_published_help(uuid,text,text) to authenticated;
