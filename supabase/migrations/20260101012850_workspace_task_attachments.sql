-- Task attachments reuse private CRM file storage, quotas and current task scope.
alter table public.attachments add column activity_id uuid;
alter table public.attachments add constraint attachments_activity_fk
  foreign key (organization_id,activity_id) references public.activities(organization_id,id) on delete cascade;
alter table public.attachments drop constraint attachments_check;
alter table public.attachments add constraint attachments_one_parent_check
  check(num_nonnulls(lead_id,contact_id,company_id,deal_id,quotation_id,product_id,activity_id)=1);
create index attachments_activity_idx on public.attachments(organization_id,activity_id,created_at desc,id)
  where activity_id is not null and deleted_at is null;

create function private.workspace_task_attachment_access(p_org uuid,p_id uuid,p_write boolean)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(private.has_full_workspace_membership(p_org),false)
   and private.workspace_field_visible(p_org,'activity','id') is true
   and private.workspace_field_visible(p_org,'activity','type') is true
   and exists(select 1 from public.activities a
    where a.organization_id=p_org and a.id=p_id and a.type='task' and a.deleted_at is null
      and private.crm_can(p_org,'activities','activities.read',a.owner_id,false)
      and (not p_write or (a.status in ('open','in_progress')
        and private.workspace_field_visible(p_org,'activity','status') is true
        and private.crm_can(p_org,'activities','activities.update',a.owner_id,true))));
$$;
revoke all on function private.workspace_task_attachment_access(uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function private.workspace_task_attachment_access(uuid,uuid,boolean) to authenticated;

create or replace function public.workspace_can_attach(p_org uuid,p_entity text,p_id uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select case when p_entity='activity' then private.workspace_task_attachment_access(p_org,p_id,true)
 else private.crm_parent_access(p_org,p_entity,p_id,true) end;
$$;

alter policy attachments_select on public.attachments using (private.org_can_read(organization_id)
 and case when activity_id is not null then private.workspace_task_attachment_access(organization_id,activity_id,false)
 else (private.parent_visible(lead_id,contact_id,company_id,deal_id,quotation_id)
 or (product_id is not null and private.crm_parent_access(organization_id,'product',product_id,false))) end);
alter policy attachments_insert on public.attachments with check (private.org_can_write(organization_id) and owner_id=(select auth.uid())
 and case
  when activity_id is not null then private.workspace_task_attachment_access(organization_id,activity_id,true)
    and storage_path like organization_id::text||'/activity/'||activity_id::text||'/%'
  when lead_id is not null then private.crm_parent_access(organization_id,'lead',lead_id,true) and storage_path like organization_id::text||'/lead/'||lead_id::text||'/%'
  when contact_id is not null then private.crm_parent_access(organization_id,'contact',contact_id,true) and storage_path like organization_id::text||'/contact/'||contact_id::text||'/%'
  when company_id is not null then private.crm_parent_access(organization_id,'company',company_id,true) and storage_path like organization_id::text||'/company/'||company_id::text||'/%'
  when deal_id is not null then private.crm_parent_access(organization_id,'deal',deal_id,true) and storage_path like organization_id::text||'/deal/'||deal_id::text||'/%'
  when quotation_id is not null then private.crm_parent_access(organization_id,'quotation',quotation_id,true) and storage_path like organization_id::text||'/quotation/'||quotation_id::text||'/%'
  when product_id is not null then private.crm_parent_access(organization_id,'product',product_id,true) and storage_path like organization_id::text||'/product/'||product_id::text||'/%'
  else false end);
alter policy attachments_update on public.attachments
 using(private.org_can_write(organization_id) and (owner_id=(select auth.uid()) or private.has_permission(organization_id,'settings.manage'))
       and (activity_id is null or private.workspace_task_attachment_access(organization_id,activity_id,true)))
 with check(private.org_can_write(organization_id)
       and (activity_id is null or private.workspace_task_attachment_access(organization_id,activity_id,true)));

grant select(activity_id),insert(activity_id) on public.attachments to authenticated;

alter policy crm_files_insert on storage.objects with check (
 bucket_id='crm-files' and private.org_can_write(private.try_uuid((storage.foldername(name))[1]))
 and case when (storage.foldername(name))[2]='activity'
   then private.workspace_task_attachment_access(private.try_uuid((storage.foldername(name))[1]),private.try_uuid((storage.foldername(name))[3]),true)
   else private.crm_parent_access(private.try_uuid((storage.foldername(name))[1]),(storage.foldername(name))[2],
        private.try_uuid((storage.foldername(name))[3]),true) end);
alter policy crm_files_delete on storage.objects using (
 bucket_id='crm-files' and exists(select 1 from public.attachments a where a.storage_path=name
  and private.has_full_workspace_membership(a.organization_id)
  and (a.owner_id=(select auth.uid()) or private.has_permission(a.organization_id,'settings.manage'))
  and (a.activity_id is null or private.workspace_task_attachment_access(a.organization_id,a.activity_id,true))));
