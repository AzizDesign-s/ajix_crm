import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55439" ||
    target.pathname !== "/ajix_quotation_email_final_qa" ||
    Boolean(target.search),
)("approved quotation email proof", () => {
  it("checks send scope, exact locked version and recipient before exposing a delivery proof", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const actor = await userId("sara@falcon.dev"),
      peer = await userId("owner@falcon.dev");
    const q = randomUUID(),
      v = randomUUID(),
      newer = randomUUID(),
      qPeer = randomUUID(),
      vPeer = randomUUID();
    const manualQuote = randomUUID(),
      manualVersion = randomUUID(),
      contact = randomUUID();
    const addr = "qa-quotation@example.invalid";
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
          ["quotations.read", "all"],
          ["quotations.send", "own"],
          ["quotations.update", "own"],
          ["contacts.read", "own"],
        ])
          await db.query(
            "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,$4) on conflict(role_id,permission_key) do update set scope=excluded.scope",
            [org, role, key, scope],
          );
        await db.query(
          "insert into public.contacts(id,organization_id,owner_id,first_name,email) values($1,$2,$3,'QA Customer',$4)",
          [contact, org, actor, addr],
        );
        for (const [quote, version, owner, person, number] of [
          [q, v, actor, contact, "QA-EMAIL-OWN"],
          [qPeer, vPeer, peer, contact, "QA-EMAIL-PEER"],
          [manualQuote, manualVersion, actor, null, "QA-EMAIL-MANUAL"],
        ] as const) {
          await db.query(
            "insert into public.quotations(id,organization_id,quote_number,title,owner_id,contact_id) values($1,$2,$3,'QA Email quote',$4,$5)",
            [quote, org, number, owner, person],
          );
          await db.query(
            "insert into public.quotation_versions(id,organization_id,quotation_id,version_no,status,is_locked,valid_until) values($1,$2,$3,1,'approved',true,current_date+7)",
            [version, org, quote],
          );
          await db.query("select private.allow_workflow('quotation')");
          await db.query("update public.quotations set internal_status='approved',current_version_id=$1 where id=$2", [
            version,
            quote,
          ]);
          await db.query("select private.end_workflow('quotation')");
        }
        await db.query(
          "insert into public.quotation_versions(id,organization_id,quotation_id,version_no,status,is_locked,valid_until) values($1,$2,$3,2,'approved',true,current_date+7)",
          [newer, org, q],
        );
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const checkSql = "select public.workspace_quotation_email_preflight($1,$2,$3,$4,$5) d";
        const mark = "select public.record_workspace_quotation_email_sent($1,$2,$3,$4,$5)";
        const check = async (quote: string, version: string, address = addr, manual = false, tenant = org) =>
          (await db.query(checkSql, [tenant, quote, version, address, manual])).rows[0].d;
        expect(await check(q, v)).toEqual({ versionId: v, to: addr, fullName: "QA Customer" });
        expect(await check(qPeer, vPeer)).toBeNull();
        expect(await check(q, newer)).toBeNull();
        expect(await check(q, v, addr, false, foreign)).toBeNull();
        expect(await check(q, v, "qa-alternate@example.invalid")).toBeNull();
        expect(await check(q, v, addr, true)).toBeNull();
        expect(await check(manualQuote, manualVersion, "qa-manual@example.invalid")).toBeNull();
        expect(await check(manualQuote, manualVersion, "qa-manual@example.invalid", true)).toMatchObject({
          to: "qa-manual@example.invalid",
          fullName: null,
        });
        await expectDbError(db, mark, [org, qPeer, vPeer, addr, false], /permission/i);
        await db.query("reset role");
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'contact','last_name','hidden')",
          [org, role],
        );
        await db.query("set local role authenticated");
        expect(await check(q, v)).toBeNull();
        await db.query("reset role");
        await db.query(
          "delete from public.field_permissions where organization_id=$1 and role_id=$2 and entity='contact' and field='last_name'",
          [org, role],
        );
        await db.query("update public.contacts set do_not_contact=true where id=$1", [contact]);
        await db.query("set local role authenticated");
        expect(await check(q, v)).toBeNull();
        expect(await check(manualQuote, manualVersion, addr, true)).toBeNull();
        await db.query("reset role");
        await db.query("update public.contacts set do_not_contact=false where id=$1", [contact]);
        await db.query("set local role authenticated");
        await db.query(mark, [org, q, v, addr, false]);
        expect(
          (await db.query("select customer_status from public.quotations where id=$1", [q])).rows[0].customer_status,
        ).toBe("sent");
        await db.query("select public.workspace_record_quotation_response($1,$2,$3,'revision_requested',null)", [
          org,
          q,
          v,
        ]);
        expect(await check(q, v)).toBeNull();
        await expectDbError(db, mark, [org, q, v, addr, false], /permission/i);
        await db.query("reset role");
        await db.query("select private.allow_workflow('quotation')");
        await db.query("update public.quotations set current_version_id=$1,customer_status='accepted' where id=$2", [
          newer,
          q,
        ]);
        await db.query("select private.end_workflow('quotation')");
        await db.query("set local role authenticated");
        expect(await check(q, v)).toBeNull();
        expect(await check(q, newer)).toBeNull();
        await expectDbError(db, mark, [org, q, v, addr, false], /permission/i);
      },
    );
  });
});
