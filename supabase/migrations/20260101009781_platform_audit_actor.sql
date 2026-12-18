-- Classify new platform staff events accurately; historical audit rows stay append-only.
create or replace function private.log_audit(
  p_scope text,
  p_org uuid,
  p_action text,
  p_entity_type text,
  p_entity_id uuid,
  p_summary text default null,
  p_changes jsonb default null,
  p_actor_type text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_logs (scope, organization_id, actor_id, actor_type, action, entity_type, entity_id, summary, changes, request_id)
  values (
    p_scope,
    p_org,
    auth.uid(),
    coalesce(p_actor_type, case
      when auth.uid() is null then 'system'
      when p_scope = 'platform' and private.is_platform_user() then 'platform'
      else 'user' end),
    p_action,
    p_entity_type,
    p_entity_id,
    p_summary,
    p_changes,
    nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-request-id'
  );
end;
$$;
