# Last active Super Admin concurrency acceptance

Use **only a fresh disposable local database** with the Supabase stub, all
migrations, and developer seed (see `reset-db.sh`). Never use hosted or
production credentials. Use the local database owner in two psql terminals.
Reset the disposable database before each case below.

In terminal A, prepare the second active administrator:

```sql
insert into auth.users (email) values ('guard-second@example.test');
insert into public.platform_users (user_id, role_id, status)
select u.id, r.id, 'active'
from auth.users u cross join public.platform_roles r
where u.email = 'guard-second@example.test' and r.key = 'super_admin';
```

Confirm that exactly two active Super Admins exist, not merely two users with
the role:

```sql
select count(*) from public.platform_users u join public.platform_roles r on r.id = u.role_id
where u.status = 'active' and r.key = 'super_admin';
```

In A:

```sql
begin;
update public.platform_users set status = 'deactivated'
where user_id = (select id from auth.users where email = 'admin@ajix.dev');
-- Leave this transaction open.
```

In B:

```sql
begin isolation level read committed;
set local statement_timeout = '30s';
delete from public.platform_users
where user_id = (select id from auth.users where email = 'guard-second@example.test');
-- This should wait while A is open. Now COMMIT in A, not in B.
```

B must fail with SQLSTATE `P0001` and "At least one active Super Admin is
required." Use `\errverbose` in B to check SQLSTATE, then roll back B. The
count query above must return 1; the second administrator must remain active.

Repeat with `begin isolation level repeatable read` in B. Use the same sequence,
and expect SQLSTATE `40001` rather than `P0001`, since B saw the singleton's old row
version while A was open. Repeat again with `serializable`; expect `40001`.
After B rolls back, rerun the count and confirm exactly one active administrator.
Retrying B in a fresh transaction must reject removal with `P0001`.

Finally, before disposing of the fixture, confirm an already deactivated Super
Admin can be deleted, while a demotion of the remaining active Super Admin
is still rejected:

```sql
delete from public.platform_users
where user_id = (select id from auth.users where email = 'admin@ajix.dev');
update public.platform_users set role_id = (
  select id from public.platform_roles where key <> 'super_admin' order by key limit 1
)
where user_id = (select id from auth.users where email = 'guard-second@example.test');
-- First statement must succeed; second must fail with P0001; active count stays 1.
```
