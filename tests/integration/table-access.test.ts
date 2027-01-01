import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, getPool, TEST_DATABASE_URL } from "./db-helpers";

/** Some providers add no default table grants; the migration must stand on its own. */
const suite = TEST_DATABASE_URL ? describe : describe.skip;
const sql = readFileSync(join(process.cwd(), "supabase/migrations/20260101013530_explicit_table_access.sql"), "utf8");

afterAll(closePool);

suite("explicit table access", () => {
  it("works without provider defaults, gives signed-out visitors nothing and keeps history safe", async () => {
    const db = await getPool().connect();
    try {
      await db.query("begin");
      await db.query("revoke all on all tables in schema public from anon, authenticated, service_role");
      await db.query(sql);
      const may = async (role: string, table: string, op: string) =>
        (await db.query("select has_table_privilege($1, $2, $3) as ok", [role, `public.${table}`, op])).rows[0].ok;

      for (const table of [
        "organization_memberships",
        "pipelines",
        "organization_settings",
        "web_forms",
        "saved_views",
      ])
        expect(await may("authenticated", table, "select"), table).toBe(true);
      expect(await may("service_role", "organizations", "select")).toBe(true);
      expect(await may("service_role", "email_logs", "insert")).toBe(true);

      for (const op of ["insert", "update", "delete", "truncate"])
        expect(await may("authenticated", "audit_logs", op), op).toBe(false);
      for (const table of ["subscriptions", "billing_invoices", "organization_memberships", "role_permissions"])
        expect(await may("authenticated", table, "update"), table).toBe(false);

      const { rows } = await db.query(
        `select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
           and has_any_column_privilege('anon', c.oid, 'select, insert, update')`,
      );
      expect(rows).toEqual([]);

      const open = await db.query(
        `select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
           and not c.relrowsecurity and has_table_privilege('authenticated', c.oid, 'select, insert, update, delete')`,
      );
      expect(open.rows).toEqual([]);
    } finally {
      await db.query("rollback");
      db.release();
    }
  });
});
