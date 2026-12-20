-- A row UPDATE is intentional: an advisory lock or SELECT FOR UPDATE alone
-- cannot refresh a REPEATABLE READ snapshot after another removal commits.
create table private.platform_super_admin_guard (
  singleton boolean primary key default true check (singleton)
);
insert into private.platform_super_admin_guard default values;
alter table private.platform_super_admin_guard enable row level security;
revoke all on private.platform_super_admin_guard from public, anon, authenticated;

create or replace function private.guard_last_super_admin()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  -- A dormant Super Admin is not part of the protected active population.
  if old.status <> 'active'
    or not exists (select 1 from public.platform_roles r where r.id = old.role_id and r.key = 'super_admin') then
    return coalesce(new, old);
  end if;
  if tg_op = 'UPDATE' and new.status = 'active' and new.role_id = old.role_id then
    return new;
  end if;

  -- At READ COMMITTED the next query sees the previous remover's commit.
  -- At REPEATABLE READ / SERIALIZABLE a stale remover fails serialization.
  update private.platform_super_admin_guard set singleton = true where singleton;
  if not found or not exists (
    select 1 from public.platform_users pu join public.platform_roles r on r.id = pu.role_id
    where r.key = 'super_admin' and pu.status = 'active' and pu.user_id <> old.user_id
  ) then
    raise exception 'At least one active Super Admin is required.' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end;
$$;
