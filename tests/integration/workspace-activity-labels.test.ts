import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  url && url.pathname === "/ajix_activity_labels_qa" && url.hostname === "127.0.0.1" && !url.search,
);
afterAll(closePool);

describe.skipIf(!enabled)("workspace Activity labels without raw CRM grants", () => {
  it("requires both row scopes, hides derived names, and excludes deleted or foreign activities", async () => {
    const org = await orgId("falcon-interiors");
    const other = await orgId("oasis-realty");
    const manager = await userId("manager@falcon.dev");
    const owner = await userId("owner@falcon.dev");
    const contact = randomUUID(),
      peer = randomUUID(),
      deleted = randomUUID();
    const hiddenName = randomUUID(),
      hiddenParent = randomUUID(),
      hiddenActivity = randomUUID(),
      deletedParent = randomUUID(),
      foreignActivity = randomUUID();
    await withSetup(
      async (db) => {
        const role = (
          await db.query(
            "select role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
            [org, manager],
          )
        ).rows[0].role_id;
        for (const key of ["activities.read", "contacts.read"]) {
          await db.query(
            "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,'own') on conflict(role_id,permission_key) do update set scope=excluded.scope",
            [org, role, key],
          );
        }
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'contact','first_name','hidden') on conflict(role_id,entity,field) do update set access=excluded.access",
          [org, role],
        );
        await db.query(
          "insert into public.contacts(id,organization_id,owner_id,first_name,last_name,deleted_at) values($1,$4,$5,'Fixture','Name',null),($2,$4,$6,'Peer','Name',null),($3,$4,$5,'Deleted','Name',now())",
          [contact, peer, deleted, org, manager, owner],
        );
        for (const [id, team, assignee, parent] of [
          [hiddenName, org, manager, contact],
          [hiddenParent, org, manager, peer],
          [hiddenActivity, org, owner, contact],
          [deletedParent, org, manager, deleted],
          [foreignActivity, other, null, null],
        ]) {
          await db.query(
            "insert into public.activities(id,organization_id,type,subject,owner_id,contact_id) values($1,$2,'task','Disposable labels test',$3,$4)",
            [id, team, assignee, parent],
          );
        }
      },
      { email: "manager@falcon.dev" },
      async (db) => {
        expect(
          (await db.query("select has_column_privilege('authenticated','public.contacts','full_name','SELECT') as raw"))
            .rows,
        ).toEqual([{ raw: false }]);
        expect((await db.query("select id from public.activities where id=$1", [hiddenName])).rows).toEqual([
          { id: hiddenName },
        ]);
        const ids = [hiddenName, hiddenParent, hiddenActivity, deletedParent, foreignActivity, hiddenName];
        expect((await db.query("select * from public.workspace_activity_labels($1,$2)", [org, ids])).rows).toEqual([
          { activity_id: hiddenName, kind: "contacts", record_id: contact, label: null },
        ]);
        await expectDbError(db, "select * from public.workspace_activity_labels($1,$2)", [other, ids], /permission/i);
        await expectDbError(
          db,
          "select * from public.workspace_activity_labels($1,$2)",
          [org, Array(101).fill(hiddenName)],
          /at most 100/i,
        );
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: owner, role: "authenticated", aal: "aal2" }),
        ]);
        expect(
          (await db.query("select * from public.workspace_activity_labels($1,$2)", [org, [hiddenName]])).rows,
        ).toEqual([{ activity_id: hiddenName, kind: "contacts", record_id: contact, label: "Fixture Name" }]);
      },
    );
  });
});
