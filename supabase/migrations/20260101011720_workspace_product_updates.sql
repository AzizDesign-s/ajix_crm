-- Match the existing customer announcement window and keep RLS in force, even for dual-role staff.
create index platform_announcements_visible_timeline
  on public.platform_announcements(starts_at desc,id desc) where is_published;
create function public.workspace_product_updates(p_org uuid,p_page integer default 1,p_limit integer default 10,p_kind text default null)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare v_now timestamptz:=statement_timestamp();
begin
  if (select auth.uid()) is null or coalesce(private.org_access_level(p_org),'none') not in ('read','write') then
    perform private.forbid(); end if;
  if p_page is null or p_page not between 1 and 10000 or p_limit is null or p_limit not between 1 and 20
    or (p_kind is not null and p_kind not in ('general','maintenance','subscription','feature')) then
    raise exception 'Invalid announcement page' using errcode='22023'; end if;
  return coalesce((select jsonb_agg(to_jsonb(q) order by q.starts_at desc,q.id desc)
    from (select a.id,left(a.title,160) title,left(a.body,5000) body,a.kind,a.audience,a.starts_at,a.ends_at,
      (char_length(a.title)>160 or char_length(a.body)>5000) truncated
      from public.platform_announcements a where a.is_published and a.starts_at<=v_now
        and (a.ends_at is null or a.ends_at>v_now)
        and (a.audience='global' or (a.audience='organization' and a.organization_id=p_org))
        and (p_kind is null or a.kind=p_kind)
      order by a.starts_at desc,a.id desc limit p_limit+1 offset (p_page-1)*p_limit) q),'[]'::jsonb);
end;
$$;
revoke all on function public.workspace_product_updates(uuid,integer,integer,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_product_updates(uuid,integer,integer,text) to authenticated;
