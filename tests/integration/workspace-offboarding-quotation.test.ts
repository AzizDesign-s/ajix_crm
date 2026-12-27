import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55439" ||
    target.pathname !== "/ajix_offboard_quote_final_qa" ||
    Boolean(target.search),
)("active quotation offboarding", () => {
  it("reports scoped unresolved ownership and transfers only eligible quotation headers, preserving approvals and versions", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const departing = await userId("sara@falcon.dev"),
      recipient = await userId("owner@falcon.dev"),
      manager = await userId("manager@falcon.dev");
    const term = randomUUID(),
      ver = randomUUID(),
      form = randomUUID();
    let src = "",
      dst = "",
      deniedRecipient = "",
      peer = "";
    await withSetup(
      async (db) => {
        const member = async (tenant: string, user: string) =>
          (
            await db.query(
              "select id,role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
              [tenant, user],
            )
          ).rows[0];
        src = (await member(org, departing)).id;
        dst = (await member(org, recipient)).id;
        const mgr = await member(org, manager);
        deniedRecipient = mgr.id;
        peer = (await member(foreign, await userId("owner@oasis.dev"))).id;
        await db.query("update public.web_forms set is_active=false where organization_id=$1 and default_owner_id=$2", [
          org,
          departing,
        ]);
        await db.query("delete from public.role_permissions where role_id=$1 and permission_key='quotations.update'", [
          mgr.role_id,
        ]);
        await db.query(
          "insert into public.web_forms(id,organization_id,name,default_owner_id) values($1,$2,'QA blocker',$3)",
          [form, org, departing],
        );
        await db.query(
          "insert into public.quotations(id,organization_id,quote_number,title,owner_id,created_by) values($1,$2,'QA-OFF-TERM','Historical quotation',$3,$3)",
          [term, org, departing],
        );
        await db.query(
          "insert into public.quotation_versions(id,organization_id,quotation_id,version_no,status,is_locked,created_by) values($1,$2,$3,1,'approved',true,$4)",
          [ver, org, term, departing],
        );
        await db.query("select private.allow_workflow('quotation')");
        await db.query(
          "update public.quotations set internal_status='approved',customer_status='accepted',current_version_id=$1 where id=$2",
          [ver, term],
        );
        await db.query("select private.end_workflow('quotation')");
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const sql = "select public.complete_workspace_offboarding($1,$2,$3,true) d";
        const preview = "select public.workspace_offboarding_blockers($1,$2) d";
        const data = (await db.query(preview, [org, src])).rows[0].d;
        expect(data).toMatchObject({ owner: false, quotations: 2, webForms: 1 });
        expect(Object.keys(data).sort()).toEqual([
          "campaigns",
          "metaPages",
          "owner",
          "products",
          "quotations",
          "webForms",
        ]);
        await expectDbError(db, preview, [org, peer], /permission/i);
        await expectDbError(db, preview, [foreign, peer], /permission/i);
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: recipient, role: "authenticated", aal: "aal1" }),
        ]);
        await expectDbError(db, preview, [org, src], /permission/i);
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: departing, role: "authenticated", aal: "aal2" }),
        ]);
        await expectDbError(db, preview, [org, src], /permission/i);
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: recipient, role: "authenticated", aal: "aal2" }),
        ]);
        await expectDbError(db, sql, [org, src, dst], /catalog, campaigns or intake/i);
        await db.query("reset role");
        await db.query("update public.web_forms set is_active=false where id=$1", [form]);
        const quotes = (
          await db.query(
            "select id,current_version_id,internal_status,customer_status,created_by from public.quotations where organization_id=$1 and owner_id=$2 and id<>$3 order by id",
            [org, departing, term],
          )
        ).rows;
        const ids = quotes.map((q) => q.id);
        const snapshots = async () => ({
          versions: (
            await db.query(
              "select to_jsonb(v) d from public.quotation_versions v where quotation_id=any($1::uuid[]) order by id",
              [ids],
            )
          ).rows,
          approvals: (
            await db.query(
              "select to_jsonb(a) d from public.quotation_approvals a where quotation_id=any($1::uuid[]) order by id",
              [ids],
            )
          ).rows,
          items: (
            await db.query(
              "select to_jsonb(i) d from public.quotation_items i join public.quotation_versions v on v.id=i.version_id where v.quotation_id=any($1::uuid[]) order by i.id",
              [ids],
            )
          ).rows,
        });
        const before = await snapshots();
        await db.query("set local role authenticated");
        expect((await db.query(preview, [org, src])).rows[0].d.webForms).toBe(0);
        await expectDbError(db, sql, [org, src, deniedRecipient], /receiving member/i);
        await db.query("reset role");
        expect(
          (await db.query("select status from public.organization_memberships where id=$1", [src])).rows[0].status,
        ).toBe("active");
        expect(
          (
            await db.query("select count(*)::int n from public.quotations where id=any($1::uuid[]) and owner_id=$2", [
              ids,
              departing,
            ])
          ).rows[0].n,
        ).toBe(2);
        await db.query("set local role authenticated");
        const result = (await db.query(sql, [org, src, dst])).rows[0].d;
        expect(result.quotations).toBe(2);
        await db.query("reset role");
        expect(await snapshots()).toEqual(before);
        expect(
          (
            await db.query(
              "select id,current_version_id,internal_status,customer_status,created_by from public.quotations where id=any($1::uuid[]) and owner_id=$2 order by id",
              [ids, recipient],
            )
          ).rows,
        ).toEqual(quotes);
        expect((await db.query("select owner_id from public.quotations where id=$1", [term])).rows[0].owner_id).toBe(
          departing,
        );
        expect(
          (await db.query("select status from public.organization_memberships where id=$1", [src])).rows[0].status,
        ).toBe("deactivated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: recipient, role: "authenticated", aal: "aal2" }),
        ]);
        await expectDbError(
          db,
          "update public.quotations set owner_id=$1 where id=$2",
          [departing, ids[0]],
          /deactivated/i,
        );
        await db.query("select private.allow_workflow('quotation')");
        await expectDbError(
          db,
          "update public.quotations set customer_status='sent' where id=$1",
          [term],
          /deactivated/i,
        );
        await db.query("select private.end_workflow('quotation')");
        await db.query("set local role authenticated");
        const pending = quotes.find((q) => q.internal_status === "pending_approval");
        expect(pending).toBeTruthy();
        await expectDbError(db, "select public.decide_quotation($1,'approved',null)", [pending!.id], /cannot approve/i);
      },
    );
  });
});
