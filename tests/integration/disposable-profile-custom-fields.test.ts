import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(!url || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || Boolean(url.search))(
  "Contact/Company custom value projection",
  () => {
    it("returns only defined, active, well-typed, visible values for in-scope profiles", async () => {
      const org = await orgId("falcon-interiors"),
        foreign = await orgId("oasis-realty"),
        actor = await userId("manager@falcon.dev"),
        peer = await userId("owner@falcon.dev");
      const contact = randomUUID(),
        company = randomUUID(),
        other = randomUUID(),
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
          for (const key of ["companies.read", "contacts.read"])
            await db.query(
              "insert into role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,'own') on conflict(role_id,permission_key) do update set scope='own'",
              [org, role, key],
            );
          for (const [entity, key, kind, options, active] of [
            ["contact", "qa_flag", "boolean", [], true],
            ["contact", "qa_hidden", "text", [], true],
            ["contact", "qa_legacy", "text", [], false],
            ["contact", "qa_obj", "text", [], true],
            ["contact", "qa_choices", "multiselect", ["One", "Two"], true],
            ["contact", "qa_invalid_choice", "select", ["One"], true],
            ["contact", "qa_bad_date", "date", [], true],
            ["contact", "qa_bad_url", "url", [], true],
            ["company", "qa_amount", "currency", [], true],
            ["company", "qa_date", "date", [], true],
          ] as const) {
            await db.query(
              "insert into custom_field_definitions(organization_id,entity,key,label,label_ar,field_type,options,is_active) values($1,$2,$3,'QA Label','QA Arabic label',$4,$5,$6)",
              [org, entity, key, kind, JSON.stringify(options), active],
            );
          }
          await db.query(
            "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'contact','email','hidden'),($1,$2,'contact','custom_fields.qa_hidden','hidden'),($1,$2,'company','custom_fields.qa_amount','read') on conflict(role_id,entity,field) do update set access=excluded.access",
            [org, role],
          );
          const values = {
            qa_flag: false,
            qa_hidden: "NO DISCLOSURE",
            qa_legacy: "Inactive",
            qa_obj: { internal: "not a supported value" },
            qa_choices: ["One", "Two"],
            qa_invalid_choice: "Not a choice",
            qa_bad_date: "2026-02-30",
            qa_bad_url: "javascript:alert(0)",
            qa_unknown: "not defined",
          };
          await db.query(
            "insert into contacts(id,organization_id,owner_id,first_name,custom_fields,deleted_at) values($1,$2,$3,'QA source',$4,null),($5,$2,$7,'QA peer',$4,null),($6,$2,$3,'QA deleted',$4,now())",
            [contact, org, actor, JSON.stringify(values), other, deleted, peer],
          );
          await db.query(
            "insert into companies(id,organization_id,owner_id,name,custom_fields) values($1,$2,$3,'QA Company',$4)",
            [company, org, actor, JSON.stringify({ qa_amount: 103.25, qa_date: "2024-02-29", qa_flag: true })],
          );
        },
        { email: "manager@falcon.dev" },
        async (db) => {
          const rpc = "select public.workspace_profile_custom_fields($1,$2,$3) d";
          const read = async (entity: string, id: string, scope = org) =>
            (await db.query(rpc, [scope, entity, id])).rows[0].d;
          expect((await db.query("select custom_fields from contacts where id=$1", [contact])).rowCount).toBe(0);
          expect(await read("contact", contact)).toEqual([
            {
              key: "qa_choices",
              label: "QA Label",
              labelAr: "QA Arabic label",
              kind: "multiselect",
              value: ["One", "Two"],
            },
            { key: "qa_flag", label: "QA Label", labelAr: "QA Arabic label", kind: "boolean", value: false },
          ]);
          expect(await read("company", company)).toEqual([
            expect.objectContaining({ key: "qa_amount", kind: "currency", value: 103.25 }),
            expect.objectContaining({ key: "qa_date", kind: "date", value: "2024-02-29" }),
          ]);
          expect(await read("contact", other)).toBeNull();
          expect(await read("contact", deleted)).toBeNull();
          expect(await read("contact", contact, foreign)).toBeNull();
          await db.query("reset role");
          await db.query(
            "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'company','custom_fields','hidden') on conflict(role_id,entity,field) do update set access='hidden'",
            [org, role],
          );
          await db.query("set local role authenticated");
          expect(await read("company", company)).toBeNull();
          await db.query("set local role anon");
          await expectDbError(db, rpc, [org, "contact", contact], /permission/i);
        },
      );
    });
  },
);
