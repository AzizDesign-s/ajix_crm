import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(url && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && !url.search);
afterAll(closePool);

describe.skipIf(!enabled)("workspace database field update guard", () => {
  it("blocks changed hidden/read-only fields but allows unrelated edits and preserves tenant isolation", async () => {
    const org = await orgId("falcon-interiors");
    const other = await orgId("oasis-realty");
    const actor = await userId("sara@falcon.dev");
    let fixture: { id: string; first_name: string } | undefined;
    await withSetup(
      async (db) => {
        fixture = (
          await db.query(
            "select id,first_name from public.leads where organization_id=$1 and owner_id=$2 and deleted_at is null order by id limit 1",
            [org, actor],
          )
        ).rows[0];
        await db.query(
          "insert into public.field_permissions (organization_id,role_id,entity,field,access) select organization_id,role_id,'lead',v.field,v.access from public.organization_memberships cross join (values ('email','hidden'),('phone','read')) v(field,access) where organization_id=$1 and user_id=$2 on conflict(role_id,entity,field) do update set access=excluded.access",
          [org, actor],
        );
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const gated = (
          await db.query(
            "select to_regprocedure('public.workspace_safe_field_update(uuid,text,uuid,jsonb)') is not null as enabled",
          )
        ).rows[0]!.enabled;
        if (gated) {
          expect(fixture).toBeTruthy();
          const id = fixture!.id;
          expect((await db.query("select first_name from leads where id=$1", [id])).rowCount).toBe(0);
          expect(
            (await db.query("update leads set first_name='Raw denied' where id=$1 returning id", [id])).rowCount,
          ).toBe(0);
          const update = "select workspace_safe_field_update($1,'lead',$2,$3) as id";
          await expectDbError(
            db,
            update,
            [org, id, JSON.stringify({ email: "qa-workspace-field@example.invalid", first_name: "Must roll back" })],
            /cannot change one or more/,
          );
          await expectDbError(
            db,
            update,
            [org, id, JSON.stringify({ phone: "+971500001282" })],
            /cannot change one or more/,
          );
          const before = (await db.query("select workspace_lead_projection($1,$2) as value", [org, id])).rows[0]!.value
            .rows[0];
          expect(before.first_name).toBe(fixture!.first_name);
          expect((await db.query(update, [org, id, JSON.stringify({ first_name: "Allowed test" })])).rows[0]!.id).toBe(
            id,
          );
          const after = (await db.query("select workspace_lead_projection($1,$2) as value", [org, id])).rows[0]!.value
            .rows[0];
          expect(after.first_name).toBe("Allowed test");
          await expectDbError(
            db,
            update,
            [other, id, JSON.stringify({ first_name: "Wrong workspace" })],
            /permission|forbidden/i,
          );
          return;
        }
        const original = (
          await db.query(
            "select id,first_name from public.leads where organization_id=$1 and owner_id=$2 and deleted_at is null order by id limit 1",
            [org, actor],
          )
        ).rows[0];
        expect(original).toBeTruthy();
        await expectDbError(
          db,
          "update public.leads set email='qa-workspace-field@example.invalid',first_name='Must roll back' where id=$1",
          [original.id],
          /cannot change one or more/,
        );
        await expectDbError(
          db,
          "update public.leads set phone='+971500001282' where id=$1",
          [original.id],
          /cannot change one or more/,
        );
        expect(
          (await db.query("select first_name from public.leads where id=$1", [original.id])).rows[0].first_name,
        ).toBe(original.first_name);
        expect(
          (
            await db.query(
              "update public.leads set email=email,first_name='Allowed test' where id=$1 returning first_name",
              [original.id],
            )
          ).rows[0].first_name,
        ).toBe("Allowed test");
        expect(
          (
            await db.query(
              "update public.leads set email='qa-workspace-field@example.invalid' where organization_id=$1 returning id",
              [other],
            )
          ).rowCount,
        ).toBe(0);
      },
    );
  });

  it("preserves Full organization administrator editing", async () => {
    const org = await orgId("falcon-interiors");
    await asUser({ email: "owner@falcon.dev" }, async (db) => {
      const { rows } = await db.query(
        "update public.leads set email='qa-admin-field@example.invalid' where id=(select id from public.leads where organization_id=$1 and deleted_at is null order by id limit 1) returning email",
        [org],
      );
      expect(rows).toEqual([{ email: "qa-admin-field@example.invalid" }]);
    });
  });
  it("keeps field restrictions inside the ordinary manager reassignment RPC", async () => {
    const org = await orgId("falcon-interiors");
    const manager = await userId("manager@falcon.dev");
    const from = await userId("sara@falcon.dev");
    const to = await userId("rahul@falcon.dev");
    await withSetup(
      async (db) => {
        await db.query(
          "insert into public.role_permissions (organization_id,role_id,permission_key,scope) select organization_id,role_id,'team.manage','all' from public.organization_memberships where organization_id=$1 and user_id=$2 on conflict(role_id,permission_key) do update set scope=excluded.scope",
          [org, manager],
        );
        await db.query(
          "insert into public.field_permissions (organization_id,role_id,entity,field,access) select organization_id,role_id,'lead','owner_id','read' from public.organization_memberships where organization_id=$1 and user_id=$2 on conflict(role_id,entity,field) do update set access=excluded.access",
          [org, manager],
        );
      },
      { email: "manager@falcon.dev" },
      async (db) => {
        await expectDbError(
          db,
          "select public.reassign_records($1,$2,$3,array['leads'])",
          [org, from, to],
          /cannot change one or more/,
        );
      },
    );
  });
});
