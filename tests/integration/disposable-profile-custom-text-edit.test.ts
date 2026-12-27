import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(!url || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || Boolean(url.search))(
  "audited Contact/Company custom text editing",
  () => {
    it("rejects stale, unsupported, protected, peer and raw JSON writes while preserving ordinary updates", async () => {
      const org = await orgId("falcon-interiors"),
        foreign = await orgId("oasis-realty"),
        actor = await userId("manager@falcon.dev"),
        peer = await userId("owner@falcon.dev");
      const contact = randomUUID(),
        company = randomUUID(),
        other = randomUUID();
      let role: string;
      await withSetup(
        async (db) => {
          role = (
            await db.query("select role_id from organization_memberships where organization_id=$1 and user_id=$2", [
              org,
              actor,
            ])
          ).rows[0].role_id;
          for (const key of [
            "companies.read",
            "companies.update",
            "contacts.read",
            "contacts.update",
            "contacts.create",
          ])
            await db.query(
              "insert into role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,'own') on conflict(role_id,permission_key) do update set scope='own'",
              [org, role, key],
            );
          for (const [entity, key, kind, required] of [
            ["contact", "qa_text", "text", true],
            ["contact", "qa_protected", "text", false],
            ["contact", "qa_number", "number", false],
            ["company", "qa_text", "text", false],
          ]) {
            await db.query(
              "insert into custom_field_definitions(organization_id,entity,key,label,field_type,is_required) values($1,$2,$3,'QA Label',$4,$5)",
              [org, entity, key, kind, required],
            );
          }
          await db.query(
            "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'contact','custom_fields.qa_protected','read') on conflict(role_id,entity,field) do update set access='read'",
            [org, role],
          );
          await db.query(
            "insert into contacts(id,organization_id,owner_id,first_name,custom_fields) values($1,$2,$3,'QA own',$4),($5,$2,$6,'QA peer',$4)",
            [
              contact,
              org,
              actor,
              JSON.stringify({ qa_text: "original", qa_protected: "private", qa_number: 42, legacy: "preserve" }),
              other,
              peer,
            ],
          );
          await db.query("insert into companies(id,organization_id,owner_id,name) values($1,$2,$3,'QA company')", [
            company,
            org,
            actor,
          ]);
        },
        { email: "manager@falcon.dev" },
        async (db) => {
          const sql = "select public.update_workspace_profile_custom_text($1,$2,$3,$4,$5,$6) d";
          const update = async (
            entity: string,
            id: string,
            key: string,
            previous: string | null,
            value: string | null,
          ) => (await db.query(sql, [org, entity, id, key, previous, value])).rows[0].d;
          const edit = async (entity: string, id: string) =>
            (await db.query("select public.workspace_profile_custom_text_editor($1,$2,$3) d", [org, entity, id]))
              .rows[0].d;
          expect(await edit("contact", contact)).toEqual([
            { key: "qa_text", label: "QA Label", labelAr: null, required: true, value: "original" },
          ]);
          expect(await edit("company", company)).toEqual([
            { key: "qa_text", label: "QA Label", labelAr: null, required: false, value: null },
          ]);
          expect(await edit("contact", other)).toBeNull();
          expect(await update("contact", contact, "qa_text", "original", " updated ")).toBe("saved");
          expect(await update("contact", contact, "qa_text", "original", "stale")).toBe("conflict");
          expect(await update("contact", contact, "qa_text", "updated", " ")).toBe("required");
          expect(await update("company", company, "qa_text", null, "company text")).toBe("saved");
          expect(await update("company", company, "qa_text", "company text", "")).toBe("saved");
          await expectDbError(db, sql, [org, "contact", contact, "qa_protected", "private", "denied"], /permission/i);
          await expectDbError(db, sql, [org, "contact", contact, "qa_number", null, "not numeric"], /permission/i);
          await expectDbError(db, sql, [org, "contact", other, "qa_text", "original", "peer"], /permission/i);
          await expectDbError(db, sql, [foreign, "contact", contact, "qa_text", "updated", "foreign"], /permission/i);
          await expectDbError(db, "update contacts set custom_fields='{}' where id=$1", [contact], /permission/i);
          await expectDbError(
            db,
            "insert into contacts(organization_id,owner_id,first_name,custom_fields) values($1,$2,'QA Insert',$3)",
            [org, actor, JSON.stringify({ qa_protected: "denied" })],
            /permission/i,
          );
          expect((await db.query("update contacts set job_title='QA updated' where id=$1", [contact])).rowCount).toBe(
            1,
          );
          expect(
            (await db.query("select custom_fields from contacts where id=$1", [contact])).rows[0].custom_fields,
          ).toEqual({ qa_text: "updated", qa_protected: "private", qa_number: 42, legacy: "preserve" });
          await db.query("reset role");
          const audit = await db.query(
            "select changes from audit_logs where organization_id=$1 and entity_id=$2 and action='record.custom_text_updated'",
            [org, contact],
          );
          expect(audit.rows).toEqual([{ changes: { field_key: "qa_text" } }]);
          await db.query(
            "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'contact','custom_fields','read') on conflict(role_id,entity,field) do update set access='read'",
            [org, role],
          );
          await db.query("set local role authenticated");
          expect(await edit("contact", contact)).toEqual([]);
          await expectDbError(db, sql, [org, "contact", contact, "qa_text", "updated", "group denied"], /permission/i);
        },
      );
    });
  },
);
