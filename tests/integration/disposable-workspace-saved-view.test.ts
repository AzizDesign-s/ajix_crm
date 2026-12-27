import { Client } from "pg";
import { describe, expect, it } from "vitest";

const suite = process.env.AJIX_DISPOSABLE_SAVED_VIEW_TEST === "1" ? describe : describe.skip;

suite("account saved list view (disposable loopback)", () => {
  it("round-trips only allowlisted preferences and isolates workspaces, users, and entities", async () => {
    const db = new Client({
      host: "127.0.0.1",
      port: 55439,
      database: "ajix_saved_view_qa",
      user: "postgres",
      connectionTimeoutMillis: 4000,
      statement_timeout: 5000,
    });
    await db.connect();
    const fixtures = {
      leads: { sort: "priority", direction: "desc", filters: { view: "active", priority: "high" } },
      contacts: { sort: "full_name", direction: "asc", filters: {} },
      companies: { sort: "industry", direction: "asc", filters: { size: "51-200" } },
      products: { sort: "sku", direction: "desc", filters: { type: "service", status: "active" } },
    };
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
      const preference = async (entity: string, operation = "read", settings?: unknown, workspace = seed.workspace) =>
        (
          await db.query("select public.workspace_saved_list_view($1,$2,$3,$4::jsonb) as result", [
            workspace,
            entity,
            operation,
            settings === undefined ? null : JSON.stringify(settings),
          ])
        ).rows[0]?.result;
      const expectRefusal = async (test: () => Promise<unknown>, code: string) => {
        await db.query("savepoint expected_failure");
        await expect(test()).rejects.toMatchObject({ code });
        await db.query("rollback to savepoint expected_failure");
      };

      await login(seed.admin);
      for (const [entity, view] of Object.entries(fixtures)) {
        expect(await preference(entity)).toBeNull();
        expect(await preference(entity, "save", view)).toEqual(view);
        expect(await preference(entity)).toEqual(view);
      }
      await expectRefusal(() => preference("leads", "read", undefined, seed.other), "42501");
      await expectRefusal(() => preference("unsupported"), "42501");
      await expectRefusal(() => preference("leads", "save", { ...fixtures.leads, q: "fictional search" }), "22023");
      await expectRefusal(
        () => preference("leads", "save", { ...fixtures.leads, filters: { owner: "fictional-id" } }),
        "22023",
      );
      await expectRefusal(
        () => preference("leads", "save", { ...fixtures.leads, filters: { view: "invented" } }),
        "22023",
      );
      await expectRefusal(
        () => preference("leads", "save", { ...fixtures.leads, filters: { view: ["active"] } }),
        "22023",
      );
      await expectRefusal(
        () => preference("leads", "save", { ...fixtures.leads, filters: { view: "x".repeat(513) } }),
        "22023",
      );
      await expectRefusal(() => preference("contacts", "save", { ...fixtures.contacts, sort: "email" }), "22023");
      await expectRefusal(() => preference("products", "save", { ...fixtures.products, sort: "unit_price" }), "22023");

      await login(seed.colleague);
      expect(await preference("leads")).toBeNull();
      expect(await preference("leads", "clear")).toBeNull();
      await login(seed.admin);
      expect(await preference("leads")).toEqual(fixtures.leads);
      expect(await preference("leads", "clear")).toBeNull();
      expect(await preference("leads")).toBeNull();
      expect(await preference("contacts")).toEqual(fixtures.contacts);

      await db.query("reset role");
      await db.query(
        "update public.organization_module_activations set is_active=false where organization_id=$1 and module_key='leads'",
        [seed.workspace],
      );
      await login(seed.admin);
      await expectRefusal(() => preference("leads"), "42501");
      await db.query("set local role anon");
      await expectRefusal(() => preference("leads"), "42501");
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
