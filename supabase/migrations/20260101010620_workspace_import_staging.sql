-- Spreadsheet staging carries raw uploaded data; keep it uploader-only and
-- make Data API rights explicit without granting broader CRM-table privileges.
create function private.workspace_import_allowed(p_org uuid, p_entity text, p_write boolean)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(
    private.crm_allowed(
      p_org,
      case p_entity when 'company' then 'companies' else p_entity || 's' end,
      (case p_entity when 'company' then 'companies' else p_entity || 's' end) || '.import',
      p_write
    )
    and private.workspace_raw_crm_allowed(p_org, p_entity)
    and exists (
      select 1
      from public.organization_memberships m
      join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
      where m.organization_id=p_org and m.user_id=(select auth.uid())
        and m.status='active' and m.license_key='full'
        and (
          r.is_superuser or not exists (
            select 1 from public.field_permissions f
            where f.organization_id=p_org and f.role_id=r.id and f.entity=p_entity
              and f.access in ('hidden','read')
          )
        )
    ), false
  );
$$;
revoke all on function private.workspace_import_allowed(uuid,text,boolean) from public, anon, authenticated;
grant execute on function private.workspace_import_allowed(uuid,text,boolean) to authenticated;

drop policy import_jobs_select on public.import_jobs;
drop policy import_jobs_insert on public.import_jobs;
drop policy import_jobs_update on public.import_jobs;
drop policy import_rows_select on public.import_rows;
drop policy import_rows_insert on public.import_rows;
drop policy import_rows_update on public.import_rows;

create policy import_jobs_select on public.import_jobs for select to authenticated
  using (created_by=(select auth.uid()) and private.workspace_import_allowed(organization_id,entity,false));
create policy import_jobs_insert on public.import_jobs for insert to authenticated
  with check (created_by=(select auth.uid()) and private.workspace_import_allowed(organization_id,entity,true));
create policy import_jobs_update on public.import_jobs for update to authenticated
  using (created_by=(select auth.uid()) and private.workspace_import_allowed(organization_id,entity,true))
  with check (created_by=(select auth.uid()) and private.workspace_import_allowed(organization_id,entity,true));

create policy import_rows_select on public.import_rows for select to authenticated
  using (exists (
    select 1 from public.import_jobs j where j.id=job_id and j.organization_id=import_rows.organization_id
  ));
create policy import_rows_insert on public.import_rows for insert to authenticated
  with check (exists (
    select 1 from public.import_jobs j where j.id=job_id and j.organization_id=import_rows.organization_id
      and private.workspace_import_allowed(j.organization_id,j.entity,true)
  ));
create policy import_rows_update on public.import_rows for update to authenticated
  using (exists (
    select 1 from public.import_jobs j where j.id=job_id and j.organization_id=import_rows.organization_id
      and private.workspace_import_allowed(j.organization_id,j.entity,true)
  ))
  with check (exists (
    select 1 from public.import_jobs j where j.id=job_id and j.organization_id=import_rows.organization_id
      and private.workspace_import_allowed(j.organization_id,j.entity,true)
  ));

revoke all on public.import_jobs, public.import_rows from public, anon, authenticated;
grant select (id,organization_id,entity,file_kind,status,total_rows,valid_rows,invalid_rows,duplicate_rows,imported_rows,failed_rows,created_at,completed_at) on public.import_jobs to authenticated;
grant insert (organization_id,entity,file_name,file_kind,mapping,status,total_rows,valid_rows,invalid_rows,duplicate_rows,created_by) on public.import_jobs to authenticated;
grant update (status,imported_rows,failed_rows,completed_at) on public.import_jobs to authenticated;
grant select (id,organization_id,job_id,row_number,status,data) on public.import_rows to authenticated;
grant insert (organization_id,job_id,row_number,data,status,errors) on public.import_rows to authenticated;
grant update (status,errors,record_id) on public.import_rows to authenticated;

