-- Narrow reviewed generic execution capability. Existing workflow definitions/history
-- are preserved, but neither created_by nor historical active flags prove authority.
create table private.workspace_generic_automation_activations (
  organization_id uuid not null,
  workflow_id uuid primary key,
  id uuid unique not null default gen_random_uuid(),
  actor_id uuid not null references auth.users(id) on delete cascade,
  factor_id uuid not null,
  trigger_event text not null,
  conditions jsonb not null,
  actions jsonb not null,
  max_runs_per_hour integer not null,
  expires_at timestamptz not null,
  foreign key(organization_id,workflow_id) references public.automation_workflows(organization_id,id) on delete cascade
);
alter table private.workspace_generic_automation_activations enable row level security;
revoke all on private.workspace_generic_automation_activations from public,anon,authenticated,service_role;
alter table private.automation_execution_rule_snapshots add column activation_id uuid;

create function private.workspace_generic_automation_supported(w public.automation_workflows,actor uuid)
returns boolean language sql immutable set search_path='' as $$
 select w.id is not null and actor is not null and w.trigger_event in ('lead.created','lead.assigned','lead.status_changed')
   and jsonb_array_length(w.actions) between 1 and 3
   and (select count(distinct a->>'type') from jsonb_array_elements(w.actions) a)=jsonb_array_length(w.actions)
   and not exists(select 1 from jsonb_array_elements(w.conditions) c
     where coalesce(c->>'field','') not in ('owner_id','priority','score','source_key'))
   and not exists(select 1 from jsonb_array_elements(w.actions) a where (
     (a->>'type'='notify' and coalesce(a->>'recipient','owner') in ('owner',actor::text))
     or (a->>'type'='update_field' and a->>'field'='priority' and a->>'value' in ('low','medium','high','urgent'))
     or (a->>'type'='create_task' and coalesce(a->>'assign_to','owner') in ('owner',actor::text)
       and coalesce(a->>'task_type','task')='task' and coalesce(a->>'priority','medium') in ('low','medium','high','urgent')
       and (case when coalesce(a->>'due_in_hours','24') ~ '^[0-9]{1,3}$' then
         coalesce(a->>'due_in_hours','24')::int between 1 and 720 else false end))
   ) is not true)
$$;
revoke all on function private.workspace_generic_automation_supported(public.automation_workflows,uuid) from public,anon,authenticated,service_role;

-- Actual session actor is captured only at reviewed, authenticated activation.
-- A rule edit/disable invalidates the generation, including already queued executions.
create function private.capture_workspace_generic_automation_activation()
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
   perform private.forbid('This workflow requires reviewed activation. Only verified administrator-owned lead notifications, follow-up tasks and priority changes are supported.');
 end if;
 select id into factor from auth.mfa_factors where user_id=actor and status='verified' order by id limit 1;
 if factor is null or private.workspace_lead_notice_authorized(new.organization_id,actor,factor) is not true
   then perform private.forbid('Current administrator verification is required.'); end if;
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
create trigger capture_workspace_generic_automation_activation after insert or update
on public.automation_workflows for each row execute function private.capture_workspace_generic_automation_activation();

create or replace function private.capture_automation_execution_rule() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into private.automation_execution_rule_snapshots(execution_id,organization_id,workflow_id,trigger_event,conditions,actions,max_runs_per_hour,activation_id)
 select new.id,w.organization_id,w.id,w.trigger_event,w.conditions,w.actions,w.max_runs_per_hour,a.id
 from public.automation_workflows w
 left join private.workspace_generic_automation_activations a on a.workflow_id=w.id and a.organization_id=w.organization_id
   and a.expires_at>statement_timestamp()
 where w.organization_id=new.organization_id and w.id=new.workflow_id and w.trigger_event=new.trigger_event and w.is_active;
 return null;
end;
$$;

-- Worker-side last-moment scope lock: exact activation generation, actor, current role,
-- MFA factor, subscription/module availability, and current active actor-owned lead.
create function private.workspace_generic_automation_entity(e public.automation_executions)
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

