import pg from "pg";
import { createHash } from "node:crypto";
import { loadEnv, requireEnv } from "./lib/env.mjs";

loadEnv();
requireEnv("DATABASE_URL", "AJIX_BASELINE_DATABASE_URL");
if (process.env.APP_ENV !== "development") throw new Error("Development-only metadata comparison refused.");
const baselineUrl = new URL(process.env.AJIX_BASELINE_DATABASE_URL);
if (
  !["127.0.0.1", "localhost"].includes(baselineUrl.hostname) ||
  baselineUrl.pathname !== "/ajix_baseline_reconcile_qa" ||
  baselineUrl.search
) {
  throw new Error("Provide the synthetic local ajix_baseline_reconcile_qa baseline only.");
}
const queries = {
  tables: `select n.nspname||'.'||c.relname as key,
    concat_ws('|',c.relkind::text,c.relrowsecurity::text,c.relforcerowsecurity::text) as value
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname in ('public','private') and c.relkind in ('r','p','v','m')`,
  columns: `select n.nspname||'.'||c.relname||'.'||a.attname as key,
    concat_ws('|',format_type(a.atttypid,a.atttypmod),a.attnotnull::text,a.attidentity::text,a.attgenerated::text,coalesce(pg_get_expr(d.adbin,d.adrelid),'')) as value
    from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace
    left join pg_attrdef d on d.adrelid=c.oid and d.adnum=a.attnum
    where n.nspname in ('public','private') and c.relkind in ('r','p','v','m') and a.attnum>0 and not a.attisdropped`,
  constraints: `select n.nspname||'.'||c.relname||'.'||p.conname as key,pg_get_constraintdef(p.oid,true) as value
    from pg_constraint p join pg_class c on c.oid=p.conrelid join pg_namespace n on n.oid=c.relnamespace
    where n.nspname in ('public','private')`,
  functions: `select n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' as key,
    concat_ws('|',pg_get_functiondef(p.oid),has_function_privilege('authenticated',p.oid,'EXECUTE')::text,has_function_privilege('anon',p.oid,'EXECUTE')::text) as value
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname in ('public','private') and p.prokind in ('f','p')`,
  policies: `select schemaname||'.'||tablename||'.'||policyname as key,
    concat_ws('|',permissive,roles::text,cmd,qual,with_check) as value
    from pg_policies where schemaname in ('public','private','storage')`,
  authenticatedTableAccess: `select n.nspname||'.'||c.relname as key,
    concat_ws('|',has_table_privilege('authenticated',c.oid,'SELECT')::text,has_table_privilege('authenticated',c.oid,'INSERT')::text,
    has_table_privilege('authenticated',c.oid,'UPDATE')::text,has_table_privilege('authenticated',c.oid,'DELETE')::text) as value
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname in ('public','private') and c.relkind in ('r','p','v','m')`,
};
async function snapshot(connectionString, tls) {
  const client = new pg.Client({ connectionString, ssl: tls ? { rejectUnauthorized: false } : false });
  await client.connect();
  try {
    await client.query("begin read only");
    await client.query("set local search_path=pg_catalog");
    const out = {};
    for (const [category, sql] of Object.entries(queries)) {
      const { rows } = await client.query(sql);
      out[category] = Object.fromEntries(
        rows.map(({ key, value }) => [
          key,
          createHash("sha256").update(String(value).replace(/\r\n/g, "\n").trim()).digest("hex"),
        ]),
      );
    }
    await client.query("rollback");
    return out;
  } finally {
    await client.end();
  }
}
try {
  const baseline = await snapshot(process.env.AJIX_BASELINE_DATABASE_URL, false);
  const development = await snapshot(
    process.env.DATABASE_URL,
    !/^(postgres|postgresql):\/\/[^/]*@(localhost|127\.0\.0\.1)(:|\/)/.test(process.env.DATABASE_URL),
  );
  const results = Object.fromEntries(
    Object.entries(baseline).map(([category, expected]) => {
      const actual = development[category];
      const keys = Object.keys(expected).sort();
      return [
        category,
        {
          expected: keys.length,
          missing: keys.filter((key) => !(key in actual)),
          different: keys.filter((key) => key in actual && actual[key] !== expected[key]),
          extra: Object.keys(actual)
            .filter((key) => !(key in expected))
            .sort(),
        },
      ];
    }),
  );
  console.log(
    JSON.stringify(
      {
        note: "Read-only metadata fingerprints; mismatches require manual review, never auto-mark migrations.",
        results,
      },
      null,
      2,
    ),
  );
} catch (error) {
  console.error("Read-only metadata comparison unavailable:", error.code ?? "unknown");
  process.exitCode = 1;
}
