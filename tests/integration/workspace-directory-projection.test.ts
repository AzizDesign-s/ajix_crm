import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(url && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && !url.search);
afterAll(closePool);

describe.skipIf(!enabled)("workspace directory projections", () => {
  it("uses tenant and owner scope and never returns hidden or derived data", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty");
    const manager = await userId("manager@falcon.dev"),
      owner = await userId("owner@falcon.dev");
    const ids = { contacts: randomUUID(), companies: randomUUID(), deals: randomUUID(), products: randomUUID() };
    const peer = randomUUID();
    const protectedFields = {
      contacts: [
        "first_name",
        "last_name",
        "full_name",
        "phone",
        "phones",
        "phone_normalized",
        "whatsapp",
        "email",
        "emails",
        "email_normalized",
      ],
      companies: ["annual_revenue", "tax_registration_number"],
      deals: ["value", "probability", "weighted_value"],
      products: ["unit_price", "max_discount_percent"],
    };
    await withSetup(
      async (db) => {
        const role = (
          await db.query(
            "select role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
            [org, manager],
          )
        ).rows[0].role_id;
        for (const entity of Object.keys(ids))
          await db.query(
            "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,'own') on conflict(role_id,permission_key) do update set scope=excluded.scope",
            [org, role, entity + ".read"],
          );
        for (const [entity, field] of [
          ["contact", "first_name"],
          ["contact", "phone"],
          ["contact", "email_normalized"],
          ["company", "annual_revenue"],
          ["company", "tax_registration_number"],
          ["deal", "value"],
          ["deal", "probability"],
          ["product", "unit_price"],
          ["product", "max_discount_percent"],
        ])
          await db.query(
            "insert into public.field_permissions(organization_id,role_id,entity,field,access) values($1,$2,$3,$4,'hidden') on conflict(role_id,entity,field) do update set access=excluded.access",
            [org, role, entity, field],
          );
        await db.query(
          "insert into public.contacts(id,organization_id,owner_id,first_name,last_name,email,phone,whatsapp,emails,phones) values($1,$2,$3,'Test','Alias','synthetic@example.invalid','+971500000498','+971500000498',$4::jsonb,$5::jsonb)",
          [
            ids.contacts,
            org,
            manager,
            JSON.stringify([{ value: "synthetic@example.invalid" }]),
            JSON.stringify([{ value: "+971500000498" }]),
          ],
        );
        await db.query(
          "insert into public.contacts(id,organization_id,owner_id,first_name) values($1,$2,$3,'Other owner')",
          [peer, org, owner],
        );
        await db.query(
          "insert into public.companies(id,organization_id,owner_id,name,annual_revenue,tax_registration_number) values($1,$2,$3,'Disposable company',9999,'synthetic-tax')",
          [ids.companies, org, manager],
        );
        const stage = (
          await db.query(
            "select pipeline_id,id from public.pipeline_stages where organization_id=$1 and kind='open' order by sort_order limit 1",
            [org],
          )
        ).rows[0];
        await db.query(
          "insert into public.deals(id,organization_id,owner_id,name,pipeline_id,stage_id,value,probability) values($1,$2,$3,'Disposable deal',$4,$5,300,50)",
          [ids.deals, org, manager, stage.pipeline_id, stage.id],
        );
        await db.query(
          "insert into public.products(id,organization_id,owner_id,name,unit_price,max_discount_percent) values($1,$2,$3,'Disposable product',100,15)",
          [ids.products, org, manager],
        );
      },
      { email: "manager@falcon.dev" },
      async (db) => {
        const project = async (kind: string, id: string | null) =>
          (await db.query("select public.workspace_directory_projection($1,$2,$3,0,1) result", [org, kind, id])).rows[0]
            .result;
        for (const [kind, id] of Object.entries(ids)) {
          const detail = await project(kind, id);
          expect(detail.rows).toHaveLength(1);
          expect(detail.rows[0]).toMatchObject({ id, owner_id: manager });
          for (const field of protectedFields[kind as keyof typeof protectedFields])
            expect(detail.rows[0]).not.toHaveProperty(field);
          expect(detail.rows[0]).not.toHaveProperty("custom_fields");
          expect((await project(kind, null)).rows).toHaveLength(1);
        }
        expect((await project("contacts", peer)).rows).toEqual([]);
        await expectDbError(db, "select public.workspace_directory_projection($1,'contacts')", [other], /permission/i);
        await expectDbError(
          db,
          "select public.workspace_directory_projection($1,'organizations')",
          [org],
          /permission/i,
        );
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: owner, role: "authenticated", aal: "aal2" }),
        ]);
        expect((await project("contacts", ids.contacts)).rows[0]).toHaveProperty("email", "synthetic@example.invalid");
        expect((await project("deals", ids.deals)).rows[0]).toHaveProperty("value", 300);
        expect((await project("deals", ids.deals)).rows[0]).not.toHaveProperty("weighted_value");
      },
    );
  });
});
