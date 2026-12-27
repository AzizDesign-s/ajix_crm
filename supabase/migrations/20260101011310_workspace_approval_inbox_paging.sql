create function public.workspace_approval_inbox_page(p_org uuid, p_view text,p_page integer)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare
  actor uuid := (select auth.uid());
  has_raw boolean;
  result jsonb;
begin
  if (private.crm_allowed(p_org,'quotations','quotations.read',false) is not true)
    or p_view is null or p_view not in ('pending','submitted','decisions')
    or p_page is null or p_page not between 1 and 1000 then
    perform private.forbid();
  end if;
  has_raw := private.quotation_raw_visible(p_org);
  with selected as (
    select a.id,q.id as quotation_id,a.version_id,q.quote_number,
      case when has_raw then q.title else null end as title,
      a.decision, case when p_view='decisions' then a.decided_at else a.requested_at end as at,
      has_raw and q_visible.can_read as can_open
    from public.quotation_approvals a
    join public.quotations q on q.organization_id=a.organization_id and q.id=a.quotation_id
    join public.quotation_versions v on v.organization_id=a.organization_id
      and v.id=a.version_id and v.quotation_id=q.id
    cross join lateral (select (
      private.crm_can(p_org,'quotations','quotations.read',q.owner_id,false)
      or private.crm_can(p_org,'quotations','quotations.approve',q.owner_id,false)
    ) is true as can_read) q_visible
    where a.organization_id=p_org and q.deleted_at is null and q_visible.can_read
      and (
        (p_view='submitted' and a.requested_by=actor)
        or (p_view='decisions' and a.decided_by=actor and a.decision in ('approved','rejected','changes_requested'))
        or (p_view='pending' and a.decision='pending' and q.internal_status='pending_approval'
          and q.current_version_id=a.version_id
          and actor is distinct from a.requested_by and actor is distinct from q.owner_id
          and actor is distinct from v.created_by and actor is distinct from v.submitted_by
          and private.crm_can(p_org,'quotations','quotations.approve',q.owner_id,true) is true)
      )
    order by at desc nulls last, a.id offset ((p_page-1)*50) limit 51
  ), page as (
    select * from selected order by at desc nulls last,id limit 50
  )
  select jsonb_build_object('more',(select count(*)>50 from selected),
    'rows',coalesce((select jsonb_agg(to_jsonb(page) order by at desc nulls last,id) from page),'[]'::jsonb))
  into result;
  return result;
end;
$$;
revoke all on function public.workspace_approval_inbox_page(uuid,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.workspace_approval_inbox_page(uuid,text,integer) to authenticated;
