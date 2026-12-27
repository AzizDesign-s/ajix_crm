import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_RECIPIENT_GUARD === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_recipient_guard_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("workspace automation recipient proof (no provider)", () => {
  it("rechecks exact identity, tenant, consent suppression and activity", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty");
    let lead: string, deal: string, contact: string;
    await withSetup(
      async (db) => {
        lead = (
          await db.query(
            "insert into public.leads(organization_id,first_name,status_id,email) select $1,'Synthetic queued lead',id,'lead-guard@example.invalid' from public.lead_statuses where organization_id=$1 and category='open' limit 1 returning id",
            [org],
          )
        ).rows[0].id;
        contact = (
          await db.query(
            "insert into public.contacts(organization_id,first_name,email) values($1,'Synthetic contact','contact-guard@example.invalid') returning id",
            [org],
          )
        ).rows[0].id;
        deal = (
          await db.query(
            "insert into public.deals(organization_id,pipeline_id,stage_id,name,contact_id) select $1,pipeline_id,id,'Synthetic queued deal',$2 from public.pipeline_stages where organization_id=$1 and kind='open' limit 1 returning id",
            [org, contact],
          )
        ).rows[0].id;
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const proof = "select public.workspace_automation_recipient_current($1,$2,$3,$4,$5) allowed";
        const argumentsDeal = [org, "deal", deal, contact, "Contact-Guard@example.invalid"];
        const argumentsLead = [org, "lead", lead, null, "lead-guard@example.invalid"];
        await expectDbError(db, proof, argumentsDeal, /permission/i);
        await db.query("set local role service_role");
        const check = async (input: unknown[]) => (await db.query(proof, input)).rows[0].allowed;
        expect(await check(argumentsDeal)).toBe(true);
        expect(await check(argumentsLead)).toBe(true);
        expect(await check([other, ...argumentsDeal.slice(1)])).toBe(false);
        expect(await check([...argumentsDeal.slice(0, 4), "wrong@example.invalid"])).toBe(false);
        await db.query("reset role");
        await db.query(
          "insert into public.contacts(organization_id,first_name,emails,do_not_contact) values($1,'Synthetic alias suppression',$2,true)",
          [org, '["contact-guard@example.invalid"]'],
        );
        await db.query(
          "insert into public.contacts(organization_id,first_name,source_lead_id,do_not_contact) values($1,'Synthetic lead suppression',$2,true)",
          [org, lead],
        );
        await db.query("set local role service_role");
        expect(await check(argumentsDeal)).toBe(false);
        expect(await check(argumentsLead)).toBe(false);
      },
    );
  });
});
