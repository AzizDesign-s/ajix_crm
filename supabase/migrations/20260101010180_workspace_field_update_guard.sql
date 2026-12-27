-- Enforce the editable field catalogue on database UPDATE, including ordinary
-- user calls that enter a SECURITY DEFINER workflow. This is not column read
-- enforcement, an INSERT policy, or a quotation-version policy.
create function private.enforce_workspace_field_update()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_role uuid;
  v_owner boolean;
  v_db_role text := coalesce(current_setting('role', true), '');
  v_claim text := coalesce((select auth.jwt())->>'role','');
  v_old jsonb := to_jsonb(old);
  v_new jsonb := to_jsonb(new);
  v_changed text[];
begin
  -- Scheduled trusted work is not a delegated customer action. Do not infer
  -- trust from current_user, which is the function owner inside a definer RPC.
  if v_db_role = 'service_role' and v_claim = 'service_role' then return new; end if;
  if v_actor is null and v_claim = '' and v_db_role not in ('authenticated','anon','service_role')
    and session_user in ('postgres','supabase_admin') then return new; end if;
  select array_agg(k) into v_changed
    from unnest(tg_argv[1:tg_nargs - 1]) as fields(k)
    where (v_old -> k) is distinct from (v_new -> k);
  if v_changed is null then return new; end if;

  select r.id, r.is_superuser into v_role, v_owner
    from public.organization_memberships m join public.organization_roles r
      on r.id = m.role_id and r.organization_id = m.organization_id
    where m.organization_id = old.organization_id and m.user_id = v_actor
      and m.status = 'active' and m.license_key = 'full' for share of m,r;
  if not found then perform private.forbid(); end if;

  if not v_owner and exists (
    select 1 from public.field_permissions f
      where f.organization_id = old.organization_id and f.role_id = v_role
        and f.entity = tg_argv[0] and f.field = any(v_changed)
        and f.access in ('hidden','read')
  ) then perform private.forbid('Your role cannot change one or more of these fields.'); end if;
  return new;
end;
$$;
revoke all on function private.enforce_workspace_field_update() from public, anon, authenticated, service_role;

create trigger zz_leads_field_update before update on public.leads for each row execute function
  private.enforce_workspace_field_update('lead','email','phone','whatsapp','estimated_value','score','description','owner_id');
create trigger zz_contacts_field_update before update on public.contacts for each row execute function
  private.enforce_workspace_field_update('contact','email','phone','whatsapp','owner_id');
create trigger zz_companies_field_update before update on public.companies for each row execute function
  private.enforce_workspace_field_update('company','annual_revenue','tax_registration_number','owner_id');
create trigger zz_deals_field_update before update on public.deals for each row execute function
  private.enforce_workspace_field_update('deal','value','probability','owner_id');
create trigger zz_products_field_update before update on public.products for each row execute function
  private.enforce_workspace_field_update('product','unit_price','max_discount_percent');
