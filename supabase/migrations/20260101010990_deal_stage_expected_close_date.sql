-- Enforce the existing optional expected-close-date requirement on every way of entering a stage.
-- Existing rows are intentionally not validated until they next enter a configured stage.
create function private.require_deal_stage_expected_close_date()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
begin
  if tg_op='UPDATE' then
    if new.stage_id is not distinct from old.stage_id
      and new.pipeline_id is not distinct from old.pipeline_id then return new; end if;
  end if;
  if (new.expected_close_date is null or not isfinite(new.expected_close_date))
    and exists (
      select 1 from public.pipeline_stages s
      where s.organization_id=new.organization_id and s.pipeline_id=new.pipeline_id and s.id=new.stage_id
        and s.required_fields @> array['expected_close_date']::text[]
    ) then
      raise exception 'Enter an expected close date before entering this stage.' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function private.require_deal_stage_expected_close_date() from public,anon,authenticated,service_role;
create trigger deals_require_stage_expected_close_date
before insert or update of stage_id,pipeline_id on public.deals
for each row execute function private.require_deal_stage_expected_close_date();
