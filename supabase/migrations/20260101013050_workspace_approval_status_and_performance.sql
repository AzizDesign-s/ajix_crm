-- Status filters for the approval inbox. Access rules are the existing ones; the earlier function now delegates here.
create function public.workspace_approval_inbox_filtered(p_org uuid,p_view text,p_status text,p_page integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := (select auth.uid());
  has_raw boolean;
  result jsonb;
begin
  if (private.crm_allowed(p_org,'quotations','quotations.read',false) is not true)
    or p_view is null or p_view not in ('pending','submitted','decisions')
    or (p_status is not null and p_status not in ('pending','approved','rejected','changes_requested','withdrawn'))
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
    where a.organization_id=p_org and (p_status is null or a.decision=p_status) and q.deleted_at is null and q_visible.can_read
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
$function$;
create or replace function public.workspace_approval_inbox_page(p_org uuid,p_view text,p_page integer)
returns jsonb language sql stable security definer set search_path='' as $$
 select public.workspace_approval_inbox_filtered(p_org,p_view,null,p_page)
$$;
revoke all on function public.workspace_approval_inbox_filtered(uuid,text,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.workspace_approval_inbox_filtered(uuid,text,text,integer) to authenticated;

-- Additional measures for the caller's own currently owned records only.
create function public.workspace_personal_performance_details(p_org uuid,p_days integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); v_role uuid; v_super boolean; tz text; finish timestamptz:=statement_timestamp();
 start timestamptz; previous timestamptz; month_start timestamptz; lead_ok boolean; deal_ok boolean; task_ok boolean; result jsonb:='{}';
 hidden text[];
begin
 if actor is null or private.org_can_read(p_org) is not true then perform private.forbid(); end if;
 if p_days is null or p_days not in (7,30,90) then raise exception 'Unsupported performance period' using errcode='22023'; end if;
 select r.id,r.is_superuser,o.timezone into v_role,v_super,tz from public.organization_memberships m
  join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
  join public.organizations o on o.id=m.organization_id
  where m.user_id=actor and m.organization_id=p_org and m.status='active' and m.license_key='full';
 if not found then perform private.forbid(); end if;
 start:=(((finish at time zone tz)::date-(p_days-1))::timestamp at time zone tz);
 previous:=(((finish at time zone tz)::date-(2*p_days-1))::timestamp at time zone tz);
 month_start:=((date_trunc('month',finish at time zone tz)-interval '5 months') at time zone tz);
 select case when v_super then '{}'::text[] else coalesce(array_agg(f.entity||'.'||f.field),'{}') end into hidden
  from public.field_permissions f where f.organization_id=p_org and f.role_id=v_role and f.access='hidden';
 lead_ok:=private.crm_can(p_org,'leads','leads.read',actor,false) is true and not hidden && array['lead.owner_id','lead.created_at'];
 deal_ok:=private.crm_can(p_org,'deals','deals.read',actor,false) is true and not hidden && array['deal.owner_id','deal.status'];
 task_ok:=private.crm_can(p_org,'activities','activities.read',actor,false) is true;
 if lead_ok then
  result:=result||jsonb_build_object('leads_previous',(select count(*) from public.leads l where l.organization_id=p_org
   and l.owner_id=actor and l.deleted_at is null and l.created_at>=previous and l.created_at<start));
  if not hidden && array['lead.status_id'] then
   result:=result||jsonb_build_object('leads_qualified',(select count(*) from public.leads l join public.lead_statuses s
    on s.organization_id=l.organization_id and s.id=l.status_id where l.organization_id=p_org and l.owner_id=actor
    and l.deleted_at is null and l.created_at>=start and l.created_at<finish and s.category in ('qualified','converted')));
  end if;
 end if;
 if deal_ok then
  result:=result||jsonb_build_object('deals_active',(select count(*) from public.deals d where d.organization_id=p_org
   and d.owner_id=actor and d.deleted_at is null and d.status='open'));
  if not hidden && array['deal.lost_at'] then
   result:=result||jsonb_build_object('deals_lost',(select count(*) from public.deals d where d.organization_id=p_org
    and d.owner_id=actor and d.deleted_at is null and d.status='lost' and d.lost_at>=start and d.lost_at<finish));
  end if;
  deal_ok:=not hidden && array['deal.won_at'];
  if deal_ok then
   result:=result||jsonb_build_object('won_previous',(select count(*) from public.deals d where d.organization_id=p_org
    and d.owner_id=actor and d.deleted_at is null and d.status='won' and d.won_at>=previous and d.won_at<start));
  end if;
 end if;
 if task_ok then
  result:=result||jsonb_build_object(
   'tasks_overdue',(select count(*) from public.activities a where a.organization_id=p_org and a.owner_id=actor and a.deleted_at is null
    and a.type='task' and a.status in ('open','in_progress') and a.due_at<finish),
   'completed_previous',(select count(*) from public.activities a where a.organization_id=p_org and a.owner_id=actor and a.deleted_at is null
    and a.type='task' and a.status='completed' and a.completed_at>=previous and a.completed_at<start));
 end if;
 return result||jsonb_build_object('months',(select jsonb_agg(jsonb_build_object('month',to_char(x.m,'YYYY-MM'),
   'leads',case when lead_ok then (select count(*) from public.leads l where l.organization_id=p_org and l.owner_id=actor
     and l.deleted_at is null and l.created_at>=x.a and l.created_at<x.b) end,
   'won',case when deal_ok then (select count(*) from public.deals d where d.organization_id=p_org and d.owner_id=actor
     and d.deleted_at is null and d.status='won' and d.won_at>=x.a and d.won_at<x.b) end,
   'completed',case when task_ok then (select count(*) from public.activities c where c.organization_id=p_org and c.owner_id=actor
     and c.deleted_at is null and c.type='task' and c.status='completed' and c.completed_at>=x.a and c.completed_at<x.b) end) order by x.m)
  from (select g.m,g.m at time zone tz a,(g.m+interval '1 month') at time zone tz b
   from generate_series(month_start at time zone tz,date_trunc('month',finish at time zone tz),interval '1 month') g(m)) x));
end; $$;
revoke all on function public.workspace_personal_performance_details(uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.workspace_personal_performance_details(uuid,integer) to authenticated;
