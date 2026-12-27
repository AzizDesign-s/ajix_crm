import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_STAGE_CONTACT === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_stage_contact_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("configured stage contact requirement", () => {
  it("requires an active scoped contact on all entries without revealing hidden contact links", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const employee = await userId("sara@falcon.dev"),
      owner = await userId("owner@falcon.dev");
    let pipe: string,
      target: string,
      open: string,
      closed: string,
      legacy: string,
      ready: string,
      blindMissing: string,
      contact: string,
      invalidContact: string,
      foreignContact: string;
    const insert =
      "insert into public.deals(organization_id,pipeline_id,stage_id,name,owner_id,contact_id,lost_reason) values($1,$2,$3,'Synthetic stage contact',$4,$5,$6) returning id";
    await withSetup(
      async (db) => {
        pipe = (
          await db.query(
            "insert into public.pipelines(organization_id,name) values($1,'Synthetic contact rule') returning id",
            [org],
          )
        ).rows[0].id;
        const stage = async (name: string, kind: string) =>
          (
            await db.query(
              "insert into public.pipeline_stages(organization_id,pipeline_id,name,kind) values($1,$2,$3,$4) returning id",
              [org, pipe, name, kind],
            )
          ).rows[0].id;
        const start = await stage("Start", "open"),
          lost = await stage("Lost", "lost");
        target = await stage("Needs contact", "open");
        const makeContact = async (o: string, deleted: boolean) =>
          (
            await db.query(
              "insert into public.contacts(organization_id,first_name,owner_id,deleted_at) values($1,'Synthetic contact',$2,case when $3 then now() end) returning id",
              [o, employee, deleted],
            )
          ).rows[0].id;
        contact = await makeContact(org, false);
        invalidContact = await makeContact(org, true);
        foreignContact = await makeContact(foreign, false);
        const deal = async (s: string, c: string | null, reason: string | null) =>
          (await db.query(insert, [org, pipe, s, employee, c, reason])).rows[0].id;
        legacy = await deal(target, null, null);
        open = await deal(start, invalidContact, null);
        closed = await deal(lost, null, "Budget");
        ready = await deal(start, contact, null);
        blindMissing = await deal(start, null, null);
        await db.query(
          `insert into public.role_permissions(organization_id,role_id,permission_key,scope)
      select m.organization_id,m.role_id,p.key,'own'::public.record_scope from public.organization_memberships m
      cross join unnest(array['deals.read','deals.update','contacts.read']) p(key)
      where m.organization_id=$1 and m.user_id=$2 on conflict(role_id,permission_key) do update set scope='own'`,
          [org, employee],
        );
        await db.query(
          `insert into public.field_permissions(organization_id,role_id,entity,field,access)
      select organization_id,role_id,'deal','contact_id','hidden' from public.organization_memberships
      where organization_id=$1 and user_id=$2 on conflict(role_id,entity,field) do update set access='hidden'`,
          [org, employee],
        );
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const move = "select public.move_deal_stage($1,$2) result",
          reopen = "select public.reopen_deal($1,$2) result";
        await db.query(
          "update public.pipeline_stages set required_fields=array['contact_id'] where id=$1 and organization_id=$2",
          [target, org],
        );
        for (const choice of [null, invalidContact, foreignContact])
          await expectDbError(db, insert, [org, pipe, target, owner, choice, null], /active contact/i);
        expect((await db.query(insert, [org, pipe, target, owner, contact, null])).rows).toHaveLength(1);
        await expectDbError(db, move, [open, target], /active contact/i);
        await expectDbError(db, reopen, [closed, target], /active contact/i);
        const claims = async (sub: string) =>
          db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub, role: "authenticated", aal: "aal1" }),
          ]);
        await claims(employee);
        for (const id of [ready, blindMissing])
          await expectDbError(db, move, [id, target], /unavailable for your access/i);
        await claims(owner);
        expect((await db.query(move, [ready, target])).rows[0].result.stage_id).toBe(target);
        await db.query("update public.deals set name='Legacy can edit' where id=$1", [legacy]);
        await db.query("update public.deals set contact_id=$2 where id=$1", [closed, contact]);
        expect((await db.query(reopen, [closed, target])).rows[0].result.stage_id).toBe(target);
        await db.query("reset role");
        expect(
          (
            await db.query(
              "select count(*)::int count from public.audit_logs where organization_id=$1 and entity_id=$2 and action='deal_stage.contact_requirement_changed'",
              [org, target],
            )
          ).rows[0].count,
        ).toBe(1);
      },
    );
  });
});
