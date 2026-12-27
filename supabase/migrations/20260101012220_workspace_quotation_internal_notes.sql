-- Update policy applies to the private internal note only. Customer notes and PDF fields stay unchanged.
revoke select on table public.quotation_versions from public,anon,authenticated;
revoke select(internal_notes) on table public.quotation_versions from public,anon,authenticated;
grant select(id,organization_id,quotation_id,version_no,status,is_locked,issue_date,valid_until,terms,customer_notes,
  subtotal,discount_total,tax_total,total,submitted_by,submitted_at,approved_by,approved_at,created_by,created_at,updated_at)
  on public.quotation_versions to authenticated;

create function private.workspace_quotation_note_access(p_org uuid,p_write boolean)
returns boolean language sql stable security definer set search_path='' as $$
  select private.workspace_field_visible(p_org,'quotation','internal_notes') and (not p_write or not exists(
    select 1 from public.organization_memberships m join public.organization_roles r
      on r.organization_id=m.organization_id and r.id=m.role_id
    join public.field_permissions f on f.organization_id=m.organization_id and f.role_id=m.role_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and not r.is_superuser
      and f.entity='quotation' and f.field='internal_notes' and f.access='read'
  ));
$$;
revoke all on function private.workspace_quotation_note_access(uuid,boolean) from public,anon,authenticated,service_role;

