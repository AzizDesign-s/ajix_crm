import { afterAll, describe, expect, it } from "vitest";
import { closePool, orgId, TEST_DATABASE_URL, withSetup } from "./db-helpers";

afterAll(closePool);

describe.skipIf(!TEST_DATABASE_URL)("saved view choice filters", () => {
  it("stores workspace choices, refuses customers and free text, and follows hidden fields", async () => {
    const org = await orgId("falcon-interiors");
    let status = "";
    const view = (filters: object) => JSON.stringify({ sort: null, direction: null, filters });
    await withSetup(
      async (db) => {
        status = (
          await db.query("select id from public.lead_statuses where organization_id=$1 and key='contacted'", [org])
        ).rows[0].id;
        const { rows } = await db.query(
          `select private.workspace_list_settings_valid('leads',$1::jsonb) a, private.workspace_list_settings_valid('contacts',$2::jsonb) b,
            private.workspace_list_settings_valid('leads',$3::jsonb) c, private.workspace_list_settings_valid('contacts',$4::jsonb) d`,
          [
            view({ status, owner: "me", view: "all" }),
            view({ owner: status }),
            view({ status: "x' or true" }),
            view({ company: status }),
          ],
        );
        expect(rows[0]).toEqual({ a: true, b: true, c: false, d: false });
        await db.query(
          `insert into public.field_permissions(organization_id,role_id,entity,field,access)
            select organization_id,role_id,'lead','status_id','hidden' from public.organization_memberships m
            join auth.users u on u.id=m.user_id where m.organization_id=$1 and u.email='sara@falcon.dev'
            on conflict (role_id,entity,field) do update set access='hidden'`,
          [org],
        );
      },
      { email: "sara@falcon.dev", aal: "aal2" },
      async (db) => {
        const save = async (name: string, filters: object) =>
          (
            await db.query("select public.workspace_named_list_view($1,'leads','save',null,$2,$3::jsonb) r", [
              org,
              name,
              view(filters),
            ])
          ).rows[0].r.status;
        expect(await save("Mine", { owner: "me" })).toBe("ok");
        expect(await save("Hidden status", { status })).toBe("unavailable");
      },
    );
  });
});
