-- Protected business fields on insert may hold only the server-safe empty/default value.
-- This supplements RLS and 10180; it does not remove direct column read grants.
create function private.enforce_workspace_field_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_role uuid;
  v_super boolean;
  v_db_role text := coalesce(current_setting('role',true),'');
  v_claim text := coalesce((select auth.jwt())->>'role','');
  v_new jsonb := to_jsonb(new);
  v_field text;
  v_value jsonb;
begin
  -- A role-authenticated provider JWT or a direct trusted administrative session.
  if v_db_role='service_role' and (v_claim='service_role' or (v_claim='' and session_user in ('postgres','supabase_admin'))) then return new; end if;
  if v_actor is null and v_claim='' and v_db_role not in ('authenticated','anon','service_role')
    and session_user in ('postgres','supabase_admin') then return new; end if;
  select r.id,r.is_superuser into v_role,v_super from public.organization_memberships m
    join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
    where m.organization_id=new.organization_id and m.user_id=v_actor and m.status='active' and m.license_key='full'
    for share of m,r;
  if not found then perform private.forbid(); end if;
  if v_super then return new; end if;
  for v_field in select f.field from public.field_permissions f
    where f.organization_id=new.organization_id and f.role_id=v_role and f.entity=tg_argv[0]
      and f.field=any(tg_argv[1:tg_nargs-1]) and f.access in ('hidden','read')
  loop
    v_value := v_new -> v_field;
    if v_field='owner_id' and (v_value is null or v_value='null'::jsonb or v_value=to_jsonb(v_actor)) then continue; end if;
    if ((tg_argv[0]='lead' and v_field='score') or (tg_argv[0]='deal' and v_field='value')
      or (tg_argv[0]='product' and v_field='unit_price')) and v_value='0'::jsonb then continue; end if;
    if v_value is not null and v_value <> 'null'::jsonb then
      perform private.forbid('Your role cannot set one or more of these fields.');
    end if;
    if tg_argv[0]='contact' and
      ((v_field='email' and v_new->'emails' <> '[]'::jsonb) or (v_field='phone' and v_new->'phones' <> '[]'::jsonb))
    then perform private.forbid('Your role cannot set one or more of these fields.'); end if;
  end loop;
  return new;
end; $$;
revoke all on function private.enforce_workspace_field_insert() from public,anon,authenticated,service_role;
create trigger zz_leads_field_insert before insert on public.leads for each row execute function
  private.enforce_workspace_field_insert('lead','email','phone','whatsapp','estimated_value','score','description','owner_id');
create trigger zz_contacts_field_insert before insert on public.contacts for each row execute function
  private.enforce_workspace_field_insert('contact','email','phone','whatsapp','owner_id');
create trigger zz_companies_field_insert before insert on public.companies for each row execute function
  private.enforce_workspace_field_insert('company','annual_revenue','tax_registration_number','owner_id');
create trigger zz_deals_field_insert before insert on public.deals for each row execute function
  private.enforce_workspace_field_insert('deal','value','probability','owner_id');
create trigger zz_products_field_insert before insert on public.products for each row execute function
  private.enforce_workspace_field_insert('product','unit_price','max_discount_percent');

