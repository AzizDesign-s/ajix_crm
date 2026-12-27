import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55439" ||
    target.pathname !== "/ajix_product_cost_delegation_final_qa" ||
    Boolean(target.search),
)("explicit product cost grants", () => {
  it("keeps defaults absent, intersects scopes, and prevents unsafe reusable-role delegation", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const owner = await userId("owner@falcon.dev"),
      actor = await userId("sara@falcon.dev"),
      peer = await userId("manager@falcon.dev");
    const finance = randomUUID(),
      subordinate = randomUUID(),
      pOwn = randomUUID(),
      pPeer = randomUUID(),
      fresh = randomUUID();
    let managerRole = "";
    let peerMembership = "";
    const newTeam = randomUUID();
    const keys = [
      "products.read",
      "products.update",
      "products.cost_read",
      "products.cost_update",
      "roles.manage",
      "team.manage",
    ];
    const grants = (read = "all", costRead = "own") =>
      JSON.stringify(
        keys.map((key) => ({
          key,
          scope:
            key === "products.read"
              ? read
              : key === "products.cost_read" || key === "products.cost_update"
                ? costRead
                : "all",
        })),
      );
    const chosenGrant = JSON.stringify([
      { key: "products.cost_read", scope: "own" },
      { key: "products.read", scope: "own" },
    ]);
    const save = "select public.save_role_with_fields($1,$2,$3,null,$4,$5,'[]')";
    const read = "select public.workspace_product_cost($1,$2) d";
    const write = "select public.update_workspace_product_cost($1,$2,'AED',$3,$4) d";
    const assume = async (
      db: { query: (sql: string, values?: unknown[]) => Promise<unknown> },
      user: string,
      aal: string,
    ) => {
      await db.query("select set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: user, role: "authenticated", aal }),
      ]);
    };
    await withSetup(
      async (db) => {
        managerRole = (
          await db.query(
            "select role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
            [org, peer],
          )
        ).rows[0].role_id;
        await db.query(
          "insert into public.organizations(id,slug,name) values($1,'qa-cost-delegation-defaults','QA role defaults')",
          [fresh],
        );
        await db.query("insert into public.teams(id,organization_id,name) values($1,$2,'QA cost scope team')", [
          newTeam,
          org,
        ]);
        peerMembership = (
          await db.query("select id from public.organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            peer,
          ])
        ).rows[0].id;
        await db.query("select private.seed_default_roles($1)", [fresh]);
        expect(
          (
            await db.query(
              "select * from public.role_permissions where organization_id in ($1,$2) and permission_key in ('products.cost_read','products.cost_update')",
              [org, fresh],
            )
          ).rows,
        ).toEqual([]);
        await db.query(
          "insert into public.organization_roles(id,organization_id,key,name,rank) values($1,$2,'qa_finance','QA Finance',60),($3,$2,'qa_subordinate','QA Subordinate',20)",
          [finance, org, subordinate],
        );
        await db.query(
          "update public.organization_memberships set role_id=$1 where organization_id=$2 and user_id=$3",
          [finance, org, actor],
        );
        await db.query(
          "insert into public.products(id,organization_id,owner_id,name,currency,unit_price) values($1,$2,$3,'QA own','AED',100),($4,$2,$5,'QA peer','AED',200)",
          [pOwn, org, actor, pPeer, peer],
        );
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        expect((await db.query(write, [org, pOwn, null, "14.25"])).rows[0].d).toBe("saved");
        expect((await db.query(write, [org, pPeer, null, "19.35"])).rows[0].d).toBe("saved");
        await expectDbError(db, save, [org, managerRole, "Manager", 50, chosenGrant], /permission/i);
        await assume(db, owner, "aal1");
        await expectDbError(db, save, [org, finance, "QA Finance", 60, grants()], /permission/i);
        await assume(db, owner, "aal2");
        await db.query(save, [org, finance, "QA Finance", 60, grants()]);
        await assume(db, actor, "aal1");
        const own = (await db.query(read, [org, pOwn])).rows[0].d;
        expect(own).toMatchObject({ unitCost: "14.250", canEdit: false });
        expect((await db.query(read, [org, pPeer])).rows[0].d).toBeNull();
        await expectDbError(db, write, [org, pOwn, own.revision, "11.10"], /permission/i);
        await assume(db, actor, "aal2");
        expect((await db.query(write, [org, pOwn, own.revision, "11.10"])).rows[0].d).toBe("saved");
        await expectDbError(db, write, [org, pPeer, null, "1.00"], /permission/i);
        await expectDbError(db, save, [org, subordinate, "QA Subordinate", 20, chosenGrant], /permission/i);
        await expectDbError(
          db,
          "select unit_cost from private.workspace_product_costs where product_id=$1",
          [pOwn],
          /permission/i,
        );
        expect((await db.query(read, [foreign, pOwn])).rows[0].d).toBeNull();
        await assume(db, owner, "aal2");
        await db.query(save, [org, finance, "QA Finance", 60, grants("own", "all")]);
        await assume(db, actor, "aal2");
        expect((await db.query(read, [org, pPeer])).rows[0].d).toBeNull();
        await expectDbError(db, save, [org, subordinate, "QA Subordinate", 20, chosenGrant], /permission/i);
        await assume(db, owner, "aal2");
        await db.query(save, [org, finance, "QA Finance", 60, grants("all", "all")]);
        await assume(db, actor, "aal2");
        expect((await db.query(read, [org, pPeer])).rows[0].d).toMatchObject({ unitCost: "19.350", canEdit: true });
        await db.query(save, [org, subordinate, "QA Subordinate", 20, chosenGrant]);
        await assume(db, peer, "aal2");
        expect((await db.query(read, [org, pPeer])).rows[0].d).toBeNull();
        await assume(db, owner, "aal2");
        const invite = "select public.create_org_invitation($1,$2,$3,null,null)";
        await expectDbError(
          db,
          invite,
          [org, "qa-cost-invite@example.invalid", subordinate],
          /invite.*after activation/i,
        );
        const change = "select public.update_membership($1,$2)";
        await db.query(save, [org, finance, "QA Finance", 60, grants("all", "own")]);
        await assume(db, actor, "aal2");
        await expectDbError(db, change, [peerMembership, JSON.stringify({ role_id: subordinate })], /permission/i);
        await assume(db, owner, "aal2");
        await db.query(change, [peerMembership, JSON.stringify({ role_id: subordinate })]);
        await assume(db, peer, "aal2");
        expect((await db.query(read, [org, pPeer])).rows[0].d).toMatchObject({ unitCost: "19.350", canEdit: false });
        await assume(db, actor, "aal2");
        await expectDbError(db, change, [peerMembership, JSON.stringify({ team_id: newTeam })], /permission/i);
        await assume(db, owner, "aal2");
        await db.query(change, [peerMembership, JSON.stringify({ status: "deactivated" })]);
        await expectDbError(db, change, [peerMembership, JSON.stringify({ status: "active" })], /permission/i);
        const pendingRole = (await db.query(save, [org, null, "QA Pending role", 15, "[]"])).rows[0]
          .save_role_with_fields;
        await db.query(invite, [org, "qa-pending@example.invalid", pendingRole]);
        await expectDbError(db, save, [org, pendingRole, "QA Pending role", 15, chosenGrant], /pending invitations/i);
      },
    );
  });
});
