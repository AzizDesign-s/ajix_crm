import { Client } from "pg";
import { describe, expect, it } from "vitest";

const suite = process.env.AJIX_DISPOSABLE_LANDING_TEST === "1" ? describe : describe.skip;
suite("workspace landing preferences (disposable loopback)", () => {
  it("isolates account and organization, enforcing membership and activation on each request", async () => {
    const db = new Client({
      host: "127.0.0.1",
      port: 55439,
      database: "ajix_landing_qa",
      user: "postgres",
      connectionTimeoutMillis: 4000,
      statement_timeout: 5000,
    });
    await db.connect();
    try {
      await db.query("begin");
      const {
        rows: [seed],
      } = await db.query<{
        workspace: string;
        other: string;
        admin: string;
        colleague: string;
      }>(`
        select f.id as workspace, o.id as other,
          (select m.user_id from public.organization_memberships m join public.organization_roles r on r.id=m.role_id
           where m.organization_id=f.id and r.is_superuser limit 1) as admin,
          (select m.user_id from public.organization_memberships m join public.organization_roles r on r.id=m.role_id
           where m.organization_id=f.id and not r.is_superuser limit 1) as colleague
        from public.organizations f, public.organizations o
        where f.slug='falcon-interiors' and o.slug='oasis-realty'
      `);
      if (!seed?.admin || !seed.colleague) throw new Error("Disposable workspace fixtures are missing.");
      const login = async (user: string) => {
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: user, role: "authenticated", aal: "aal2" }),
        ]);
      };
      const preference = async (org: string, operation = "read", key: string | null = null) =>
        (
          await db.query<{ key: string }>("select public.workspace_landing_preference($1,$2,$3) as key", [
            org,
            operation,
            key,
          ])
        ).rows[0]?.key;
      const reject = async (operation: () => Promise<unknown>, code: string) => {
        await db.query("savepoint expected_failure");
        await expect(operation()).rejects.toMatchObject({ code });
        await db.query("rollback to savepoint expected_failure");
      };

      await login(seed.admin);
      expect(await preference(seed.workspace)).toBe("dashboard");
      expect(await preference(seed.workspace, "save", "leads")).toBe("leads");
      expect(await preference(seed.workspace)).toBe("leads");
      await reject(() => preference(seed.other), "42501");
      await reject(() => preference(seed.workspace, "save", "/app/leads"), "22023");

      await login(seed.colleague);
      expect(await preference(seed.workspace)).toBe("dashboard");

      await db.query("reset role");
      await db.query(
        "update public.organization_module_activations set is_active=false where organization_id=$1 and module_key='leads'",
        [seed.workspace],
      );
      await login(seed.admin);
      expect(await preference(seed.workspace)).toBe("dashboard");
      await reject(() => preference(seed.workspace, "save", "leads"), "42501");
      expect(await preference(seed.workspace, "save", "dashboard")).toBe("dashboard");

      await db.query("set local role anon");
      await reject(() => preference(seed.workspace), "42501");
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