-- Replace all unreviewed generic effects; retain only a verified self-notification
-- or bounded priority change on the activating actor's own active lead.
create or replace function private.automation_run_action(p_exec public.automation_executions,p_entity jsonb,p_action jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare current_entity jsonb; target uuid; action_def jsonb; task_id uuid;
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
 end if;
 raise exception 'Automation action requires reviewed activation';
end;
$$;
revoke all on function private.automation_run_action(public.automation_executions,jsonb,jsonb) from public,anon,authenticated,service_role;

create or replace function public.process_automation(p_limit int default 50)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_exec public.automation_executions%rowtype;
  v_wf public.automation_workflows%rowtype;
  snapshot private.automation_execution_rule_snapshots%rowtype;
  v_entity jsonb;
  v_cond jsonb;
  v_action jsonb;
  v_results jsonb;
  v_matched boolean;
  v_done int := 0;
  v_recent int;
begin
  for v_exec in
    select * from public.automation_executions e
    where e.status = 'queued' and e.attempts = 0
    order by e.created_at
    limit greatest(1, least(p_limit, 500))
    for update skip locked
  loop
    select * into v_wf from public.automation_workflows w where w.id=v_exec.workflow_id and w.organization_id=v_exec.organization_id for no key update;
    update public.automation_executions set status = 'running', started_at = now(), attempts = attempts + 1 where id = v_exec.id;

    if v_wf.is_active is not true then
      update public.automation_executions set status = 'skipped', error = 'Workflow disabled', finished_at = now() where id = v_exec.id;
      continue;
    end if;
    select * into snapshot from private.automation_execution_rule_snapshots
      where execution_id=v_exec.id and organization_id=v_exec.organization_id and workflow_id=v_exec.workflow_id;
    if not found then
      update public.automation_executions set status='skipped',error='No immutable rule snapshot',finished_at=now() where id=v_exec.id;
      continue;
    end if;
    if snapshot.trigger_event is distinct from v_wf.trigger_event
      or snapshot.conditions is distinct from v_wf.conditions or snapshot.actions is distinct from v_wf.actions
      or snapshot.max_runs_per_hour is distinct from v_wf.max_runs_per_hour
      or private.module_enabled_system(v_exec.organization_id,'automation') is not true then
      update public.automation_executions set status='skipped',error='Workflow changed or module unavailable',finished_at=now() where id=v_exec.id;
      continue;
    end if;    select count(*) into v_recent from public.automation_executions e
    where e.workflow_id = v_wf.id and e.status = 'succeeded' and e.finished_at > now() - interval '1 hour';
    if v_recent >= snapshot.max_runs_per_hour then
      update public.automation_executions set status = 'skipped', error = 'Hourly execution limit reached', finished_at = now() where id = v_exec.id;
      continue;
    end if;

    begin
      v_entity := private.workspace_generic_automation_entity(v_exec);
    exception when lock_not_available or deadlock_detected then
      -- No side effect occurred; leave queued for a later worker claim.
      update public.automation_executions set status='queued',started_at=null,attempts=attempts-1 where id=v_exec.id;
      continue;
    end;
    if v_entity is null then
      update public.automation_executions set status='skipped',error='Current automation activation authority or record unavailable',finished_at=now() where id=v_exec.id;
      continue;
    end if;

    v_matched := true;
    for v_cond in select * from jsonb_array_elements(snapshot.conditions) loop
      if private.automation_condition_matches(v_entity, v_cond) is not true then
        v_matched := false;
        exit;
      end if;
    end loop;
    if not v_matched then
      update public.automation_executions set status = 'skipped', error = 'Conditions not met', finished_at = now() where id = v_exec.id;
      continue;
    end if;

    begin
      perform set_config('ajix.automation_depth', (v_exec.depth + 1)::text, true);
      v_results := '[]'::jsonb;
      for v_action in select * from jsonb_array_elements(snapshot.actions) loop
        v_results := v_results || jsonb_build_array(private.automation_run_action(v_exec, v_entity, v_action));
      end loop;
      perform set_config('ajix.automation_depth', '0', true);
      update public.automation_executions set status = 'succeeded', result = v_results, error = null, finished_at = now() where id = v_exec.id;
      update public.automation_workflows set run_count = run_count + 1, last_run_at = now() where id = v_wf.id;
    exception when others then
      perform set_config('ajix.automation_depth', '0', true);
      update public.automation_executions set status = 'failed', error = left(sqlerrm, 1000), finished_at = now() where id = v_exec.id;
    end;
    v_done := v_done + 1;
  end loop;
  return jsonb_build_object('processed', v_done);
end;
$$;

revoke execute on function public.process_automation(int) from public, anon, authenticated;
grant execute on function public.process_automation(int) to service_role;

-- Only the exact 01100 generic automation producer signature is held.
-- Other email.send origin keys retain their existing recipient/provider checks.
create function private.is_legacy_generic_automation_email(p_type text,p_key text,p_payload jsonb)
returns boolean language sql immutable set search_path='' as $$
 select coalesce(p_type='email.send' and p_key ~* '^automation:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
 and split_part(p_key,':',3)=p_payload->>'template_id',false)
$$;
revoke all on function private.is_legacy_generic_automation_email(text,text,jsonb) from public,anon,authenticated,service_role;
create or replace function public.claim_jobs(p_worker text,p_limit int default 10)
returns setof public.background_jobs language plpgsql security definer set search_path='' as $$
begin
 update public.background_jobs j set status='dead',last_error='Generic automation email held: reviewed activation authority unavailable',
    locked_at=null,locked_by=null,completed_at=null
 where j.id in (select id from public.background_jobs
    where private.is_legacy_generic_automation_email(type,idempotency_key,payload) and
    (status in ('queued','failed') or (status='running' and locked_at < now()-interval '10 minutes'))
    order by run_at limit 100 for update skip locked);
 return query
 update public.background_jobs j set status='running',locked_at=now(),locked_by=p_worker,attempts=j.attempts+1
 where j.id in (
 select id from public.background_jobs where not private.is_legacy_generic_automation_email(type,idempotency_key,payload) and
    (status='queued' or status='failed' or (status='running' and locked_at<now()-interval '10 minutes'))
    and run_at<=now() and attempts<max_attempts order by run_at
    limit greatest(1,least(p_limit,50)) for update skip locked)
 returning j.*;
end;
$$;
create or replace function public.complete_job(p_job_id uuid,p_ok boolean,p_error text default null)
returns void language plpgsql security definer set search_path='' as $$
begin
 update public.background_jobs set
   status=case when p_ok then 'succeeded'
     when private.is_legacy_generic_automation_email(type,idempotency_key,payload) or attempts>=max_attempts then 'dead' else 'failed' end,
   last_error=case when p_ok then null when private.is_legacy_generic_automation_email(type,idempotency_key,payload)
     then 'Generic automation email held: reviewed activation authority unavailable' else left(p_error,2000) end,
   completed_at=case when p_ok then now() else null end,
   run_at=case when p_ok or private.is_legacy_generic_automation_email(type,idempotency_key,payload) then run_at
     else now()+make_interval(secs=>least(3600,30*power(2,attempts)::int)) end,
   locked_at=null,locked_by=null where id=p_job_id;
end;
$$;
create or replace function public.retry_job(p_job_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not private.has_platform_permission('integrations.manage') then perform private.forbid(); end if;
 if exists(select 1 from public.background_jobs where id=p_job_id
   and private.is_legacy_generic_automation_email(type,idempotency_key,payload)) then
   perform private.fail('Generic automation email requires reviewed activation; retry is unavailable.');
 end if;
 update public.background_jobs set status='queued',attempts=0,run_at=now(),last_error=null
 where id=p_job_id and status in ('failed','dead');
 if not found then perform private.fail('Only failed jobs can be retried.'); end if;
 perform private.log_audit('platform',null,'job.retried','background_jobs',p_job_id,null,null);
end;
$$;
revoke execute on function public.claim_jobs(text,int),public.complete_job(uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.claim_jobs(text,int),public.complete_job(uuid,boolean,text) to service_role;
