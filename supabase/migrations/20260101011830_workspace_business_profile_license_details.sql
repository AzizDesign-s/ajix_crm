-- Optional legal reference fields are stored only on the private business
-- profile. Revision checks protect simultaneous edits without updating modules.
alter table private.workspace_business_profiles
  add column revision integer not null default 0 check(revision>=0);

create function public.read_workspace_business_profile_revision(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not private.has_full_workspace_membership(p_org) or not private.crm_allowed(p_org,'settings','settings.manage',false)
 then perform private.forbid(); end if;
 return coalesce((select jsonb_build_object('details',b.details,'revision',b.revision)
   from private.workspace_business_profiles b where b.organization_id=p_org),
   jsonb_build_object('details','{}'::jsonb,'revision',0));
end;
$$;

create function private.apply_workspace_business_profile_patch(p_org uuid,p_patch jsonb,p_expected_revision int)
returns int language plpgsql security definer set search_path='' as $$
declare v_key text; v_value text; v_limit int; v_expiry date;
 v_old jsonb; v_new jsonb; v_changed jsonb; v_revision int;
begin
 if not private.has_full_workspace_membership(p_org) or not private.crm_allowed(p_org,'settings','settings.manage',true)
 then perform private.forbid(); end if;
 if jsonb_typeof(p_patch) is distinct from 'object' or octet_length(p_patch::text)>5000 then
   raise exception 'Invalid business profile patch' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
 if not private.has_full_workspace_membership(p_org) or not private.crm_allowed(p_org,'settings','settings.manage',true)
 then perform private.forbid(); end if;
 select b.details,b.revision into v_old,v_revision from private.workspace_business_profiles b where b.organization_id=p_org for update;
 v_old:=coalesce(v_old,'{}'); v_revision:=coalesce(v_revision,0); v_new:=v_old;
 if p_expected_revision is not null and p_expected_revision<>v_revision then
   raise exception 'Business profile changed; refresh first' using errcode='40001'; end if;
 for v_key,v_value in select key,value from jsonb_each_text(p_patch) loop
   v_limit:=case v_key when 'legal_name' then 160 when 'business_type' then 100 when 'company_size' then 16
     when 'trade_license_number' then 80 when 'billing_address' then 300
     when 'trade_license_authority' then 160 when 'trade_license_expiry' then 10 end;
   if v_limit is null or jsonb_typeof(p_patch->v_key) not in ('string','null') or char_length(v_value)>v_limit then
     raise exception 'Invalid business profile field' using errcode='22023'; end if;
   v_value:=nullif(btrim(v_value),'');
   if v_key='company_size' and v_value is not null and v_value not in ('1-10','11-50','51-200','201-500','501+') then
     raise exception 'Invalid company size' using errcode='22023'; end if;
   if v_key='trade_license_expiry' and v_value is not null then
     if v_value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or left(v_value,4)='0000' then
       raise exception 'Invalid trade license expiry date' using errcode='22023'; end if;
     begin
       v_expiry:=v_value::date;
     exception when datetime_field_overflow or invalid_datetime_format then
       raise exception 'Invalid trade license expiry date' using errcode='22023';
     end;
     if to_char(v_expiry,'YYYY-MM-DD')<>v_value then
       raise exception 'Invalid trade license expiry date' using errcode='22023'; end if;
   end if;
   if v_value is null then v_new:=v_new-v_key;
   else v_new:=v_new||jsonb_build_object(v_key,v_value); end if;
 end loop;
 if v_new=v_old then return v_revision; end if;
 select jsonb_agg(k order by k) into v_changed
 from (select jsonb_object_keys(v_old) k union select jsonb_object_keys(v_new) k) keys
 where (v_old->k) is distinct from (v_new->k);
 insert into private.workspace_business_profiles(organization_id,details,revision) values(p_org,v_new,v_revision+1)
 on conflict(organization_id) do update set details=excluded.details,revision=excluded.revision;
 perform private.log_audit('organization',p_org,'workspace.business_profile.updated','workspace_business_profile',p_org,
   'Business profile updated',jsonb_build_object('fields',v_changed));
 return v_revision+1;
end;
$$;

create function public.update_workspace_business_profile_revision(p_org uuid,p_patch jsonb,p_expected_revision int)
returns int language plpgsql security definer set search_path='' as $$
begin
 if not private.has_full_workspace_membership(p_org) or not private.crm_allowed(p_org,'settings','settings.manage',true)
 then perform private.forbid(); end if;
 if p_expected_revision is null or p_expected_revision<0 then
   raise exception 'A valid business profile revision is required' using errcode='22023'; end if;
 return private.apply_workspace_business_profile_patch(p_org,p_patch,p_expected_revision);
end;
$$;

-- Older clients may still patch their original fields, but cannot replace the
-- private profile or clobber the authority/expiry introduced by this migration.
create or replace function public.save_workspace_business_profile(p_org uuid,p_details jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not private.has_full_workspace_membership(p_org) or not private.crm_allowed(p_org,'settings','settings.manage',true)
 then perform private.forbid(); end if;
 if jsonb_typeof(p_details) is distinct from 'object'
   or p_details-array['legal_name','business_type','company_size','trade_license_number','billing_address']<>'{}'::jsonb then
   raise exception 'Invalid legacy business profile field' using errcode='22023'; end if;
 perform private.apply_workspace_business_profile_patch(p_org,p_details,null);
end;
$$;

-- Preserve the original read shape and permission semantics for old clients,
-- without adding the new private fields to their projection.
create or replace function public.read_workspace_business_profile(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not private.has_full_workspace_membership(p_org) or not private.crm_allowed(p_org,'settings','settings.manage',false)
 then perform private.forbid(); end if;
 return coalesce((select b.details-array['trade_license_authority','trade_license_expiry']
   from private.workspace_business_profiles b where b.organization_id=p_org),'{}');
end;
$$;

revoke all on function private.apply_workspace_business_profile_patch(uuid,jsonb,int),
 public.read_workspace_business_profile_revision(uuid),public.update_workspace_business_profile_revision(uuid,jsonb,int)
 from public,anon,authenticated,service_role;
grant execute on function public.read_workspace_business_profile_revision(uuid),
 public.update_workspace_business_profile_revision(uuid,jsonb,int) to authenticated;