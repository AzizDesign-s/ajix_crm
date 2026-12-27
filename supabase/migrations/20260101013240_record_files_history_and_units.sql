-- Files on notes, file history, wider record timeline, export history and team/department/branch record filters.

alter table public.attachments add column note_id uuid;
alter table public.attachments add constraint attachments_note_fk
  foreign key (organization_id,note_id) references public.notes(organization_id,id) on delete set null (note_id);
create index attachments_note_idx on public.attachments(organization_id,note_id) where note_id is not null;

create function private.guard_attachment_note() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' and new.note_id is not distinct from old.note_id then return new; end if;
  if new.note_id is null then return new; end if;
  if tg_op='UPDATE' then perform private.fail('A file cannot be moved to another note.'); end if;
  if not exists(select 1 from public.notes n where n.id=new.note_id and n.organization_id=new.organization_id
    and n.deleted_at is null and n.owner_id=(select auth.uid())
    and n.lead_id is not distinct from new.lead_id and n.contact_id is not distinct from new.contact_id
    and n.company_id is not distinct from new.company_id and n.deal_id is not distinct from new.deal_id
    and n.quotation_id is not distinct from new.quotation_id) then perform private.forbid(); end if;
  return new;
end; $$;
create trigger zz_attachment_note before insert or update of note_id on public.attachments
  for each row execute function private.guard_attachment_note();

-- The file name stays out of the audit text; readers who may see the file get it from the file itself.
create function private.audit_attachment() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if private.workflow_allowed('purge') then return null; end if;
  if tg_op='INSERT' then
    perform private.log_audit('organization',new.organization_id,'file.added','attachments',new.id,'File added',
      jsonb_build_object('size_bytes',new.size_bytes,'on_note',new.note_id is not null));
  elsif old.deleted_at is null and new.deleted_at is not null then
    perform private.log_audit('organization',new.organization_id,'file.removed','attachments',new.id,'File removed',null);
  end if;
  return null;
end; $$;
create trigger zz_attachment_audit after insert or update of deleted_at on public.attachments
  for each row execute function private.audit_attachment();

create function private.attachment_events(p_attachment uuid)
returns table(at timestamptz,action text,actor_id uuid)
language sql stable security definer set search_path='' as $$
  with file as materialized (
    select a.* from public.attachments a where a.id=p_attachment and (
      (a.activity_id is not null and private.workspace_task_attachment_access(a.organization_id,a.activity_id,false))
      or (a.activity_id is null and private.crm_parent_access(a.organization_id,private.workspace_attachment_parent(a),
        private.workspace_attachment_parent_id(a),false))))
  select f.created_at,'added',f.owner_id from file f
  union all
  select f.deleted_at,'removed',(select l.actor_id from public.audit_logs l where l.organization_id=f.organization_id
    and l.entity_type='attachments' and l.entity_id=f.id and l.action='file.removed' order by l.created_at desc limit 1)
    from file f where f.deleted_at is not null
  union all
  (select l.created_at,'details',l.actor_id from file f join public.audit_logs l on l.organization_id=f.organization_id
    and l.entity_type='attachments' and l.entity_id=f.id and l.action='workspace.attachment.metadata'
    order by l.created_at desc limit 50)
$$;

create function public.workspace_attachment_history(p_org uuid,p_attachment uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a public.attachments%rowtype;
begin
  select * into a from public.attachments x where x.id=p_attachment and x.organization_id=p_org;
  if not found or private.workspace_attachment_metadata_scope(a,false) is not true then perform private.forbid(); end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('at',e.at,'action',e.action,'actorId',e.actor_id) order by e.at desc),'[]'::jsonb)
    from private.attachment_events(p_attachment) e);
end; $$;

