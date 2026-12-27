-- Keep search's quotation summary at the same visibility as the raw quote and approval inbox.
-- The projection drives both its search predicates and rendered sublabels.
create or replace function private.workspace_remove_hidden_projection(
  p_org uuid,p_role uuid,p_entity text,p_superuser boolean,p_value jsonb
)
returns jsonb language sql stable security definer set search_path = '' as $$
  with hidden as (
    select f.field from public.field_permissions f where f.organization_id=p_org
      and f.role_id=p_role and f.entity=p_entity and f.access='hidden'
  )
  select case when p_superuser then p_value else p_value - array(
    select field from hidden
    union
    select 'title'::text
      where p_entity='quotation' and private.quotation_raw_visible(p_org) is not true
    union
    select unnest(array['full_name','first_name','last_name'])
      where p_entity in ('lead','contact') and exists (select 1 from hidden where field in ('full_name','first_name','last_name'))
    union
    -- Contact identifiers can be represented in multiple equivalent columns.
    select unnest(array['phone','phones','phone_normalized','whatsapp'])
      where p_entity='contact' and exists (select 1 from hidden where field in ('phone','phones','phone_normalized','whatsapp'))
    union
    select unnest(array['email','emails','email_normalized'])
      where p_entity='contact' and exists (select 1 from hidden where field in ('email','emails','email_normalized'))
  ) end;
$$;
