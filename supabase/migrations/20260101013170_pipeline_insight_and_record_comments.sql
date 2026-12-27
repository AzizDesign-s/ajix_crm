-- Pipeline value and stage conversion over every open deal the caller may read, not only the cards on the board.
create function public.workspace_pipeline_insight(p_org uuid,p_pipeline uuid,p_days integer default 90)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare show_value boolean; show_probability boolean; result jsonb;
begin
 if (select auth.uid()) is null or private.has_full_workspace_membership(p_org) is not true
  or private.crm_allowed(p_org,'deals','deals.read',false) is not true
  or private.workspace_field_visible(p_org,'deal','stage_id') is not true
  or private.workspace_field_visible(p_org,'deal','pipeline_id') is not true
  or private.workspace_field_visible(p_org,'deal','status') is not true
  or not exists(select 1 from public.pipelines p where p.organization_id=p_org and p.id=p_pipeline) then perform private.forbid(); end if;
 if p_days is null or p_days not in (30,90,180,365) then perform private.fail('Invalid period.'); end if;
 show_value:=private.workspace_field_visible(p_org,'deal','value') is true and private.workspace_field_visible(p_org,'deal','currency') is true;
 show_probability:=show_value and private.workspace_field_visible(p_org,'deal','probability') is true;
 with visible as materialized (
  select d.id,d.stage_id,d.status,d.value,d.currency,d.probability from public.deals d
  where d.organization_id=p_org and d.pipeline_id=p_pipeline and d.deleted_at is null
   and private.crm_can(p_org,'deals','deals.read',d.owner_id,false)
 ), stages as (
  select s.* from public.pipeline_stages s where s.organization_id=p_org and s.pipeline_id=p_pipeline
 ), entered as (
  select h.deal_id,h.to_stage_id stage_id,min(h.changed_at) at from public.deal_stage_history h join visible v on v.id=h.deal_id
  where h.organization_id=p_org and h.changed_at>=statement_timestamp()-make_interval(days=>p_days) group by 1,2
 ), conversion as (
  select e.stage_id,count(*) entered,
   count(*) filter(where exists(select 1 from public.deal_stage_history n join stages ns on ns.id=n.to_stage_id
     where n.organization_id=p_org and n.deal_id=e.deal_id and n.changed_at>e.at and (ns.kind='won' or (ns.kind='open' and ns.sort_order>s.sort_order)))) advanced,
   count(*) filter(where v.status='won') won
  from entered e join stages s on s.id=e.stage_id and s.kind='open' join visible v on v.id=e.deal_id group by e.stage_id
 )
 select jsonb_build_object(
  'open_count',(select count(*) from visible where status='open'),
  'totals',case when show_value then (select coalesce(jsonb_agg(to_jsonb(x) order by x.total desc,x.currency),'[]'::jsonb) from (
    select v.currency,count(*) deals,sum(v.value) total,
     case when show_probability then round(sum(v.value*coalesce(v.probability,s.probability)/100.0),2) end weighted
    from visible v join stages s on s.id=v.stage_id where v.status='open' group by v.currency) x) end,
  'stages',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'name_ar',s.name_ar,'entered',coalesce(c.entered,0),
     'advanced',coalesce(c.advanced,0),'won',coalesce(c.won,0)) order by s.sort_order,s.id),'[]'::jsonb)
    from stages s left join conversion c on c.stage_id=s.id where s.kind='open')) into result;
 return result;
end; $$;

-- Comments on a record's activities, for people who may read each activity.
create function private.record_comment_history(p_org uuid,p_entity text,p_id uuid)
returns table(id uuid,at timestamptz,subject text,body text,author_id uuid) language sql stable security definer set search_path='' as $$
 select c.id,c.created_at,a.subject,c.body,c.author_id
 from public.activities a join private.workspace_activity_comments c on c.organization_id=a.organization_id and c.activity_id=a.id and c.deleted_at is null
 where a.organization_id=p_org and a.deleted_at is null and private.has_full_workspace_membership(p_org) and private.workspace_raw_crm_allowed(p_org,'activity')
  and case p_entity when 'leads' then a.lead_id when 'contacts' then a.contact_id when 'companies' then a.company_id when 'deals' then a.deal_id when 'quotations' then a.quotation_id end=p_id
  and private.crm_can(p_org,'activities','activities.read',a.owner_id,false)
$$;
create or replace function public.record_timeline(p_entity text,p_id uuid)
returns jsonb language sql stable set search_path='' as $$
  with parent as materialized (select private.workspace_timeline_org(p_entity,p_id) org)
  select coalesce(jsonb_agg(x order by x.at desc), '[]'::jsonb) from (
    select 'activity' as kind, a.id, coalesce(a.completed_at, a.start_at, a.due_at, a.created_at) as at, a.type as subtype,
           a.subject as title, a.description as body, a.status, a.owner_id as actor_id, null::jsonb as changes
    from public.activities a, parent
    where a.organization_id=parent.org and a.deleted_at is null and (
      (p_entity = 'leads' and a.lead_id = p_id) or (p_entity = 'contacts' and a.contact_id = p_id)
      or (p_entity = 'companies' and a.company_id = p_id) or (p_entity = 'deals' and a.deal_id = p_id)
      or (p_entity = 'quotations' and a.quotation_id = p_id))
    union all
    select 'comment', c.id, c.at, null, c.subject, c.body, null, c.author_id, null
    from parent, lateral private.record_comment_history(parent.org,p_entity,p_id) c
    union all
    select 'note', n.id, n.created_at, null, null, n.body, null, n.owner_id, null
    from public.notes n, parent
    where n.organization_id=parent.org and n.deleted_at is null and (
      (p_entity = 'leads' and n.lead_id = p_id) or (p_entity = 'contacts' and n.contact_id = p_id)
      or (p_entity = 'companies' and n.company_id = p_id) or (p_entity = 'deals' and n.deal_id = p_id)
      or (p_entity = 'quotations' and n.quotation_id = p_id))
    union all
    select 'stage', h.id, h.changed_at, h.to_status, st.name, fs.name, h.to_status, h.changed_by, null
    from public.deal_stage_history h
    join public.pipeline_stages st on st.id = h.to_stage_id
    left join public.pipeline_stages fs on fs.id = h.from_stage_id
    where p_entity = 'deals' and h.deal_id = p_id and h.organization_id=(select org from parent)
    union all
    select 'change', null, c.at, c.action, c.summary, null, null, c.actor_id, c.changes
    from private.record_change_history(p_entity, p_id) c
    union all
    select 'email', e.id, e.created_at, e.status, e.subject, e.body_preview, e.status, e.sent_by, null
    from public.email_logs e
    where e.organization_id=(select org from parent) and ((p_entity = 'leads' and e.lead_id = p_id) or (p_entity = 'contacts' and e.contact_id = p_id)
       or (p_entity = 'deals' and e.deal_id = p_id) or (p_entity = 'quotations' and e.quotation_id = p_id))
  ) x
$$;
revoke all on function public.workspace_pipeline_insight(uuid,uuid,integer),private.record_comment_history(uuid,text,uuid) from public,anon,authenticated,service_role;
-- record_timeline runs as the caller, so the caller needs to reach the helper; it checks access itself.
grant execute on function public.workspace_pipeline_insight(uuid,uuid,integer),private.record_comment_history(uuid,text,uuid) to authenticated;
