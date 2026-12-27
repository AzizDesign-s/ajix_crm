-- Organization setup checklist records explicit administrator review, not inferred completion.
-- It never activates a workspace, changes its plan, or issues invitations.
create table private.workspace_setup_steps (
 organization_id uuid not null references public.organizations(id) on delete cascade,
 step_key text not null check(step_key in ('profile','branding','business','sales','team','import','integrations','review')),
 state text not null check(state in ('reviewed','skipped')),
 updated_by uuid not null,
 updated_at timestamptz not null default now(),
 primary key(organization_id,step_key),
 check(step_key not in ('profile','business','review') or state='reviewed')
);
alter table private.workspace_setup_steps enable row level security;
revoke all on private.workspace_setup_steps from public,anon,authenticated,service_role;

create function public.read_workspace_setup(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_result jsonb;
begin
 if not private.crm_allowed(p_org,'settings','settings.manage',false) then perform private.forbid(); end if;
 select coalesce(jsonb_object_agg(step_key,state),'{}'::jsonb) into v_result
 from private.workspace_setup_steps where organization_id=p_org;
 return v_result;
end; $$;

create function public.save_workspace_setup_step(p_org uuid,p_step text,p_state text)
returns void language plpgsql volatile security definer set search_path='' as $$
declare v_previous text;
begin
 if not private.crm_allowed(p_org,'settings','settings.manage',true) then perform private.forbid(); end if;
 if p_step is null or p_step not in ('profile','branding','business','sales','team','import','integrations','review')
   or p_state is null or p_state not in ('reviewed','skipped','pending')
   or (p_step in ('profile','business','review') and p_state='skipped') then perform private.fail('Invalid setup checklist step.'); end if;
 if p_state='reviewed' and ((p_step='team' and not private.crm_allowed(p_org,'team','team.manage',true))
   or (p_step='import' and not private.crm_allowed(p_org,'leads','leads.import',true))
   or (p_step='sales' and not (private.crm_allowed(p_org,'pipelines','pipelines.manage',true) or private.crm_allowed(p_org,'settings','settings.manage',true))))
 then perform private.forbid(); end if;
 perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
 if not private.crm_allowed(p_org,'settings','settings.manage',true) then perform private.forbid(); end if;
 if p_step='review' and p_state='reviewed' and 2<> (select count(*) from private.workspace_setup_steps where organization_id=p_org and step_key in ('profile','business') and state='reviewed') then
   perform private.fail('Review required setup steps first.');
 end if;
 select state into v_previous from private.workspace_setup_steps where organization_id=p_org and step_key=p_step;
 if coalesce(v_previous,'pending')=p_state then return; end if;
 if p_state='pending' then
   delete from private.workspace_setup_steps where organization_id=p_org and step_key=p_step;
   if p_step in ('profile','business') then
     delete from private.workspace_setup_steps where organization_id=p_org and step_key='review';
   end if;
 else
   insert into private.workspace_setup_steps(organization_id,step_key,state,updated_by) values(p_org,p_step,p_state,(select auth.uid()))
   on conflict(organization_id,step_key) do update set state=excluded.state,updated_by=excluded.updated_by,updated_at=now();
 end if;
 perform private.log_audit('organization',p_org,'workspace.setup_review_updated','workspace_setup_steps',p_org,null,jsonb_build_object('step',p_step,'state',p_state));
end; $$;
revoke all on function public.read_workspace_setup(uuid),public.save_workspace_setup_step(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.read_workspace_setup(uuid),public.save_workspace_setup_step(uuid,text,text) to authenticated;
