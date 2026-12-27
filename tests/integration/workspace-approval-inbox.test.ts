import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const suite = TEST_DATABASE_URL ? describe : describe.skip;
const read = "select public.workspace_approval_inbox($1,$2) as inbox";
afterAll(closePool);

suite("workspace approval center", () => {
  it("shows own submissions and decisions, excludes self-review and foreign workspaces", async () => {
    const [falcon, oasis] = await Promise.all([orgId("falcon-interiors"), orgId("oasis-realty")]);
    await asUser({ email: "sara@falcon.dev" }, async (db) => {
      const sent = (await db.query(read, [falcon, "submitted"])).rows[0].inbox.rows;
      expect(sent).toHaveLength(2);
      expect(sent.map((r: { decision: string }) => r.decision)).toEqual(
        expect.arrayContaining(["approved", "pending"]),
      );
      expect((await db.query(read, [falcon, "pending"])).rows[0].inbox.rows).toEqual([]);
      await expectDbError(db, read, [oasis, "submitted"], /permission|forbid/i);
      await expectDbError(db, read, [falcon, "all"], /permission|forbid/i);
    });
    await asUser({ email: "manager@falcon.dev" }, async (db) => {
      const inbox = (await db.query(read, [falcon, "pending"])).rows[0].inbox.rows;
      expect(inbox).toHaveLength(1);
      const decided = (await db.query(read, [falcon, "decisions"])).rows[0].inbox.rows;
      expect(decided).toHaveLength(1);
      expect(decided[0]).toMatchObject({ decision: "approved" });
      expect(decided[0]).not.toHaveProperty("comment");
      expect(decided[0]).not.toHaveProperty("amount");
    });
    await asUser({ email: "owner@falcon.dev" }, async (db) => {
      expect((await db.query(read, [falcon, "decisions"])).rows[0].inbox.rows).toEqual([]);
    });
  });
  it("keeps a submitted request visible without restricted quote content or detail links", async () => {
    const org = await orgId("falcon-interiors");
    const sara = await userId("sara@falcon.dev");
    await withSetup(
      async (db) => {
        await db.query(
          `insert into public.field_permissions(organization_id,role_id,entity,field,access)
        select organization_id,role_id,'product','unit_price','hidden'
        from public.organization_memberships where organization_id=$1 and user_id=$2
        on conflict (role_id,entity,field) do update set access='hidden'`,
          [org, sara],
        );
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const rows = (await db.query(read, [org, "submitted"])).rows[0].inbox.rows;
        expect(rows).toHaveLength(2);
        expect(rows.every((row: { title: unknown; can_open: boolean }) => row.title === null && !row.can_open)).toBe(
          true,
        );
      },
    );
  });
});
