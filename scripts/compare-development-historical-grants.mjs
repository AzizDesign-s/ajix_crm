/** Read-only checklist for historically unrecorded commercial/Data API grants.
 * Does not replay migrations, write a ledger, read customer records, or grant
 * privileges. Supabase credentials remain within the running process.
 */
import pg from "pg";
import { loadEnv, requireEnv } from "./lib/env.mjs";
loadEnv();
requireEnv("DATABASE_URL");
if (process.env.APP_ENV !== "development") throw new Error("Development-only diagnostics refused.");

const checks = [];
const table = (file, names, privileges, role = "authenticated", expected = true) => {
  for (const name of names)
    for (const privilege of privileges)
      checks.push({ file, role, table: "public." + name, column: null, privilege, expected });
};
const col = (file, name, columns, privilege, role = "authenticated", expected = true) => {
  for (const column of columns) checks.push({ file, role, table: "public." + name, column, privilege, expected });
};
table(
  "09100",
  [
    "packages",
    "package_versions",
    "package_version_modules",
    "modules",
    "module_dependencies",
    "organization_module_activations",
    "organizations",
    "subscriptions",
    "subscription_history",
    "billing_invoices",
    "billing_invoice_items",
    "billing_payments",
    "billing_credit_adjustments",
  ],
  ["SELECT"],
);
table("09100", ["packages", "package_versions"], ["INSERT", "UPDATE"]);
table("09100", ["package_version_modules"], ["INSERT", "DELETE"]);
col("09100", "modules", ["is_available", "description"], "UPDATE");
table("09310", ["support_tickets", "support_messages", "support_access_grants"], ["SELECT"]);
col("09310", "platform_users", ["user_id", "status"], "SELECT");
col("09310", "profiles", ["id", "full_name"], "SELECT");
col("09310", "support_tickets", ["status", "priority", "assigned_to", "resolution", "resolved_at"], "UPDATE");
table("09310", ["support_messages"], ["INSERT"], "authenticated", false);
table("09320", ["platform_announcements"], ["SELECT", "INSERT", "DELETE"]);
col(
  "09320",
  "platform_announcements",
  ["title", "body", "kind", "audience", "organization_id", "starts_at", "ends_at", "is_published"],
  "UPDATE",
);
col("09400", "platform_settings", ["key", "value"], "SELECT", "service_role");
col(
  "09410",
  "platform_users",
  ["user_id", "role_id", "status", "mfa_required", "last_seen_at", "created_at"],
  "SELECT",
);
col("09410", "platform_roles", ["id", "key", "name", "description", "is_system"], "SELECT");
col("09410", "platform_permissions", ["key", "description"], "SELECT");
col("09410", "platform_role_permissions", ["role_id", "permission_key"], "SELECT");
col("09410", "profiles", ["id", "full_name"], "SELECT");
col("09410", "invitations", ["id", "kind", "email", "status", "expires_at", "platform_role_id"], "SELECT");
// 10070 intentionally supersedes the direct staff update grants from 09410.
col(
  "10070",
  "platform_users",
  ["role_id", "status", "mfa_required", "deactivated_at"],
  "UPDATE",
  "authenticated",
  false,
);
col("09410", "invitations", ["token_hash"], "SELECT", "authenticated", false);
col("09420", "platform_branding", ["singleton", "primary_hex", "accent_hex", "logo_webp"], "SELECT");
const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
try {
  await db.query("begin read only");
  const observed = await db.query(
    "select x.*, case when x.column_name is null then has_table_privilege(x.role_name,x.table_name,x.privilege) else has_column_privilege(x.role_name,x.table_name,x.column_name,x.privilege) end allowed from jsonb_to_recordset($1::jsonb) as x(file text,role_name text,table_name text,column_name text,privilege text,expected boolean)",
    [
      JSON.stringify(
        checks.map((c) => ({
          file: c.file,
          role_name: c.role,
          table_name: c.table,
          column_name: c.column,
          privilege: c.privilege,
          expected: c.expected,
        })),
      ),
    ],
  );
  const failures = observed.rows.filter((row) => row.allowed !== row.expected);
  const singletons = (
    await db.query(
      "select exists(select 1 from private.platform_inbox_defaults where singleton) inbox_defaults_exists, exists(select 1 from private.dashboard_preview_release where singleton) dashboard_preview_exists",
    )
  ).rows[0];
  console.log(
    JSON.stringify(
      { checked: checks.length, matching: checks.length - failures.length, failures, singletons },
      null,
      2,
    ),
  );
  await db.query("rollback");
} finally {
  await db.end();
}
