import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55439" ||
    target.pathname !== "/ajix_product_cost_final_qa" ||
    Boolean(target.search),
)("private product cost", () => {
  it("stores exact currency-specific decimal values and refuses stale, cross-tenant, raw, and ordinary edits", async () => {
    const org = await orgId("falcon-interiors");
    const other = await orgId("oasis-realty");
    const owner = await userId("owner@falcon.dev");
    const ordinary = await userId("sara@falcon.dev");
    const product = randomUUID();
    await withSetup(
      async (db) => {
        await db.query(
          "insert into public.products(id,organization_id,owner_id,name,currency,unit_price) values($1,$2,$3,'QA Product','AED',150.75)",
          [product, org, owner],
        );
        await db.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key,scope) select m.organization_id,m.role_id,p.key,'all'::public.record_scope from public.organization_memberships m cross join unnest(array['products.read','products.update']) p(key) where m.organization_id=$1 and m.user_id=$2 on conflict(role_id,permission_key) do update set scope=excluded.scope",
          [org, ordinary],
        );
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const sql = "select public.update_workspace_product_cost($1,$2,$3,$4,$5) d";
        const read = async (tenant = org) =>
          (await db.query("select public.workspace_product_cost($1,$2) d", [tenant, product])).rows[0].d;
        const update = async (value: string, revision: string | null = null, currency = "AED") =>
          (await db.query(sql, [org, product, currency, revision, value])).rows[0].d;
        expect(await read()).toEqual({
          unitCost: null,
          costCurrency: null,
          productCurrency: "AED",
          revision: null,
          canEdit: true,
        });
        expect(await read(other)).toBeNull();
        for (const bad of ["-1", "1e1", "12.001", "1000000000000", "12,2", ""])
          expect(await update(bad)).toBe("invalid");
        expect(await update("999999999999.99")).toBe("saved");
        const before = await read();
        expect(before.unitCost).toBe("999999999999.990");
        expect(await update("1.20")).toBe("conflict");
        expect(await update("999999999999.99", before.revision)).toBe("unchanged");
        await db.query("reset role");
        await db.query("update public.products set currency='KWD' where organization_id=$1 and id=$2", [org, product]);
        await db.query("set local role authenticated");
        expect(await read()).toMatchObject({
          unitCost: "999999999999.990",
          costCurrency: "AED",
          productCurrency: "KWD",
        });
        expect(await update("12.345", before.revision)).toBe("conflict");
        expect(await update("12.345", before.revision, "KWD")).toBe("saved");
        const saved = await read();
        expect(saved).toMatchObject({ unitCost: "12.345", costCurrency: "KWD", productCurrency: "KWD" });
        expect(saved.revision).not.toBe(before.revision);
        expect(await update("1.234", before.revision, "KWD")).toBe("conflict");
        const publicProduct = (await db.query("select to_jsonb(p) d from public.products p where id=$1", [product]))
          .rows[0].d;
        expect(publicProduct).toMatchObject({ unit_price: 150.75 });
        expect(publicProduct).not.toHaveProperty("unit_cost");
        await expectDbError(
          db,
          "select unit_cost from private.workspace_product_costs where product_id=$1",
          [product],
          /permission/i,
        );
        await expectDbError(db, sql, [other, product, "KWD", saved.revision, "1.23"], /permission/i);
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: owner, role: "authenticated", aal: "aal1" }),
        ]);
        expect(await read()).toMatchObject({ unitCost: "12.345", canEdit: false });
        await expectDbError(db, sql, [org, product, "KWD", saved.revision, "1.23"], /permission/i);
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: ordinary, role: "authenticated", aal: "aal2" }),
        ]);
        expect(await read()).toBeNull();
        await expectDbError(db, sql, [org, product, "KWD", saved.revision, "1.23"], /permission/i);
        await db.query("reset role");
        const audit = (
          await db.query(
            "select changes,summary from public.audit_logs where organization_id=$1 and entity_id=$2 and action='product.internal_cost_saved'",
            [org, product],
          )
        ).rows;
        expect(audit).toEqual([
          { changes: null, summary: null },
          { changes: null, summary: null },
        ]);
      },
    );
  });
});
