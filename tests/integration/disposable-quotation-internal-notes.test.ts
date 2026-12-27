import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55439" ||
    target.pathname !== "/ajix_quotation_internal_notes_qa" ||
    Boolean(target.search),
)("quotation internal notes", () => {
  it("denies raw notes, enforces hidden/view/edit, preserves customer notes and guards the current version", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const actor = await userId("sara@falcon.dev"),
      admin = await userId("owner@falcon.dev");
    const q = randomUUID(),
      v = randomUUID(),
      lower = randomUUID();
    const note = "QA private back-office note";
    let role = "";
    await withSetup(
      async (db) => {
        role = (
          await db.query(
            "select role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
            [org, actor],
          )
        ).rows[0].role_id;
        for (const [key, scope] of [
          ["quotations.read", "own"],
          ["quotations.update", "own"],
          ["quotations.create", "own"],
          ["roles.manage", "all"],
          ["audit.read", "all"],
        ])
          await db.query(
            "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,$4) on conflict(role_id,permission_key) do update set scope=excluded.scope",
            [org, role, key, scope],
          );
        await db.query(
          "insert into public.organization_roles(id,organization_id,key,name,rank) values($1,$2,'qa_lower_notes','QA Lower role',0)",
          [lower, org],
        );
        await db.query(
          "insert into public.quotations(id,organization_id,quote_number,title,owner_id) values($1,$2,'QA-NOTE-OWN','QA note quotation',$3)",
          [q, org, actor],
        );
        await db.query(
          "insert into public.quotation_versions(id,organization_id,quotation_id,version_no,internal_notes,customer_notes) values($1,$2,$3,1,$4,'QA public note')",
          [v, org, q, note],
        );
        await db.query("select private.allow_workflow('quotation')");
        await db.query("update public.quotations set current_version_id=$1 where id=$2", [v, q]);
        await db.query("select private.end_workflow('quotation')");
        await db.query(
          "insert into public.audit_logs(scope,organization_id,actor_id,action,entity_type,entity_id,summary) values('organization',$1,$2,'quotation.revised','quotations',$3,$4)",
          [org, admin, q, note],
        );
      },
      { email: "sara@falcon.dev", aal: "aal2" },
      async (db) => {
        const get = async (tenant = org, version = v) =>
          (await db.query("select public.workspace_quotation_internal_note($1,$2,$3) d", [tenant, q, version])).rows[0]
            .d;
        const save = "select public.save_quotation_draft($1,$2)";
        const create = "select public.create_quotation($1,$2)";
        const addRevision = "select public.create_quotation_revision($1,$2) d";
        const payload = { title: "QA one note draft", items: [{ name: "QA Item", quantity: 1, unit_price: 50 }] };
        const setAccess = async (access: string) => {
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: admin, role: "authenticated", aal: "aal2" }),
          ]);
          await db.query("select public.save_field_permissions($1,$2,$3)", [
            org,
            role,
            JSON.stringify([{ entity: "quotation", field: "internal_notes", access }]),
          ]);
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: actor, role: "authenticated", aal: "aal2" }),
          ]);
        };
        const attemptRule = "select public.save_field_permissions($1,$2,$3)";
        expect(await get()).toEqual({ note, canEdit: true });
        expect(await get(foreign)).toBeNull();
        await expectDbError(db, "select internal_notes from public.quotation_versions where id=$1", [v], /permission/i);
        expect(
          (await db.query("select customer_notes from public.quotation_versions where id=$1", [v])).rows[0]
            .customer_notes,
        ).toBe("QA public note");
        await setAccess("hidden");
        expect(await get()).toBeNull();
        const summary = (await db.query("select public.workspace_quotation_summary($1,0,10,'QA-NOTE-OWN') d", [org]))
          .rows[0].d;
        expect(summary.rows).toEqual([expect.objectContaining({ id: q, quote_number: "QA-NOTE-OWN" })]);
        expect(JSON.stringify(summary)).not.toContain(note);
        const search = (await db.query("select public.global_search($1,$2) d", [org, note])).rows[0].d;
        expect(search.quotations).toEqual([]);
        await expectDbError(db, save, [q, JSON.stringify({ internal_notes: null })], /permission/i);
        await expectDbError(db, save, [q, JSON.stringify({ internal_notes: "hidden override" })], /permission/i);
        await expectDbError(
          db,
          create,
          [org, JSON.stringify({ ...payload, internal_notes: "hidden create" })],
          /permission/i,
        );
        await expectDbError(db, attemptRule, [org, role, "[]"], /permission/i);
        await expectDbError(db, attemptRule, [org, lower, "[]"], /permission|beyond your own access/i);
        await db.query(save, [q, JSON.stringify({ customer_notes: "Revised QA public note" })]);
        expect(
          (await db.query("select customer_notes from public.quotation_versions where id=$1", [v])).rows[0]
            .customer_notes,
        ).toBe("Revised QA public note");
        const manual = await db.query(create, [org, JSON.stringify(payload)]);
        expect(manual.rows[0].create_quotation).toBeTruthy();
        expect(
          (
            await db.query(
              "select summary from public.audit_logs where organization_id=$1 and entity_id=$2 and action='quotation.revised'",
              [org, q],
            )
          ).rows,
        ).toEqual([]);
        await setAccess("read");
        expect(await get()).toEqual({ note, canEdit: false });
        await expectDbError(db, save, [q, JSON.stringify({ internal_notes: "view only" })], /permission/i);
        await db.query("reset role");
        await db.query(
          "delete from public.role_permissions where organization_id=$1 and role_id=$2 and permission_key='quotations.update'",
          [org, role],
        );
        await db.query("set local role authenticated");
        expect(await get()).toEqual({ note, canEdit: false });
        await db.query("reset role");
        await db.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,'quotations.update','own')",
          [org, role],
        );
        await db.query("set local role authenticated");
        await setAccess("edit");
        await db.query(save, [q, JSON.stringify({ internal_notes: "New private note" })]);
        expect(await get()).toEqual({ note: "New private note", canEdit: true });
        await db.query("reset role");
        await db.query("select private.allow_workflow('quotation')");
        await db.query("update public.quotation_versions set status='approved',is_locked=true where id=$1", [v]);
        await db.query("update public.quotations set internal_status='approved' where id=$1", [q]);
        await db.query("select private.end_workflow('quotation')");
        await db.query("set local role authenticated");
        expect(await get()).toEqual({ note: "New private note", canEdit: false });
        await expectDbError(
          db,
          save,
          [q, JSON.stringify({ internal_notes: "approved override" })],
          /may be edited|draft/i,
        );
        await setAccess("hidden");
        await expectDbError(db, addRevision, [q, "private note write through revision"], /permission/i);
        const revision = (await db.query(addRevision, [q, null])).rows[0].d;
        expect(await get(org, revision)).toBeNull();
        await setAccess("edit");
        expect(await get(org, revision)).toEqual({ note: "New private note", canEdit: true });
      },
    );
  });
});
