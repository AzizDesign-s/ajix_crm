import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_DIRECTORY_RESTORE === "1" &&
  target?.hostname === "127.0.0.1" &&
  (target.port === "55439" || process.env.GITHUB_ACTIONS === "true") &&
  ["/ajix_directory_restore_v2_qa", "/ajix_company_archive_20261223_qa"].includes(target.pathname) &&
  !target.search;
afterAll(closePool);

describe.skipIf(!enabled)("soft-deleted workspace directories", () => {
  it("restores an authorized company then contact while retaining their associations and denying unsafe paths", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty");
    const sara = await userId("sara@falcon.dev"),
      rahul = await userId("rahul@falcon.dev"),
      manager = await userId("manager@falcon.dev");
    const ids: Record<string, string> = {};
    const assign = (key: string, id: unknown) => {
      if (typeof id !== "string") throw Error("Missing fixture " + key);
      ids[key] = id;
    };
    await withSetup(
      async (db) => {
        for (const [key, owner] of [
          ["company", sara],
          ["peerCompany", rahul],
          ["ownerless", null],
        ] as const) {
          const result = await db.query(
            "insert into public.companies(organization_id,name,owner_id,deleted_at) values($1,$2,$3,case when $4 then now() end) returning id",
            [org, "Synthetic company " + key, owner, key !== "company"],
          );
          assign(key, result.rows[0]?.id);
        }
        const source = await db.query(
          "insert into public.leads(organization_id,first_name,owner_id) values($1,'Synthetic provenance',$2) returning id",
          [org, sara],
        );
        assign("source", source.rows[0]?.id);
        const contact = await db.query(
          "insert into public.contacts(organization_id,first_name,owner_id,company_id,source_lead_id,deleted_at) values($1,'Synthetic contact',$2,$3,$4,now()) returning id",
          [org, sara, ids.company, ids.source],
        );
        assign("contact", contact.rows[0]?.id);
        // Both links were formed while the lead and the company were active.
        await db.query("update public.leads set deleted_at=now() where id=$1", [ids.source]);
        await db.query("update public.companies set deleted_at=now() where id=$1", [ids.company]);
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const setActor = async (id: string) => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: id, role: "authenticated", aal: "aal2" }),
          ]);
        };
        const list = async (entity: string) =>
          (await db.query("select public.workspace_deleted_directory($1,$2) as data", [org, entity])).rows[0]?.data
            .rows as Array<{ id: string; name: string | null; blocked: string | null }>;
        const restore = async (entity: string, id: string | undefined) =>
          (await db.query("select public.workspace_restore_directory_record($1,$2,$3) as restored", [org, entity, id]))
            .rows[0]?.restored;
        expect((await list("contacts")).find((r) => r.id === ids.contact)).toMatchObject({
          name: "Synthetic contact",
          blocked: "parent",
        });
        expect((await list("companies")).some((r) => r.id === ids.peerCompany)).toBe(false);
        await expectDbError(db, "select public.workspace_deleted_directory($1,'contacts')", [other], /permission/i);
        await expectDbError(
          db,
          "update public.contacts set deleted_at=null where id=$1",
          [ids.contact],
          /restore deleted directory/i,
        );
        await expectDbError(db, "delete from public.companies where id=$1", [ids.company], /permission/i);
        expect(await restore("contacts", ids.contact)).toBe(false);
        expect(await restore("companies", ids.peerCompany)).toBe(false);
        expect(await restore("companies", ids.ownerless)).toBe(false);
        expect(await restore("companies", ids.company)).toBe(true);
        expect(await restore("companies", ids.company)).toBe(false);
        await setActor(manager);
        expect(await restore("contacts", ids.contact)).toBe(true);
        expect(await restore("companies", ids.peerCompany)).toBe(false);
        await db.query("reset role");
        expect(
          (
            await db.query("select owner_id,company_id,source_lead_id,deleted_at from public.contacts where id=$1", [
              ids.contact,
            ])
          ).rows[0],
        ).toEqual({ owner_id: sara, company_id: ids.company, source_lead_id: ids.source, deleted_at: null });
        expect(
          (
            await db.query(
              "select actor_id,action from public.audit_logs where entity_id=$1 and action='contact.restored'",
              [ids.contact],
            )
          ).rows,
        ).toEqual([{ actor_id: manager, action: "contact.restored" }]);
        await db.query("update public.contacts set deleted_at=now() where id=$1", [ids.contact]);
        await db.query(
          `
      insert into public.field_permissions(organization_id,role_id,entity,field,access)
      select organization_id,role_id,'contact','full_name','hidden' from public.organization_memberships where organization_id=$1 and user_id=$2
      on conflict(role_id,entity,field) do update set access=excluded.access
    `,
          [org, sara],
        );
        await db.query(
          "delete from public.role_permissions p using public.organization_memberships m where m.organization_id=$1 and m.user_id=$2 and m.role_id=p.role_id and p.permission_key='contacts.update'",
          [org, sara],
        );
        await setActor(sara);
        expect((await list("contacts")).find((r) => r.id === ids.contact)).toMatchObject({
          name: null,
          blocked: "access",
        });
        await expectDbError(
          db,
          "select public.workspace_restore_directory_record($1,'contacts',$2)",
          [org, ids.contact],
          /permission/i,
        );
      },
    );
  });
});
