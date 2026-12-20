import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import pg from "pg";

const schema = "ajix_restore_fixture";
const marker = "AJIX_SYNTHETIC_LOGICAL_DRILL_V1";

export function planDrill(env) {
  if (env.AJIX_BACKUP_DRILL_CONFIRM !== marker) throw new Error("Explicit synthetic drill confirmation is required.");
  const { AJIX_DRILL_PORT: port, AJIX_DRILL_SOURCE: source, AJIX_DRILL_TARGET: target, AJIX_DRILL_USER: user } = env;
  if (
    !/^[1-9][0-9]{0,4}$/.test(port ?? "") ||
    Number(port) > 65535 ||
    !/^ajix_drill_source_[a-z0-9_]{1,37}$/.test(source ?? "") ||
    !/^ajix_drill_target_[a-z0-9_]{1,37}$/.test(target ?? "") ||
    !/^[a-z_][a-z0-9_]{0,62}$/.test(user ?? "")
  ) {
    throw new Error("Use an explicit loopback port, synthetic source, empty target and local database user.");
  }
  return { host: "127.0.0.1", port: Number(port), source, target, user };
}

export function assertFixture(rows) {
  if (
    rows.length !== 2 ||
    rows[0]?.id !== 1 ||
    rows[0]?.label !== marker ||
    rows[1]?.id !== 2 ||
    rows[1]?.label !== "Synthetic contact"
  ) {
    throw new Error("Synthetic fixture does not match the expected marker and sample data.");
  }
}

const checkFixture = `select id, label from ${schema}.drill_rows order by id limit 3`;
const checkSourceShape = `
select (select count(*) from pg_class c join pg_namespace n on c.relnamespace = n.oid
          where n.nspname = 'ajix_restore_fixture') = 2
  and not exists (select 1 from pg_proc p join pg_namespace n on p.pronamespace = n.oid
                  where n.nspname = 'ajix_restore_fixture')
  and not exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid
                  join pg_namespace n on n.oid = c.relnamespace
                  where n.nspname = 'ajix_restore_fixture' and not t.tgisinternal)
  as expected`;

const checkTarget = `
select 1 from pg_namespace where nspname not in ('public', 'information_schema') and nspname !~ '^pg_'
union all select 1 from pg_class c join pg_namespace n on c.relnamespace = n.oid where n.nspname = 'public'
union all select 1 from pg_proc p join pg_namespace n on p.pronamespace = n.oid where n.nspname = 'public'
union all select 1 from pg_type t join pg_namespace n on t.typnamespace = n.oid where n.nspname = 'public'
union all select 1 from pg_extension where extname <> 'plpgsql'
limit 1`;

export async function runDrill(env) {
  const plan = planDrill(env);
  // No inherited libpq endpoint/service settings; all endpoint options are explicit.
  const toolEnv = Object.fromEntries(Object.entries(env).filter(([key]) => !/^pg/i.test(key)));
  Object.assign(toolEnv, { PGPASSWORD: env.AJIX_DRILL_PASSWORD ?? "", PGCONNECT_TIMEOUT: "5", PGSSLMODE: "disable" });
  for (const name of ["pg_dump", "pg_restore"]) {
    if (spawnSync(name, ["--version"], { env: toolEnv, stdio: "ignore", timeout: 5000 }).status !== 0) {
      throw new Error("PostgreSQL client tools are required locally.");
    }
  }
  const connect = (database) =>
    new pg.Client({
      host: plan.host,
      port: plan.port,
      database,
      user: plan.user,
      password: env.AJIX_DRILL_PASSWORD ?? "",
      ssl: false,
      connectionTimeoutMillis: 5000,
      statement_timeout: 5000,
    });
  const source = connect(plan.source);
  const target = connect(plan.target);
  const common = ["-h", plan.host, "-p", String(plan.port), "-U", plan.user, "-w"];
  let temp;
  try {
    await source.connect();
    await target.connect();
    // Lock cooperating drills for this target. Do not use the target from another process during the drill.
    const lock = await target.query("select pg_try_advisory_lock(172911041) as acquired");
    if (!lock.rows[0]?.acquired) throw new Error("Another drill is using the target.");
    const assertEmpty = async () => {
      if ((await target.query(checkTarget)).rowCount)
        throw new Error("Restore target is not empty. Nothing was overwritten.");
    };
    await assertEmpty();
    if (!(await source.query(checkSourceShape)).rows[0]?.expected) throw new Error("Unexpected source fixture schema.");
    assertFixture((await source.query(checkFixture)).rows);
    temp = mkdtempSync(join(tmpdir(), "ajix-synthetic-drill-"));
    const archive = join(temp, "fixture.dump");
    const exec = (tool, args) => {
      if (spawnSync(tool, args, { env: toolEnv, stdio: "ignore", timeout: 30000 }).status !== 0) {
        throw new Error(`${tool} failed; no successful restore is reported.`);
      }
    };
    exec("pg_dump", [...common, "-d", plan.source, "--schema", schema, "-Fc", "-f", archive]);
    await assertEmpty();
    // No --create, --clean, or --disable-triggers. Transaction rolls back on SQL failure.
    exec("pg_restore", [
      ...common,
      "-d",
      plan.target,
      "--single-transaction",
      "--exit-on-error",
      "--no-owner",
      "--no-privileges",
      archive,
    ]);
    assertFixture((await target.query(checkFixture)).rows);
    return { fixtureRows: 2, providerRecoveryVerified: false };
  } finally {
    await Promise.allSettled([source.end(), target.end()]);
    if (temp) {
      rmSync(join(temp, "fixture.dump"), { force: true });
      rmdirSync(temp);
    }
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const result = await runDrill(process.env);
    console.log(
      `Synthetic logical restore checked: ${result.fixtureRows} fixture rows. Provider recovery not verified.`,
    );
  } catch {
    // Driver/utility stderr may contain configuration or database details.
    console.error(
      "Synthetic restore drill failed. Check local tools, confirmation, fixture, credentials and empty target.",
    );
    process.exitCode = 1;
  }
}
