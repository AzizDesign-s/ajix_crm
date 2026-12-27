-- Reuse contacts.emails/phones; enforce permissions and validation on new authenticated changes only.
-- Existing unchanged JSON is not rewritten or backfilled.
create function private.normalize_contact_secondary_methods(p_values jsonb,p_kind text)
returns jsonb language plpgsql immutable set search_path='' as $$
declare item jsonb; val text; digits text; result text[]:='{}';
begin
  if jsonb_typeof(p_values) is distinct from 'array' or octet_length(p_values::text)>16000 then
    raise exception using errcode='22023',message='Invalid secondary contact methods';
  end if;
  for item in select value from jsonb_array_elements(p_values) loop
    if jsonb_typeof(item)<>'string' then raise exception using errcode='22023',message='Invalid secondary contact method'; end if;
    val:=btrim(item#>>'{}');
    if p_kind='email' then
      val:=lower(val);
      if char_length(val)>254 or val !~ '^[A-Za-z0-9.!#$%&''*+/=?^_`{|}~-]+@[A-Za-z0-9-]+([.][A-Za-z0-9-]+)+$'
        then raise exception using errcode='22023',message='Invalid secondary email'; end if;
    else
      digits:=private.normalize_phone(val);
      if val !~ '^[+]?[0-9 ()-]{7,30}$' or digits is null or char_length(digits) not between 7 and 15
        then raise exception using errcode='22023',message='Invalid secondary phone'; end if;
      val:=case when val like '+%' then '+' else '' end||digits;
    end if;
    if not val=any(result) then result:=array_append(result,val); end if;
    if cardinality(result)>10 then raise exception using errcode='22023',message='Too many secondary contact methods'; end if;
  end loop;
  return to_jsonb(result);
end; $$;
revoke all on function private.normalize_contact_secondary_methods(jsonb,text) from public,anon,authenticated,service_role;

create function private.enforce_contact_secondary_methods()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  v_actor uuid := (select auth.uid()); v_role uuid; v_super boolean;
  v_db_role text:=coalesce(current_setting('role',true),''); v_claim text:=coalesce((select auth.jwt())->>'role','');
  v_email boolean; v_phone boolean;
begin
  if v_db_role='service_role' and v_claim='service_role' then return new; end if;
  if v_actor is null and v_claim='' and v_db_role not in ('authenticated','anon','service_role')
     and session_user in ('postgres','supabase_admin') then return new; end if;
  if tg_op='INSERT' then
    v_email:=new.emails is distinct from '[]'::jsonb;
    v_phone:=new.phones is distinct from '[]'::jsonb;
  else
    v_email:=new.emails is distinct from old.emails;
    v_phone:=new.phones is distinct from old.phones;
  end if;
  if not (v_email or v_phone) then return new; end if;
  select r.id,r.is_superuser into v_role,v_super from public.organization_memberships m join public.organization_roles r
    on r.id=m.role_id and r.organization_id=m.organization_id where m.organization_id=new.organization_id
    and m.user_id=v_actor and m.status='active' and m.license_key='full' for share of m,r;
  if not found then perform private.forbid(); end if;
  if not v_super and exists(select 1 from public.field_permissions f where f.organization_id=new.organization_id
    and f.role_id=v_role and f.entity='contact' and f.access in ('read','hidden')
    and ((v_email and f.field in ('email','emails','extra_emails','email_normalized'))
      or (v_phone and f.field in ('phone','phones','extra_phones','phone_normalized','whatsapp'))))
    then perform private.forbid(); end if;
  if v_email then new.emails:=private.normalize_contact_secondary_methods(new.emails,'email'); end if;
  if v_phone then new.phones:=private.normalize_contact_secondary_methods(new.phones,'phone'); end if;
  return new;
end; $$;
revoke all on function private.enforce_contact_secondary_methods() from public,anon,authenticated,service_role;
create trigger zz_contacts_secondary_methods before insert or update on public.contacts for each row execute function private.enforce_contact_secondary_methods();

