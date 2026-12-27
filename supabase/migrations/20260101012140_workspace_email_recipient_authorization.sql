-- Linked email proof for one current, authorized CRM recipient; never sends email.
create function private.workspace_email_field_set_visible(p_org uuid,p_entity text)
returns boolean language sql stable security definer set search_path='' as $$
  select private.workspace_field_visible(p_org,p_entity,'id')
    and private.workspace_field_visible(p_org,p_entity,'full_name')
    and private.workspace_field_visible(p_org,p_entity,'first_name')
    and private.workspace_field_visible(p_org,p_entity,'last_name')
    and private.workspace_field_visible(p_org,p_entity,'email')
    and private.workspace_field_visible(p_org,p_entity,'email_normalized')
    and (p_entity<>'contact' or (
      private.workspace_field_visible(p_org,p_entity,'emails')
      and private.workspace_field_visible(p_org,p_entity,'extra_emails')
      and private.workspace_field_visible(p_org,p_entity,'do_not_contact')
    ));
$$;
revoke all on function private.workspace_email_field_set_visible(uuid,text) from public,anon,authenticated,service_role;

create function private.workspace_email_is_suppressed(p_org uuid,p_to text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.contacts c where c.organization_id=p_org and c.deleted_at is null and c.do_not_contact
      and (c.email_normalized=p_to or exists (
        select 1 from jsonb_array_elements(c.emails) e(value)
        where jsonb_typeof(e.value)='string' and private.normalize_email(e.value#>>'{}')=p_to
      ))
  );
$$;
revoke all on function private.workspace_email_is_suppressed(uuid,text) from public,anon,authenticated,service_role;

create function public.workspace_email_recipient_check(
  p_org uuid,p_to text,p_lead uuid default null,p_contact uuid default null,p_template uuid default null
)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_to text:=private.normalize_email(p_to); person jsonb;
begin
  if not exists(select 1 from public.organization_memberships m where m.organization_id=p_org
    and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full')
    or private.crm_allowed(p_org,'communication','communication.send',true) is not true
    or v_to is null or char_length(v_to)>254 or v_to !~ '^[^@[:space:],<>]+@[^@[:space:],<>]+[.][^@[:space:],<>]+$'
    or (p_lead is not null and p_contact is not null) then return null; end if;
  if p_template is not null and not exists(select 1 from public.email_templates t
    where t.organization_id=p_org and t.id=p_template and t.is_active) then return null; end if;
  if private.workspace_email_is_suppressed(p_org,v_to) then return null; end if;

  if p_lead is not null then
    if private.workspace_email_field_set_visible(p_org,'lead') is not true
      or exists (select 1 from public.contacts c where c.organization_id=p_org and c.source_lead_id=p_lead
        and c.deleted_at is null and c.do_not_contact) then return null; end if;
    select jsonb_build_object('firstName',l.first_name,'lastName',l.last_name,'fullName',l.full_name,
      'company',case when private.workspace_field_visible(p_org,'lead','company_name') then l.company_name end)
      into person
      from public.leads l where l.organization_id=p_org and l.id=p_lead and l.deleted_at is null
        and l.archived_at is null and l.converted_at is null and l.email_normalized=v_to
        and private.crm_can(p_org,'leads','leads.read',l.owner_id,false);
  elsif p_contact is not null then
    if private.workspace_email_field_set_visible(p_org,'contact') is not true then return null; end if;
    select jsonb_build_object('firstName',c.first_name,'lastName',c.last_name,'fullName',c.full_name,
      'company',case when private.workspace_field_visible(p_org,'contact','company_id')
        and private.workspace_field_visible(p_org,'company','name') then company.name end)
      into person
      from public.contacts c left join public.companies company
        on company.organization_id=c.organization_id and company.id=c.company_id and company.deleted_at is null
          and private.crm_can(p_org,'companies','companies.read',company.owner_id,false)
      where c.organization_id=p_org and c.id=p_contact and c.deleted_at is null and not c.do_not_contact
        and c.email_normalized=v_to and private.crm_can(p_org,'contacts','contacts.read',c.owner_id,false);
  else
    person:=jsonb_build_object('firstName',null,'lastName',null,'fullName',null,'company',null);
  end if;
  if person is null then return null; end if;
  return person || jsonb_build_object('to',v_to);
end; $$;
revoke all on function public.workspace_email_recipient_check(uuid,text,uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_email_recipient_check(uuid,text,uuid,uuid,uuid) to authenticated;

create function public.workspace_email_recipient_options(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not exists(select 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=(select auth.uid())
    and m.status='active' and m.license_key='full') or private.crm_allowed(p_org,'communication','communication.read',false) is not true
    or private.crm_allowed(p_org,'communication','communication.send',true) is not true then return null; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('kind',x.kind,'id',x.id,'name',x.full_name,'email',x.email_normalized)
    order by x.kind,x.updated_at desc,x.id) from (
    (select 'contact' as kind,c.id,c.full_name,c.email_normalized,c.updated_at
      from public.contacts c where c.organization_id=p_org and c.deleted_at is null and not c.do_not_contact
        and c.email_normalized is not null and char_length(c.email_normalized)<=254
        and private.workspace_email_field_set_visible(p_org,'contact')
        and private.crm_can(p_org,'contacts','contacts.read',c.owner_id,false)
      order by c.updated_at desc,c.id limit 200)
    union all
    (select 'lead' as kind,l.id,l.full_name,l.email_normalized,l.updated_at
      from public.leads l where l.organization_id=p_org and l.deleted_at is null and l.archived_at is null
        and l.converted_at is null and l.email_normalized is not null and char_length(l.email_normalized)<=254
        and private.workspace_email_field_set_visible(p_org,'lead')
        and private.crm_can(p_org,'leads','leads.read',l.owner_id,false)
      order by l.updated_at desc,l.id limit 200)
  ) x where not private.workspace_email_is_suppressed(p_org,x.email_normalized)
    and (x.kind<>'lead' or not exists(
      select 1 from public.contacts c where c.organization_id=p_org and c.source_lead_id=x.id
        and c.deleted_at is null and c.do_not_contact
    ))),'[]'::jsonb);
end; $$;
revoke all on function public.workspace_email_recipient_options(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_email_recipient_options(uuid) to authenticated;
