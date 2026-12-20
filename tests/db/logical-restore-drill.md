# Synthetic logical restore drill (local only)

This checks PostgreSQL custom-format dump and transactional restore of a
two-row **synthetic fixture schema**. It does not exercise full AJIX schema,
real customer records, Supabase Auth, file storage, Supabase dashboard backups,
PITR, scheduling, or provider recovery. It does not demonstrate RPO or RTO.

Prerequisites: an existing disposable local PostgreSQL instance, local
`pg_dump` and `pg_restore`, and the AJIX npm dependencies. Do not install or
start a managed service for this drill. Use an isolated local database user and
two newly created disposable databases on the same listener. Do not access
either from other processes during the drill.

1. Create two fresh databases, e.g. `ajix_drill_source_example` and
   `ajix_drill_target_example`. Leave the target empty. In the **source only**:

   ```sql
   create schema ajix_restore_fixture;
   create table ajix_restore_fixture.drill_rows (id integer primary key, label text not null);
   insert into ajix_restore_fixture.drill_rows values
     (1, 'AJIX_SYNTHETIC_LOGICAL_DRILL_V1'), (2, 'Synthetic contact');
   ```

2. In PowerShell, set these values (choose the actual local port/user):

   ```powershell
   $env:AJIX_BACKUP_DRILL_CONFIRM = 'AJIX_SYNTHETIC_LOGICAL_DRILL_V1'
   $env:AJIX_DRILL_PORT = '54329'
   $env:AJIX_DRILL_USER = 'ajix_test'
   $env:AJIX_DRILL_SOURCE = 'ajix_drill_source_example'
   $env:AJIX_DRILL_TARGET = 'ajix_drill_target_example'
   ```

   If password authentication is required, inject `AJIX_DRILL_PASSWORD` from
   your local secret facility; don't paste the password in a command or report.
   Run `node scripts/drill-logical-restore.mjs`.

3. Expect two verified rows and an explicit provider-recovery caveat. Run the
   same command a second time; expect exit 1 because the target is now populated.
   This refusal is intentional; use a fresh disposable target for another run.

The runner never creates, drops, or cleans databases. The restored fixture
remains in the target as evidence. Remove the disposable databases separately
only after checking their names. A failed drill is not a recovery validation.
