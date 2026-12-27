-- Explicit account-scoped runs only. There is no background scheduler or delivery here.
create table private.workspace_builder_runs(
 id uuid primary key default gen_random_uuid(),
 definition_id uuid not null references private.workspace_builder_definitions(id) on delete cascade,
 request_id uuid not null,
 ran_at timestamptz not null default statement_timestamp(),
 unique(definition_id,request_id)
);
create index workspace_builder_runs_recent on private.workspace_builder_runs(definition_id,ran_at desc,id desc);
alter table private.workspace_builder_runs enable row level security;
revoke all on private.workspace_builder_runs from public,anon,authenticated,service_role;

create function public.record_workspace_builder_run(p_org uuid,p_definition uuid,p_request_id uuid)
returns text language plpgsql security definer set search_path='' as $run$
declare d private.workspace_builder_definitions%rowtype; result jsonb;
begin
 perform private.require_workspace_builder_definitions(p_org);
 if p_request_id is null then raise exception 'Invalid run request' using errcode='22023'; end if;
 select * into d from private.workspace_builder_definitions
   where id=p_definition and organization_id=p_org and user_id=(select auth.uid()) for update;
 if not found then return 'not_found'; end if;
 perform private.workspace_validate_builder_definition(p_org,d.dataset,d.metrics,d.start_date,d.end_date);
 if exists(select 1 from private.workspace_builder_runs where definition_id=d.id and request_id=p_request_id)
   then return 'already_recorded'; end if;
 result:=public.preview_workspace_custom_report(p_org,d.dataset,d.metrics,d.start_date,d.end_date);
 if result is null or jsonb_typeof(result->'rows') is distinct from 'array'
   or jsonb_typeof(result->'truncated') is distinct from 'boolean' then return 'unavailable'; end if;
 insert into private.workspace_builder_runs(definition_id,request_id) values(d.id,p_request_id);
 delete from private.workspace_builder_runs where id in (
  select id from private.workspace_builder_runs where definition_id=d.id
  order by ran_at desc,id desc offset 10);
 return 'recorded';
end;
$run$;

create function public.workspace_builder_run_history(p_org uuid,p_definition uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $run$
declare d private.workspace_builder_definitions%rowtype;
begin
 perform private.require_workspace_builder_definitions(p_org);
 select * into d from private.workspace_builder_definitions
   where id=p_definition and organization_id=p_org and user_id=(select auth.uid());
 if not found then return null; end if;
 -- Historic counts are still protected when dataset or field access changes.
 perform private.workspace_validate_builder_definition(p_org,d.dataset,d.metrics,d.start_date,d.end_date);
 return coalesce((select jsonb_agg(to_jsonb(q) order by q.ran_at desc,q.id desc) from
  (select id,ran_at from private.workspace_builder_runs
   where definition_id=d.id order by ran_at desc,id desc limit 10) q),'[]'::jsonb);
end;
$run$;
revoke all on function public.record_workspace_builder_run(uuid,uuid,uuid),public.workspace_builder_run_history(uuid,uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.record_workspace_builder_run(uuid,uuid,uuid),public.workspace_builder_run_history(uuid,uuid)
  to authenticated;
