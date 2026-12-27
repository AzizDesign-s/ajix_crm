-- PostgreSQL allows at most 255 repetitions in a pattern; the first version of this check could not run.
CREATE OR REPLACE FUNCTION public.workspace_display_copy(p_org uuid, p_choices jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=(select auth.uid());
begin
 if actor is null or private.has_full_workspace_membership(p_org) is not true or private.org_can_read(p_org) is not true then perform private.forbid(); end if;
 if p_choices='{}'::jsonb then
  delete from private.workspace_display_copies where organization_id=p_org and user_id=actor;
 elsif p_choices is not null then
  if jsonb_typeof(p_choices)<>'object' or octet_length(p_choices::text)>65536 then perform private.fail('Invalid display choices.'); end if;
  if (select count(*) from jsonb_object_keys(p_choices))>60 or exists(select 1 from jsonb_each(p_choices) e
    where jsonb_typeof(e.value)<>'string' or char_length(e.value#>>'{}')>8000
     or e.key !~ '^(theme|ajix-ui|ajix-formats|ajix-appearance-[a-z]{2,20}|ajix-(workspace-favorites|workspace-navigation-order|record-columns|record-widths-v1):.{1,255})$')
   then perform private.fail('Invalid display choices.'); end if;
  insert into private.workspace_display_copies values(p_org,actor,p_choices,now())
   on conflict(organization_id,user_id) do update set choices=excluded.choices,saved_at=excluded.saved_at;
 end if;
 return (select jsonb_build_object('choices',d.choices,'saved_at',d.saved_at) from private.workspace_display_copies d
  where d.organization_id=p_org and d.user_id=actor);
end; $function$

;
