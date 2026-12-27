import { assignDisposableRestrictedLicense, reassignDisposableOperationalWork } from "./restricted-license-fixture";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  url &&
  ["/ajix_license_defense_qa", "/ajix_license_defense_lifecycle_qa"].includes(url.pathname) &&
  ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) &&
  !url.search,
);
afterAll(closePool);

describe.skipIf(!enabled)("secondary workspace license defense", () => {
  it.each(["lite", "billing"] as const)(
    "excludes synthetic %s actors even beyond the launch constraint",
    async (license) => {
      const org = await orgId("falcon-interiors");
      const actor = await userId("sara@falcon.dev");
      const peer = await userId("manager@falcon.dev");
      const notification = randomUUID(),
        personal = randomUUID(),
        ticket = randomUUID(),
        favorite = randomUUID(),
        object = randomUUID();

      await withSetup(
        async (db) => {
          const staff = await userId("admin@ajix.dev");
          const sub = (
            await db.query("select id from public.subscriptions where organization_id=$1 and status='active'", [org])
          ).rows[0].id;
          const membership = (
            await db.query("select id from public.organization_memberships where organization_id=$1 and user_id=$2", [
              org,
              actor,
            ])
          ).rows[0].id;
          await reassignDisposableOperationalWork(db, org, actor, await userId("owner@falcon.dev"));
          await assignDisposableRestrictedLicense(db, staff, org, sub, membership, license);
          await db.query(
            "insert into public.notifications(id,organization_id,user_id,type,title) values($1,$2,$3,'test','Workspace QA'),($4,null,$3,'test','Personal QA')",
            [notification, org, actor, personal],
          );
          await db.query(
            "insert into public.support_tickets(id,ticket_number,organization_id,subject,created_by) values($1,$4,$2,'Disposable support QA',$3)",
            [ticket, org, actor, ticket],
          );
          await db.query(
            "insert into public.favorites (organization_id,user_id,entity_type,entity_id) values($1,$2,'lead',$3)",
            [org, actor, favorite],
          );
          await db.query("insert into storage.objects(id,bucket_id,name) values($1,'org-branding',$2)", [
            object,
            org + "/qa-license.png",
          ]);
        },
        { email: "sara@falcon.dev" },
        async (db) => {
          const summary = (await db.query("select public.my_access_summary() data")).rows[0].data;
          expect(summary.organizations.some((workspace: { id: string }) => workspace.id === org)).toBe(false);
          expect((await db.query("select public.get_workspace_context($1) data", [org])).rows[0].data).toEqual({
            access_level: "none",
            reason: "not_member",
          });
          expect(
            (
              await db.query("select id from public.organization_memberships where organization_id=$1 and user_id=$2", [
                org,
                actor,
              ])
            ).rows,
          ).toEqual([]);
          expect(
            (await db.query("select id from public.profiles where id in ($1,$2) order by id", [actor, peer])).rows,
          ).toEqual([{ id: actor }]);
          expect(
            (
              await db.query("select id from public.notifications where id in ($1,$2) order by id", [
                notification,
                personal,
              ])
            ).rows,
          ).toEqual([{ id: personal }]);
          expect((await db.query("select id from public.support_tickets where id=$1", [ticket])).rows).toEqual([]);
          await expectDbError(
            db,
            "select entity_id from public.favorites where entity_id=$1",
            [favorite],
            /permission/i,
          );
          await expectDbError(db, "select public.workspace_record_bookmarks($1,'list')", [org], /forbid|permission/i);
          expect((await db.query("select id from storage.objects where id=$1", [object])).rows).toEqual([]);
          await expectDbError(
            db,
            "select public.create_support_ticket($1,'Support test','general','normal','Fixture only')",
            [org],
            /permission/i,
          );
          await expectDbError(
            db,
            "select public.reply_support_ticket($1,'Fixture only',false)",
            [ticket],
            /permission/i,
          );
        },
      );
    },
  );

  it("retains usable Full context and peer profile access", async () => {
    const org = await orgId("falcon-interiors");
    const peer = await userId("manager@falcon.dev");
    await asUser({ email: "sara@falcon.dev" }, async (db) => {
      const context = (await db.query("select public.get_workspace_context($1) data", [org])).rows[0].data;
      expect(context).toMatchObject({ access_level: "write", organization: { id: org } });
      expect((await db.query("select id from public.profiles where id=$1", [peer])).rows).toEqual([{ id: peer }]);
    });
  });
});
