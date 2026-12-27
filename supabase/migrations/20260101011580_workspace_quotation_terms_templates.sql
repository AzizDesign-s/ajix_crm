-- Reuse the dormant table; exclude legacy rows and all customer notes/item content from the new API.
alter table public.quotation_templates add column name_ar text;
revoke all on public.quotation_templates from public,anon,authenticated;
create function public.workspace_quote_terms_templates(p_org uuid)
returns table(id uuid,name text,name_ar text,terms text,validity_days integer)
language plpgsql stable security definer set search_path='' as $$
begin
 if not coalesce(private.crm_allowed(p_org,'settings','settings.manage',false),false)
  and not (coalesce(private.crm_can(p_org,'quotations','quotations.create',(select auth.uid()),true),false)
    and private.quotation_pricing_allowed(p_org,true))
 then perform private.forbid(); end if;
 return query select t.id,t.name,t.name_ar,t.terms,t.validity_days
   from public.quotation_templates t where t.organization_id=p_org and t.name_ar is not null
   order by t.name,t.id limit 10;
end; $$;
create function public.workspace_write_quote_terms_template(
  p_org uuid,p_id uuid,p_action text,p_name text,p_name_ar text,p_terms text,p_validity integer
) returns void language plpgsql security definer set search_path='' as $$
declare affected uuid;
begin
 if not coalesce(private.crm_allowed(p_org,'settings','settings.manage',true),false)
   or not coalesce(private.crm_allowed(p_org,'quotations','quotations.manage',true),false) then perform private.forbid(); end if;
 if p_action='delete' then
   delete from public.quotation_templates where id=p_id and organization_id=p_org and name_ar is not null returning id into affected;
 elsif p_action='save' then
   if (char_length(btrim(p_name)) between 1 and 80 and char_length(btrim(p_name_ar)) between 1 and 80
     and p_validity between 1 and 365 and char_length(coalesce(p_terms,''))<=5000) is not true
     or p_name ~ '[[:cntrl:]]' or p_name_ar ~ '[[:cntrl:]]'
     then perform private.fail('Invalid quotation template.'); end if;
   perform 1 from public.organizations where id=p_org for update;
   if p_id is null then
     if (select count(*) from public.quotation_templates where organization_id=p_org and name_ar is not null)>=10
       then perform private.fail('Quotation template limit reached.'); end if;
     insert into public.quotation_templates(organization_id,name,name_ar,terms,validity_days,created_by)
       values(p_org,btrim(p_name),btrim(p_name_ar),coalesce(p_terms,''),p_validity,(select auth.uid())) returning id into affected;
   else
     update public.quotation_templates set name=btrim(p_name),name_ar=btrim(p_name_ar),terms=coalesce(p_terms,''),validity_days=p_validity
       where id=p_id and organization_id=p_org and name_ar is not null returning id into affected;
   end if;
 else perform private.fail('Invalid quotation template action.');
 end if;
 if affected is null then perform private.forbid(); end if;
 perform private.log_audit('organization',p_org,'quotation.terms_template_'||p_action,'quotation_templates',affected,null,null);
end; $$;
revoke all on function public.workspace_quote_terms_templates(uuid),public.workspace_write_quote_terms_template(uuid,uuid,text,text,text,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.workspace_quote_terms_templates(uuid),public.workspace_write_quote_terms_template(uuid,uuid,text,text,text,text,integer) to authenticated;