create function public.workspace_quotation_internal_note(p_org uuid,p_quote uuid,p_version uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('note',v.internal_notes,'canEdit',
      v.id=q.current_version_id and not v.is_locked and v.status in ('draft','changes_requested')
      and private.workspace_quotation_note_access(p_org,true) and private.quotation_pricing_allowed(p_org,true)
      and private.crm_can(p_org,'quotations','quotations.update',q.owner_id,true))
  from public.quotations q join public.quotation_versions v on v.organization_id=q.organization_id and v.quotation_id=q.id
  where q.organization_id=p_org and q.id=p_quote and q.deleted_at is null and v.id=p_version
    and private.quotation_pricing_allowed(p_org,false)
    and (private.crm_can(p_org,'quotations','quotations.read',q.owner_id,false)
      or private.crm_can(p_org,'quotations','quotations.approve',q.owner_id,false))
    and (private.crm_can(p_org,'quotations','quotations.update',q.owner_id,true) or exists(
      select 1 from public.organization_memberships m join public.field_permissions f
        on f.organization_id=m.organization_id and f.role_id=m.role_id
      where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active'
        and m.license_key='full' and f.entity='quotation' and f.field='internal_notes' and f.access='read'
    ))
    and private.workspace_quotation_note_access(p_org,false);
$$;
revoke all on function public.workspace_quotation_internal_note(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_quotation_internal_note(uuid,uuid,uuid) to authenticated;

create function private.require_quotation_note_input(p_org uuid,p_payload jsonb)
returns void language plpgsql stable security definer set search_path='' as $$
begin
  if not coalesce(p_payload?'internal_notes',false) then return; end if;
  if private.workspace_quotation_note_access(p_org,true) is not true then perform private.forbid(); end if;
  if jsonb_typeof(p_payload->'internal_notes') not in ('string','null')
    or char_length(p_payload->>'internal_notes')>5000 then perform private.fail('Invalid internal quotation note.'); end if;
end; $$;
revoke all on function private.require_quotation_note_input(uuid,jsonb) from public,anon,authenticated,service_role;

create or replace function public.create_quotation(p_org uuid,p_payload jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
begin
  if not private.quotation_pricing_allowed(p_org,true) then perform private.forbid(); end if;
  perform private.require_quotation_note_input(p_org,p_payload);
  return private.create_quotation(p_org,p_payload);
end; $$;

create or replace function public.save_quotation_draft(p_quotation_id uuid,p_payload jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare v_org uuid;
begin
  perform private.require_quotation_pricing(p_quotation_id,true);
  select q.organization_id into v_org from public.quotations q where q.id=p_quotation_id and q.deleted_at is null
    and private.crm_can(q.organization_id,'quotations','quotations.update',q.owner_id,true) for update;
  if not found then perform private.forbid(); end if;
  perform private.require_quotation_note_input(v_org,p_payload);
  perform private.save_quotation_draft(p_quotation_id,p_payload);
end; $$;

-- Revision still carries the existing note blindly. The optional reason is new note content.
-- Do not copy that free text into the broad audit summary for future revisions.
create or replace function private.create_quotation_revision(p_quotation_id uuid, p_reason text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q public.quotations%rowtype;
  v_v public.quotation_versions%rowtype;
  v_new_id uuid;
begin
  select * into v_q from public.quotations q where q.id = p_quotation_id and q.deleted_at is null for update;
  if not found then perform private.fail('Quotation not found.'); end if;
  if not private.crm_can(v_q.organization_id, 'quotations', 'quotations.update', v_q.owner_id, true) then
    perform private.forbid();
  end if;
  if v_q.customer_status = 'accepted' then
    perform private.fail('Accepted quotations cannot be revised.');
  end if;
  select * into v_v from public.quotation_versions v where v.id = v_q.current_version_id for update;
  if v_v.status in ('draft', 'changes_requested') then
    perform private.fail('The current version is still editable; no revision is needed.');
  end if;
  if v_v.status = 'pending_approval' then
    perform private.fail('Wait for the pending approval decision before creating a revision.');
  end if;

  perform private.allow_workflow('quotation');
  insert into public.quotation_versions (organization_id, quotation_id, version_no, issue_date, valid_until, terms, customer_notes, internal_notes, created_by)
  values (v_q.organization_id, v_q.id, v_q.latest_version_no + 1, current_date,
          current_date + greatest(coalesce(v_v.valid_until - v_v.issue_date, 30), 1),
          v_v.terms, v_v.customer_notes,
          case when p_reason is null then v_v.internal_notes else concat_ws(E'\n', v_v.internal_notes, 'Revision reason: ' || p_reason) end,
          (select auth.uid()))
  returning id into v_new_id;

  insert into public.quotation_items (organization_id, version_id, product_id, item_type, name, description, quantity, unit, unit_price, discount_percent, tax_rate, tax_category, sort_order)
  select organization_id, v_new_id, product_id, item_type, name, description, quantity, unit, unit_price, discount_percent, tax_rate, tax_category, sort_order
  from public.quotation_items where version_id = v_v.id;

  update public.quotation_versions set status = 'superseded' where id = v_v.id;
  update public.quotations set current_version_id = v_new_id, latest_version_no = v_q.latest_version_no + 1,
    internal_status = 'draft', customer_status = 'not_sent', sent_at = null, responded_at = null
  where id = v_q.id;

  perform private.log_audit('organization', v_q.organization_id, 'quotation.revised', 'quotations', v_q.id, null,
    jsonb_build_object('from_version', v_v.version_no, 'to_version', v_q.latest_version_no + 1));
  perform private.end_workflow('quotation');
  return v_new_id;
end;
$$;

create or replace function public.create_quotation_revision(p_quotation_id uuid,p_reason text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_org uuid;
begin
  perform private.require_quotation_pricing(p_quotation_id,true);
  select q.organization_id into v_org from public.quotations q where q.id=p_quotation_id and q.deleted_at is null
    and private.crm_can(q.organization_id,'quotations','quotations.update',q.owner_id,true) for update;
  if not found then perform private.forbid(); end if;
  if p_reason is not null then
    if private.workspace_quotation_note_access(v_org,true) is not true then perform private.forbid(); end if;
    if char_length(p_reason)>1000 then perform private.fail('Invalid revision reason.'); end if;
  end if;
  return private.create_quotation_revision(p_quotation_id,p_reason);
end; $$;

-- Historical revision reasons may already be duplicated as audit summaries.
create policy quotation_note_audit_scope on public.audit_logs as restrictive for select to authenticated using (
  scope<>'organization' or action<>'quotation.revised' or summary is null
  or private.has_platform_permission('audit.read')
  or private.workspace_field_visible(organization_id,'quotation','internal_notes')
);
