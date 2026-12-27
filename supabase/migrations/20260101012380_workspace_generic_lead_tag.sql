-- Expand only reviewed own-lead workflows to an existing same-tenant tag.
-- No new raw Data API access or owner/recipient changes.
create function private.workspace_generic_lead_tag_available(p_org uuid,p_actions jsonb)
returns boolean language plpgsql volatile security definer set search_path='' as $$
declare step jsonb; v_tag uuid;
begin
 for step in select * from jsonb_array_elements(p_actions) loop
   if step->>'type'='add_tag' then
     if coalesce(step->>'tag_id','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
     v_tag:=(step->>'tag_id')::uuid;
     perform 1 from public.tags where organization_id=p_org and id=v_tag for key share nowait;
     if not found then return false; end if;
   end if;
 end loop;
 return true;
end;
$$;
revoke all on function private.workspace_generic_lead_tag_available(uuid,jsonb) from public,anon,authenticated,service_role;

create or replace function private.workspace_generic_automation_supported(w public.automation_workflows,actor uuid)
returns boolean language sql immutable set search_path='' as $$
 select w.id is not null and actor is not null and w.trigger_event in ('lead.created','lead.assigned','lead.status_changed')
   and jsonb_array_length(w.actions) between 1 and 4
   and (select count(distinct a->>'type') from jsonb_array_elements(w.actions) a)=jsonb_array_length(w.actions)
   and not exists(select 1 from jsonb_array_elements(w.conditions) c
     where coalesce(c->>'field','') not in ('owner_id','priority','score','source_key'))
   and not exists(select 1 from jsonb_array_elements(w.actions) a where (
     (a->>'type'='notify' and coalesce(a->>'recipient','owner') in ('owner',actor::text))
     or (a->>'type'='update_field' and a->>'field'='priority' and a->>'value' in ('low','medium','high','urgent'))
     or (a->>'type'='add_tag' and coalesce(a->>'tag_id','') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
     or (a->>'type'='create_task' and coalesce(a->>'assign_to','owner') in ('owner',actor::text)
       and coalesce(a->>'task_type','task')='task' and coalesce(a->>'priority','medium') in ('low','medium','high','urgent')
       and (case when coalesce(a->>'due_in_hours','24') ~ '^[0-9]{1,3}$' then
         coalesce(a->>'due_in_hours','24')::int between 1 and 720 else false end))
   ) is not true)
$$;
revoke all on function private.workspace_generic_automation_supported(public.automation_workflows,uuid) from public,anon,authenticated,service_role;

create or replace function private.capture_workspace_generic_automation_activation()
returns trigger language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); factor uuid;
begin
 if tg_op='UPDATE' then
   if new.organization_id is distinct from old.organization_id or new.id is distinct from old.id then
     perform private.forbid('Workflow identity is immutable.');
   end if;
   if new.is_active is not distinct from old.is_active and
      (new.trigger_event,new.conditions,new.actions,new.max_runs_per_hour) is not distinct from
      (old.trigger_event,old.conditions,old.actions,old.max_runs_per_hour) then return null; end if;
 end if;
 delete from private.workspace_generic_automation_activations where workflow_id=new.id;
 if new.is_active is not true then return null; end if;
 -- Trusted historical imports/system rows have no customer authorization proof.
 -- Their configured status stays intact, but the worker will refuse the effect.
 if current_setting('role',true) not in ('authenticated','anon','service_role') and
    session_user in ('postgres','supabase_admin') then return null; end if;
 if current_setting('role',true)<>'authenticated' or coalesce((select auth.jwt())->>'role','')<>'authenticated'
    or coalesce((select auth.jwt())->>'aal','')<>'aal2'
    or private.has_full_workspace_membership(new.organization_id) is not true
    or private.crm_allowed(new.organization_id,'automation','automation.manage',true) is not true
    or private.workspace_generic_automation_supported(new,actor) is not true then
   perform private.forbid('This workflow requires reviewed activation. Only verified administrator-owned lead notifications, follow-up tasks, priority changes and existing workspace tags are supported.');
 end if;
 select id into factor from auth.mfa_factors where user_id=actor and status='verified' order by id limit 1;
 if factor is null or private.workspace_lead_notice_authorized(new.organization_id,actor,factor) is not true
   then perform private.forbid('Current administrator verification is required.'); end if;
 if exists(select 1 from jsonb_array_elements(new.actions) step where step->>'type'='add_tag') then
   -- The existing current verified Full administrator fence resolves an all
   -- record/edit scope and no field restriction. Check the live session's
   -- action/field grants explicitly too before recording activation authority.
   if private.crm_allowed(new.organization_id,'leads','leads.update',true) is not true
     or private.crm_allowed(new.organization_id,'leads','leads.read',false) is not true
     or private.workspace_field_visible(new.organization_id,'lead','tags') is not true
     or private.workspace_field_visible(new.organization_id,'lead','id') is not true then
     perform private.forbid('Current lead tag edit permission is required.');
   end if;
 end if;
 if not private.workspace_generic_lead_tag_available(new.organization_id,new.actions) then
   perform private.forbid('Select a current tag from this workspace.');
 end if;
 if new.trigger_event='lead.assigned' and exists(select 1 from jsonb_array_elements(new.actions) a where a->>'type'='notify') and
    exists(select 1 from private.workspace_lead_notice_plans p where p.organization_id=new.organization_id and p.expires_at>statement_timestamp())
   then perform private.forbid('Disable the personal lead-assignment notice before enabling an overlapping workflow.'); end if;
 insert into private.workspace_generic_automation_activations(organization_id,workflow_id,actor_id,factor_id,
   trigger_event,conditions,actions,max_runs_per_hour,expires_at)
 values(new.organization_id,new.id,actor,factor,new.trigger_event,new.conditions,new.actions,new.max_runs_per_hour,statement_timestamp()+interval '30 days');
 return null;
end;
$$;
revoke all on function private.capture_workspace_generic_automation_activation() from public,anon,authenticated,service_role;
create or replace function private.workspace_generic_automation_entity(e public.automation_executions)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare a private.workspace_generic_automation_activations%rowtype;
 s private.automation_execution_rule_snapshots%rowtype;
 w public.automation_workflows%rowtype;
 l public.leads%rowtype;
begin
 if current_setting('transaction_isolation')<>'read committed' or e.entity_type<>'lead' then return null; end if;
 select * into s from private.automation_execution_rule_snapshots where execution_id=e.id
   and organization_id=e.organization_id and workflow_id=e.workflow_id;
 if not found or s.activation_id is null or s.trigger_event is distinct from e.trigger_event then return null; end if;
 select * into a from private.workspace_generic_automation_activations where organization_id=e.organization_id
   and workflow_id=e.workflow_id and id=s.activation_id for share nowait;
 if not found or a.expires_at<=statement_timestamp()
   or (a.trigger_event,a.conditions,a.actions,a.max_runs_per_hour) is distinct from (s.trigger_event,s.conditions,s.actions,s.max_runs_per_hour)
   or private.workspace_lead_notice_authorized(a.organization_id,a.actor_id,a.factor_id) is not true then return null; end if;
 select * into w from public.automation_workflows where organization_id=e.organization_id and id=e.workflow_id for share nowait;
 if not found or w.is_active is not true or private.workspace_generic_automation_supported(w,a.actor_id) is not true
   or (w.trigger_event,w.conditions,w.actions,w.max_runs_per_hour) is distinct from (a.trigger_event,a.conditions,a.actions,a.max_runs_per_hour) then return null; end if;
 if w.trigger_event='lead.assigned' and exists(select 1 from jsonb_array_elements(w.actions) step where step->>'type'='notify') and
   exists(select 1 from private.workspace_lead_notice_plans p where p.organization_id=e.organization_id and p.expires_at>statement_timestamp())
   then return null; end if;
 select * into l from public.leads where organization_id=e.organization_id and id=e.entity_id
   and owner_id=a.actor_id and deleted_at is null and archived_at is null and converted_at is null for update nowait;
 if not found then return null; end if;
 if not private.workspace_generic_lead_tag_available(e.organization_id,w.actions) then return null; end if;
 if exists(select 1 from jsonb_array_elements(w.actions) step where step->>'type'='create_task') then
   perform 1 from public.modules where key='activities' for share nowait;
   perform 1 from public.organization_module_activations where organization_id=e.organization_id and module_key='activities' for share nowait;
   perform 1 from public.organization_module_entitlements where organization_id=e.organization_id and module_key='activities' for share nowait;
   if private.module_enabled(e.organization_id,'activities') is not true then return null; end if;
 end if;
 return jsonb_build_object('organization_id',l.organization_id,'owner_id',l.owner_id,'priority',l.priority,'score',l.score,
   'source_key',(select src.key from public.lead_sources src where src.id=l.source_id and src.organization_id=l.organization_id for share nowait));
end;
$$;
revoke all on function private.workspace_generic_automation_entity(public.automation_executions) from public,anon,authenticated,service_role;

create or replace function private.automation_run_action(p_exec public.automation_executions,p_entity jsonb,p_action jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare current_entity jsonb; target uuid; action_def jsonb; task_id uuid; v_tag uuid; changed integer;
begin
 current_entity:=private.workspace_generic_automation_entity(p_exec);
 select s.actions into action_def from private.automation_execution_rule_snapshots s where s.execution_id=p_exec.id
   and s.organization_id=p_exec.organization_id and s.workflow_id=p_exec.workflow_id;
 if current_entity is null or not exists(select 1 from jsonb_array_elements(action_def) a where a=p_action) then
   raise exception 'Current automation activation authority or record unavailable';
 end if;
 target:=(current_entity->>'owner_id')::uuid;
 if p_action->>'type'='notify' and coalesce(p_action->>'recipient','owner') in ('owner',target::text) then
   insert into public.notifications(organization_id,user_id,type,title,body,link)
   values(p_exec.organization_id,target,'automation',left(coalesce(p_action->>'title','Automation'),200),p_action->>'body',
      '/app/leads/'||p_exec.entity_id);
   return jsonb_build_object('type','notify','ok',true);
 elsif p_action->>'type'='create_task' and coalesce(p_action->>'assign_to','owner') in ('owner',target::text) then
   insert into public.activities(organization_id,type,subject,description,priority,due_at,owner_id,lead_id)
   values(p_exec.organization_id,'task',left(coalesce(p_action->>'subject','Follow up'),300),
     p_action->>'description',coalesce(p_action->>'priority','medium'),
     statement_timestamp()+make_interval(hours=>coalesce((p_action->>'due_in_hours')::int,24)),target,p_exec.entity_id)
   returning id into task_id;
   return jsonb_build_object('type','create_task','ok',true,'activity_id',task_id);
 elsif p_action->>'type'='update_field' and p_action->>'field'='priority' and p_action->>'value' in ('low','medium','high','urgent') then
   update public.leads set priority=p_action->>'value' where id=p_exec.entity_id and organization_id=p_exec.organization_id
     and owner_id=target and deleted_at is null and archived_at is null and converted_at is null;
   if not found then raise exception 'Current automation activation authority or record unavailable'; end if;
   return jsonb_build_object('type','update_field','ok',true);
 elsif p_action->>'type'='add_tag' then
   v_tag:=(p_action->>'tag_id')::uuid;
   -- The activating actor, exact current generation, and active own lead were
   -- fenced above. Never add a tag outside the tenant or bypass the record limit.
   if private.workspace_generic_lead_tag_available(p_exec.organization_id,jsonb_build_array(p_action)) is not true then
     raise exception 'Current workspace tag unavailable';
   end if;
   if exists(select 1 from public.record_tags r where r.organization_id=p_exec.organization_id
     and r.entity_type='lead' and r.entity_id=p_exec.entity_id and r.tag_id=v_tag) then
     return jsonb_build_object('type','add_tag','ok',true,'changed',false);
   end if;
   if (select count(*) from (select 1 from public.record_tags r where r.organization_id=p_exec.organization_id
     and r.entity_type='lead' and r.entity_id=p_exec.entity_id limit 30) bounded)>=30 then
     raise exception using errcode='22023',message='record_tag_limit';
   end if;
   insert into public.record_tags(organization_id,tag_id,entity_type,entity_id)
   values(p_exec.organization_id,v_tag,'lead',p_exec.entity_id) on conflict do nothing;
   get diagnostics changed=row_count;
   if changed>0 then
     perform private.log_audit('organization',p_exec.organization_id,'record.tag_added','lead',p_exec.entity_id,
       'Reviewed automation added lead tag',jsonb_build_object('tag_id',v_tag,'authorized_actor_id',target,
         'workflow_id',p_exec.workflow_id,'execution_id',p_exec.id),'system');
   end if;
   return jsonb_build_object('type','add_tag','ok',true,'changed',changed>0);
 end if;
 raise exception 'Automation action requires reviewed activation';
end;
$$;
revoke all on function private.automation_run_action(public.automation_executions,jsonb,jsonb) from public,anon,authenticated,service_role;

-- Read-only Lead detail projection: role, record and field authorization are
-- checked before touching tag associations; no choices or new mutations exposed.
create function public.workspace_lead_tag_list(p_org uuid,p_lead uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_owner uuid; v_tags jsonb;
begin
 if not private.has_full_workspace_membership(p_org)
   or private.workspace_field_visible(p_org,'lead','tags') is not true
   or private.workspace_field_visible(p_org,'lead','id') is not true then return null; end if;
 select owner_id into v_owner from public.leads where organization_id=p_org and id=p_lead and deleted_at is null;
 if not found or private.crm_can(p_org,'leads','leads.read',v_owner,false) is not true then return null; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'name',x.name) order by x.name,x.id),'[]'::jsonb)
 into v_tags from (
   select t.id,t.name from public.record_tags r join public.tags t on t.organization_id=r.organization_id and t.id=r.tag_id
   where r.organization_id=p_org and r.entity_type='lead' and r.entity_id=p_lead order by t.name,t.id limit 101
 ) x;
 return v_tags;
end;
$$;
revoke all on function public.workspace_lead_tag_list(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_lead_tag_list(uuid,uuid) to authenticated;
