-- No historical inference. Newly created tickets are tracked; existing rows remain untracked.
alter table public.support_tickets
  add column response_tracking_started_at timestamptz,
  add column first_staff_public_reply_at timestamptz;
alter table public.support_tickets
  alter column response_tracking_started_at set default now();

-- Retains the original function owner's permissions and grants. The locked ticket
-- row serializes concurrent replies; the timestamp matches the committed message.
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
  v_message_at timestamptz;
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
  values (p_ticket, v_user, btrim(p_body), coalesce(p_internal, false))
  returning created_at into v_message_at;
  update public.support_tickets
  set
    first_staff_public_reply_at = case
      when v_ticket.response_tracking_started_at is not null
        and v_is_support and not coalesce(p_internal, false)
      then coalesce(first_staff_public_reply_at, v_message_at)
      else first_staff_public_reply_at
    end,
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
