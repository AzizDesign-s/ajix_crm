-- Optional per-line discount threshold. Existing always-approve policy remains independent.
create function public.workspace_discount_approval_threshold(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not coalesce(private.crm_allowed(p_org,'settings','settings.manage',false),false) then perform private.forbid(); end if;
 return (select jsonb_build_object('threshold',quotation_settings->>'discount_approval_threshold')
   from public.organization_settings where organization_id=p_org);
end; $$;
create function public.workspace_save_discount_approval_threshold(p_org uuid,p_threshold text)
returns void language plpgsql security definer set search_path='' as $$
declare threshold numeric; before_value text;
begin
 if not coalesce(private.crm_allowed(p_org,'settings','settings.manage',true),false) then perform private.forbid(); end if;
 if p_threshold is not null then
   if p_threshold !~ '^[0-9]{1,3}([.][0-9]{1,2})?$' then perform private.fail('Invalid approval threshold.'); end if;
   threshold:=p_threshold::numeric;
   if threshold<=0 or threshold>100 then perform private.fail('Invalid approval threshold.'); end if;
 end if;
 select quotation_settings->>'discount_approval_threshold' into before_value from public.organization_settings where organization_id=p_org for update;
 if not found then perform private.forbid(); end if;
 if before_value::numeric is not distinct from threshold then return; end if;
 update public.organization_settings
 set quotation_settings=case when threshold is null then quotation_settings-'discount_approval_threshold'
  else quotation_settings||jsonb_build_object('discount_approval_threshold',threshold) end,
  updated_by=(select auth.uid())
 where organization_id=p_org;
 perform private.log_audit('organization',p_org,'quotation.discount_threshold_changed','organization_settings',p_org,null,
    jsonb_build_object('threshold',threshold));
end; $$;
revoke all on function public.workspace_discount_approval_threshold(uuid),public.workspace_save_discount_approval_threshold(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_discount_approval_threshold(uuid),public.workspace_save_discount_approval_threshold(uuid,text) to authenticated;

create or replace function private.submit_quotation(p_quotation_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q public.quotations%rowtype;
  v_v public.quotation_versions%rowtype;
begin
  select * into v_q from public.quotations q where q.id = p_quotation_id and q.deleted_at is null for update;
  if not found then perform private.fail('Quotation not found.'); end if;
  if not private.crm_can(v_q.organization_id, 'quotations', 'quotations.update', v_q.owner_id, true) then
    perform private.forbid();
  end if;
  select * into v_v from public.quotation_versions v where v.id = v_q.current_version_id for update;
  if v_v.status not in ('draft', 'changes_requested') then
    perform private.fail('Only draft quotations can be submitted.');
  end if;
  if not exists (select 1 from public.quotation_items i where i.version_id = v_v.id) then
    perform private.fail('Add at least one line item before submitting.');
  end if;

  perform private.allow_workflow('quotation');
  if v_q.approval_required or exists (
    select 1 from public.organization_settings s
    join public.quotation_items i on i.organization_id=s.organization_id
    where s.organization_id=v_q.organization_id and i.version_id=v_v.id
      and i.discount_percent >= (s.quotation_settings->>'discount_approval_threshold')::numeric
  ) then
    update public.quotation_versions set status = 'pending_approval', submitted_by = (select auth.uid()), submitted_at = now() where id = v_v.id;
    update public.quotations set internal_status = 'pending_approval' where id = v_q.id;
    insert into public.quotation_approvals (organization_id, quotation_id, version_id, requested_by)
    values (v_q.organization_id, v_q.id, v_v.id, (select auth.uid()));
    perform private.notify_permission_holders(v_q.organization_id, 'quotations.approve', (select auth.uid()),
      'quotation.approval_requested', 'Approval requested: ' || v_q.quote_number, v_q.title, '/app/quotations/' || v_q.id);
    perform private.log_audit('organization', v_q.organization_id, 'quotation.submitted', 'quotations', v_q.id, null, jsonb_build_object('version', v_v.version_no));
    perform private.end_workflow('quotation');
    return 'pending_approval';
  end if;

  update public.quotation_versions set status = 'approved', is_locked = true, submitted_by = (select auth.uid()),
    submitted_at = now(), approved_at = now() where id = v_v.id;
  update public.quotations set internal_status = 'approved' where id = v_q.id;
  perform private.log_audit('organization', v_q.organization_id, 'quotation.finalized', 'quotations', v_q.id, null, jsonb_build_object('version', v_v.version_no));
  perform private.end_workflow('quotation');
  return 'approved';
end;
$$;
