-- Branch-local schedule is optional metadata; NULL inherits organization hours.
-- Existing events and automations are not retimed.
alter table public.workspace_branches add column business_hours jsonb;
create function public.workspace_branch_save_hours(p_org uuid,p_branch uuid,p_expected timestamptz,p_days integer[] default null,p_start text default null,p_end text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare target public.workspace_branches; schedule jsonb;
begin
 if coalesce((select auth.jwt())->>'aal','')<>'aal2'
  or private.crm_allowed(p_org,'team','team.read',false) is not true
  or private.crm_allowed(p_org,'team','team.manage',true) is not true
  or private.permission_scope(p_org,'team.manage') is distinct from 'all'::public.record_scope then perform private.forbid(); end if;
 if p_expected is null then return jsonb_build_object('status','invalid'); end if;
 if p_days is null and p_start is null and p_end is null then schedule:=null;
 else
  if p_days is null or array_ndims(p_days) is distinct from 1 or cardinality(p_days) not between 1 and 7
   or exists(select 1 from unnest(p_days) d where d is null or d not between 0 and 6)
   or (select count(distinct d) from unnest(p_days) d)<>cardinality(p_days)
   or (p_start ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and p_end ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and p_end collate "C" > p_start collate "C") is not true
  then return jsonb_build_object('status','invalid'); end if;
  schedule:=jsonb_build_object('start',p_start,'end',p_end,'days',(select jsonb_agg(d order by d) from unnest(p_days) d));
 end if;
 perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
 if private.crm_allowed(p_org,'team','team.manage',true) is not true or private.permission_scope(p_org,'team.manage') is distinct from 'all'::public.record_scope then perform private.forbid(); end if;
 select * into target from public.workspace_branches where organization_id=p_org and id=p_branch for update;
 if not found then perform private.forbid(); end if;
 if target.archived_at is not null then return jsonb_build_object('status','invalid'); end if;
 if target.updated_at is distinct from p_expected then return jsonb_build_object('status','stale'); end if;
 if target.business_hours is not distinct from schedule then return jsonb_build_object('status','saved'); end if;
 update public.workspace_branches set business_hours=schedule where organization_id=p_org and id=p_branch;
 perform private.log_audit('organization',p_org,'workspace.branch_hours_updated','workspace_branches',p_branch,null,jsonb_build_object('override',schedule is not null));
 return jsonb_build_object('status','saved');
end; $$;
revoke all on function public.workspace_branch_save_hours(uuid,uuid,timestamptz,integer[],text,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_branch_save_hours(uuid,uuid,timestamptz,integer[],text,text) to authenticated;