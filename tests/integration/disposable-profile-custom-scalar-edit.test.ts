import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !url ||
    url.hostname !== "127.0.0.1" ||
    url.port !== "55439" ||
    url.pathname !== "/ajix_profile_custom_scalar_qa" ||
    Boolean(url.search),
)("profile scalar editing", () => {
  it("validates actual field types, preserves siblings, checks revisions, and does not expose new raw writes", async () => {
    const org = await orgId("falcon-interiors");
    const foreign = await orgId("oasis-realty");
    const actor = await userId("manager@falcon.dev");
    const peer = await userId("owner@falcon.dev");
    const contact = randomUUID(),
      other = randomUUID(),
      company = randomUUID();
    await withSetup(
      async (db) => {
        const { role_id: role } = (
          await db.query("select role_id from organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            actor,
          ])
        ).rows[0];
        for (const key of ["contacts.read", "contacts.update", "companies.read", "companies.update"])
          await db.query(
            "insert into role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,'own') on conflict (role_id,permission_key) do update set scope='own'",
            [org, role, key],
          );
        for (const [entity, key, kind, required, options] of [
          ["contact", "qa_amount", "currency", false, []],
          ["contact", "qa_date", "date", true, []],
          ["contact", "qa_email", "email", false, []],
          ["contact", "qa_phone", "phone", false, []],
          ["contact", "qa_url", "url", false, []],
          ["contact", "qa_textarea", "textarea", false, []],
          ["contact", "qa_hidden", "number", false, []],
          ["contact", "qa_multi", "multiselect", false, ["A", "B"]],
          ["company", "qa_flag", "boolean", false, []],
          ["company", "qa_choice", "select", false, ["A", "B"]],
        ])
          await db.query(
            "insert into custom_field_definitions(organization_id,entity,key,label,field_type,is_required,options) values($1,$2,$3,'QA scalar',$4,$5,$6)",
            [org, entity, key, kind, required, JSON.stringify(options)],
          );
        await db.query(
          "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'contact','custom_fields.qa_hidden','hidden') on conflict (role_id,entity,field) do update set access='hidden'",
          [org, role],
        );
        await db.query(
          "insert into contacts(id,organization_id,owner_id,first_name,custom_fields,updated_at) values($1,$2,$3,'QA Contact',$4,'2025-01-01'),($5,$2,$6,'QA Peer','{}','2025-01-01')",
          [
            contact,
            org,
            actor,
            JSON.stringify({ qa_amount: 3, qa_hidden: 1, qa_multi: ["A"], legacy: "keep" }),
            other,
            peer,
          ],
        );
        await db.query(
          "insert into companies(id,organization_id,owner_id,name,updated_at) values($1,$2,$3,'QA Company','2025-01-01')",
          [company, org, actor],
        );
      },
      { email: "manager@falcon.dev" },
      async (db) => {
        const sql = "select public.update_workspace_profile_custom_scalar($1,$2,$3,$4,$5,$6,$7,$8) d";
        const read = async (entity: string, id: string, tenant = org) =>
          (await db.query("select public.workspace_profile_custom_scalar_editor($1,$2,$3) d", [tenant, entity, id]))
            .rows[0].d;
        const initial = await read("contact", contact);
        const amount = initial.find((r: { key: string }) => r.key === "qa_amount");
        expect(amount).toMatchObject({ value: "3", kind: "currency", options: [] });
        expect(initial.map((row: { key: string }) => row.key)).not.toContain("qa_hidden");
        expect(initial.map((row: { key: string }) => row.key)).not.toContain("qa_multi");
        expect(await read("contact", other)).toBeNull();
        expect(await read("contact", contact, foreign)).toBeNull();
        const edit = async (entity: string, id: string, key: string, kind: string, value: string) => {
          const row = (await read(entity, id)).find((r: { key: string }) => r.key === key);
          return (await db.query(sql, [org, entity, id, key, kind, row.revision, row.value, value])).rows[0].d;
        };
        expect(await edit("contact", contact, "qa_amount", "currency", "12.34")).toBe("saved");
        expect(
          (await db.query(sql, [org, "contact", contact, "qa_amount", "currency", amount.revision, "3", "2"])).rows[0]
            .d,
        ).toBe("conflict");
        for (const [key, kind, bad, valid] of [
          ["qa_amount", "currency", "1000000000001", "-2.123"],
          ["qa_date", "date", "2026-02-29", "2028-02-29"],
          ["qa_email", "email", "invalid", "QA@Example.test"],
          ["qa_phone", "phone", "not a phone", "+971 50 123 4567"],
          ["qa_url", "url", "ftp://example.test", "https://example.test/a"],
        ] as const) {
          expect(await edit("contact", contact, key, kind, bad)).toBe("invalid");
          expect(await edit("contact", contact, key, kind, valid)).toBe("saved");
        }
        expect(await edit("contact", contact, "qa_date", "date", "  ")).toBe("required");
        expect(await edit("contact", contact, "qa_textarea", "textarea", "line 1\nline 2")).toBe("saved");
        expect(await edit("company", company, "qa_choice", "select", "C")).toBe("invalid");
        expect(await edit("company", company, "qa_choice", "select", "B")).toBe("saved");
        expect(await edit("company", company, "qa_flag", "boolean", "on")).toBe("invalid");
        expect(await edit("company", company, "qa_flag", "boolean", "false")).toBe("saved");
        expect(await edit("company", company, "qa_flag", "boolean", "")).toBe("saved");
        for (const [tenant, id, key, kind] of [
          [org, contact, "qa_hidden", "number"],
          [org, contact, "qa_multi", "multiselect"],
          [foreign, contact, "qa_amount", "currency"],
          [org, other, "qa_amount", "currency"],
        ])
          await expectDbError(db, sql, [tenant, "contact", id, key, kind, amount.revision, null, "4"], /permission/i);
        await expectDbError(db, "update contacts set custom_fields='{}' where id=$1", [contact], /permission/i);
        await db.query("reset role");
        const raw = (await db.query("select custom_fields from contacts where id=$1", [contact])).rows[0].custom_fields;
        expect(raw).toEqual({
          qa_amount: -2.123,
          qa_hidden: 1,
          qa_multi: ["A"],
          legacy: "keep",
          qa_date: "2028-02-29",
          qa_email: "qa@example.test",
          qa_phone: "+971 50 123 4567",
          qa_url: "https://example.test/a",
          qa_textarea: "line 1\nline 2",
        });
        const audit = (
          await db.query(
            "select changes from audit_logs where entity_id=$1 and action='record.custom_scalar_updated'",
            [contact],
          )
        ).rows;
        expect(audit).toHaveLength(7);
        expect(audit.every((row) => Object.keys(row.changes).join() === "field_key")).toBe(true);
      },
    );
  });
});
