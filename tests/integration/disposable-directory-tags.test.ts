import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(!url || !["127.0.0.1", "[::1]", "localhost"].includes(url.hostname) || Boolean(url.search))(
  "directory tags",
  () => {
    it("attaches existing tags only on own visible editable records, audits changes, and hides tagged metadata", async () => {
      const org = await orgId("falcon-interiors"),
        foreign = await orgId("oasis-realty"),
        actor = await userId("manager@falcon.dev"),
        owner = await userId("owner@falcon.dev");
      const company = randomUUID(),
        peer = randomUUID(),
        contact = randomUUID(),
        tag = randomUUID(),
        foreignTag = randomUUID(),
        deleted = randomUUID();
      let role: string;
      await withSetup(
        async (db) => {
          role = (
            await db.query("select role_id from organization_memberships where organization_id=$1 and user_id=$2", [
              org,
              actor,
            ])
          ).rows[0].role_id;
          for (const key of ["companies.read", "companies.update", "contacts.read", "contacts.update"])
            await db.query(
              "insert into role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,'own') on conflict(role_id,permission_key) do update set scope='own'",
              [org, role, key],
            );
          await db.query(
            "insert into companies(id,organization_id,owner_id,name) values($1,$2,$3,'QA own'),($4,$2,$5,'QA peer')",
            [company, org, actor, peer, owner],
          );
          await db.query(
            "insert into contacts(id,organization_id,owner_id,first_name,deleted_at) values($1,$2,$3,'QA record',null),($4,$2,$3,'QA deleted',now())",
            [contact, org, actor, deleted],
          );
          await db.query(
            "insert into tags(id,organization_id,name) values($1,$2,'QA Segmentation'),($3,$4,'QA Foreign tag')",
            [tag, org, foreignTag, foreign],
          );
        },
        { email: "manager@falcon.dev" },
        async (db) => {
          const lookup = async (entity: string, id: string) =>
            (await db.query("select public.workspace_directory_tags($1,$2,$3) d", [org, entity, id])).rows[0].d;
          const mutate = async (entity: string, id: string, tagId: string, add: boolean) =>
            (
              await db.query("select public.update_workspace_directory_tag($1,$2,$3,$4,$5) d", [
                org,
                entity,
                id,
                tagId,
                add,
              ])
            ).rows[0].d;
          expect(await lookup("company", peer)).toBeNull();
          expect(await lookup("contact", deleted)).toBeNull();
          expect((await lookup("company", company)).choices).toContainEqual({ id: tag, name: "QA Segmentation" });
          expect((await lookup("company", company)).choices).not.toEqual(
            expect.arrayContaining([expect.objectContaining({ id: foreignTag })]),
          );
          const sql = "select public.update_workspace_directory_tag($1,$2,$3,$4,true)";
          await expectDbError(db, sql, [org, "company", peer, tag], /permission/i);
          await expectDbError(db, sql, [org, "company", company, foreignTag], /permission/i);
          await expectDbError(db, sql, [org, "contact", deleted, tag], /permission/i);
          await expectDbError(db, "select * from record_tags", [], /permission/i);
          expect(await mutate("company", company, tag, true)).toBe(true);
          expect(await mutate("company", company, tag, true)).toBe(false);
          expect(await mutate("contact", contact, tag, true)).toBe(true);
          expect((await lookup("contact", contact)).assigned).toEqual([{ id: tag, name: "QA Segmentation" }]);
          expect(await mutate("company", company, tag, false)).toBe(true);
          await db.query("reset role");
          await db.query(
            "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'contact','tags','read') on conflict(role_id,entity,field) do update set access='read'",
            [org, role],
          );
          await db.query("set local role authenticated");
          expect(await lookup("contact", contact)).toMatchObject({
            canEdit: false,
            choices: [],
            assigned: [{ id: tag }],
          });
          await expectDbError(db, sql, [org, "contact", contact, tag], /permission/i);
          await db.query("reset role");
          await db.query(
            "update field_permissions set access='hidden' where role_id=$1 and entity='contact' and field='tags'",
            [role],
          );
          const audit = await db.query(
            "select action from audit_logs where organization_id=$1 and entity_id in ($2,$3) and action in ('record.tag_added','record.tag_removed')",
            [org, company, contact],
          );
          expect(audit.rows).toHaveLength(3);
          await db.query("set local role authenticated");
          expect(await lookup("contact", contact)).toBeNull();
        },
      );
    });
  },
);