create or replace function public.record_timeline(p_entity text,p_id uuid) returns jsonb
language sql stable set search_path='' as $$
  with parent as materialized (select private.workspace_timeline_org(p_entity,p_id) org),
  quotes as materialized (
    select q.id,q.quote_number||' · '||q.title as label,q.internal_status,q.customer_status,q.created_by,q.created_at,q.sent_at,q.responded_at
    from public.quotations q, parent
    where q.organization_id=parent.org and q.deleted_at is null and (
      (p_entity='contacts' and q.contact_id=p_id) or (p_entity='companies' and q.company_id=p_id)
      or (p_entity='deals' and q.deal_id=p_id))
    order by q.created_at desc limit 50)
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
    select 'file', a.id, e.at, e.action, a.file_name, null, null, e.actor_id, null
    from parent, public.attachments a, lateral private.attachment_events(a.id) e
    where a.organization_id=parent.org and (
      (p_entity = 'leads' and a.lead_id = p_id) or (p_entity = 'contacts' and a.contact_id = p_id)
      or (p_entity = 'companies' and a.company_id = p_id) or (p_entity = 'deals' and a.deal_id = p_id)
      or (p_entity = 'quotations' and a.quotation_id = p_id))
    union all
    select 'quote', q.id, v.at, v.event, q.label, null, v.status, v.actor, null
    from quotes q, lateral (values (q.created_at,'created',q.internal_status,q.created_by),
      (q.sent_at,'sent',null,null::uuid),(q.responded_at,'responded',q.customer_status,null::uuid)) v(at,event,status,actor)
    where v.at is not null
    union all
    select 'approval', qa.id, v.at, v.event, q.label, null, v.status, v.actor, null
    from quotes q join public.quotation_approvals qa on qa.quotation_id=q.id,
      lateral (values (qa.requested_at,'requested',null,qa.requested_by),
        (qa.decided_at,'decided',qa.decision,qa.decided_by)) v(at,event,status,actor)
    where v.at is not null
    union all
    select 'conversion', c.id, c.created_at, 'from_lead', null, null, null, c.converted_by, null
    from public.lead_conversions c, parent
    where c.organization_id=parent.org and ((p_entity='contacts' and c.contact_id=p_id)
      or (p_entity='companies' and c.company_id=p_id) or (p_entity='deals' and c.deal_id=p_id))
    union all
    -- Row security keeps this to people who may manage automation.
    (select 'automation', e.id, coalesce(e.finished_at,e.started_at,e.created_at), e.trigger_event, w.name, null, e.status, null::uuid, null
    from public.automation_executions e join public.automation_workflows w on w.id=e.workflow_id and w.organization_id=e.organization_id, parent
    where e.organization_id=parent.org and e.entity_id=p_id
      and e.entity_type=case p_entity when 'companies' then 'company' else left(p_entity,-1) end
    order by e.created_at desc limit 50)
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

-- Own exports; everyone's for people who may already read the audit log.
create function public.workspace_export_history(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare everyone boolean;
begin
  if (select auth.uid()) is null or private.has_full_workspace_membership(p_org) is not true
    or private.is_org_member(p_org) is not true then perform private.forbid(); end if;
  everyone:=coalesce(private.crm_allowed(p_org,'settings','audit.read',false),false);
  return jsonb_build_object('everyone',everyone,'rows',(select coalesce(jsonb_agg(to_jsonb(r) order by r.at desc),'[]'::jsonb) from (
    select l.id,l.created_at as at,l.actor_id as "actorId",l.entity_type as entity,
      nullif(substring(l.summary from '^\d{1,9}'),'')::int as rows,coalesce(l.changes->'filters'->>'format','csv') as format
    from public.audit_logs l where l.scope='organization' and l.organization_id=p_org and l.action='data.exported'
      and (everyone or l.actor_id=(select auth.uid()))
    order by l.created_at desc limit 50) r));
end; $$;

create function public.workspace_record_unit_members(p_org uuid,p_kind text,p_unit uuid) returns uuid[]
language plpgsql stable security definer set search_path='' as $$
begin
  if (select auth.uid()) is null or private.has_full_workspace_membership(p_org) is not true
    or private.is_org_member(p_org) is not true or p_kind is null or p_kind not in ('team','department','branch')
    or (p_kind='branch' and private.crm_allowed(p_org,'team','team.read',false) is not true)
    or not (case p_kind when 'team' then exists(select 1 from public.teams t where t.organization_id=p_org and t.id=p_unit)
      when 'department' then exists(select 1 from public.departments d where d.organization_id=p_org and d.id=p_unit)
      else exists(select 1 from public.workspace_branches b where b.organization_id=p_org and b.id=p_unit) end)
  then perform private.forbid(); end if;
  return (select coalesce(array_agg(m.user_id order by m.user_id),'{}') from public.organization_memberships m
    left join public.teams t on t.id=m.team_id and t.organization_id=m.organization_id
    where m.organization_id=p_org and m.license_key='full' and case p_kind when 'team' then m.team_id=p_unit
      when 'department' then coalesce(m.department_id,t.department_id)=p_unit else m.branch_id=p_unit end);
end; $$;

revoke all on function private.guard_attachment_note(),private.audit_attachment(),private.attachment_events(uuid),
  public.workspace_attachment_history(uuid,uuid),public.workspace_export_history(uuid),
  public.workspace_record_unit_members(uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function private.attachment_events(uuid),public.workspace_attachment_history(uuid,uuid),
  public.workspace_export_history(uuid),public.workspace_record_unit_members(uuid,text,uuid) to authenticated;
