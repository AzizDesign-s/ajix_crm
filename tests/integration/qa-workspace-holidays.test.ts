import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55422" ||
    target.pathname !== "/postgres" ||
    Boolean(target.search),
)("isolated holiday configuration", () => {
  it("adds exact date-only organization holidays, rejects duplicate and stale removal, and enforces authorization", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty"),
      staff = await userId("rahul@falcon.dev");
    await withSetup(
      async () => {},
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const read = async (o: string) =>
          (await db.query("select public.workspace_read_holidays($1) v", [o])).rows[0].v;
        const add = async (name: string) =>
          (await db.query("select public.workspace_change_holiday($1,'add','2099-01-03',$2) v", [org, name])).rows[0].v;
        expect(await add("QA fictional holiday")).toEqual({ status: "saved" });
        expect(await add("Duplicate")).toEqual({ status: "duplicate" });
        const row = (await read(org)).find((r: { name: string }) => r.name === "QA fictional holiday");
        expect(row.holiday_date).toBe("2099-01-03");
        await expectDbError(db, "select public.workspace_read_holidays($1)", [other], /permission|forbidden/i);
        expect(
          (
            await db.query(
              "select public.workspace_change_holiday($1,'remove',null,null,$2,'2000-01-01T00:00:00Z') v",
              [org, row.id],
            )
          ).rows[0].v,
        ).toEqual({ status: "stale" });
        expect(
          (
            await db.query("select public.workspace_change_holiday($1,'remove',null,null,$2,$3) v", [
              org,
              row.id,
              row.updated_at,
            ])
          ).rows[0].v,
        ).toEqual({ status: "saved" });
        expect((await read(org)).some((r: { id: string }) => r.id === row.id)).toBe(false);
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: staff, role: "authenticated", aal: "aal1" }),
        ]);
        await expectDbError(db, "select public.workspace_read_holidays($1)", [org], /permission|forbidden/i);
        await expectDbError(
          db,
          "select public.workspace_change_holiday($1,'add','2099-01-03','Unauthorized')",
          [org],
          /permission|forbidden/i,
        );
      },
    );
  });
});
