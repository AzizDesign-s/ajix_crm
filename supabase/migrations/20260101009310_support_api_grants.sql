-- Explicit table access for the Support Desk; RLS still scopes each read/write.
do $$
declare target text;
begin
  foreach target in array array['support_tickets', 'support_messages', 'support_access_grants', 'platform_users', 'profiles']
  loop
    if not coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.' || target)), false) then
      raise exception 'Expected row-level security on public.%', target;
    end if;
  end loop;
end $$;

grant select on public.support_tickets, public.support_messages, public.support_access_grants to authenticated;
grant select (user_id, status) on public.platform_users to authenticated;
grant select (id, full_name) on public.profiles to authenticated;
grant update (status, priority, assigned_to, resolution, resolved_at) on public.support_tickets to authenticated;

-- Sending and queue transitions are one transaction. Customer access is the
-- same as the ticket RLS read policy, not implicitly inherited from staff read access.
create or replace function public.reply_support_ticket(p_ticket uuid, p_body text, p_internal boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_is_support boolean := private.has_platform_permission('support.read') and private.has_platform_permission('support.manage');
  v_ticket public.support_tickets%rowtype;
begin
  if v_user is null then perform private.forbid(); end if;
  select * into v_ticket from public.support_tickets where id = p_ticket for update;
  if not found then perform private.forbid(); end if;
  if not v_is_support and (
    coalesce(p_internal, true)
    or v_ticket.organization_id is null
    or not private.is_org_member(v_ticket.organization_id)
    or not (v_ticket.created_by is not distinct from v_user
      or private.has_permission(v_ticket.organization_id, 'settings.manage'))
  ) then
    perform private.forbid();
  end if;
  if v_ticket.status = 'closed' then perform private.fail('Reopen the ticket before replying.'); end if;
  if char_length(coalesce(btrim(p_body), '')) not between 1 and 10000 then
    perform private.fail('Enter a message between 1 and 10000 characters.');
  end if;
  insert into public.support_messages(ticket_id, author_id, body, is_internal)
  values (p_ticket, v_user, btrim(p_body), coalesce(p_internal, false));
  update public.support_tickets
  set
    status = case
      when p_internal then status
      when v_is_support and status in ('open', 'in_progress') then 'waiting_on_customer'
      when not v_is_support and status in ('waiting_on_customer', 'resolved') then 'open'
      else status
    end,
    resolved_at = case when not coalesce(p_internal, false) and not v_is_support and status = 'resolved'
      then null else resolved_at end
  where id = p_ticket;
end;
$$;

revoke insert on public.support_messages from public, anon, authenticated;
revoke execute on function public.reply_support_ticket(uuid,text,boolean) from public, anon;
grant execute on function public.reply_support_ticket(uuid,text,boolean) to authenticated;
