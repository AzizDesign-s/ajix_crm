import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  url && url.hostname === "127.0.0.1" && !url.search && url.pathname === "/ajix_workspace_product_updates_qa",
);
afterAll(closePool);
describe.skipIf(!enabled)("authorized Product Updates", () => {
  it("reuses current announcement visibility with exact tenant scope and bounded paging even for dual-role staff", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty"),
      owner = await userId("owner@falcon.dev"),
      peer = await userId("owner@oasis.dev"),
      staff = await userId("admin@ajix.dev");
    const query = "select public.workspace_product_updates($1,$2,$3,$4) v";
    await withSetup(
      async (db) => {
        const add = async (
          title: string,
          audience: string,
          organization: string | null,
          started: number,
          ended: number | null,
          published: boolean,
          kind = "feature",
        ) =>
          db.query(
            `
     insert into public.platform_announcements(title,body,audience,organization_id,starts_at,ends_at,is_published,kind,created_by)
     values($1,$2,$3,$4,statement_timestamp()+$5::integer*interval '1 minute',
       case when $6::integer is not null then statement_timestamp()+$6::integer*interval '1 minute' end,$7,$8,$9)`,
            [title, "Synthetic announcement", audience, organization, started, ended, published, kind, staff],
          );
        await add("QA global", "global", null, -1, 15, true);
        await add("QA exact", "organization", org, -2, null, true);
        await add("QA foreign", "organization", other, -3, null, true);
        await add("QA expired", "global", null, -12, -1, true);
        await add("QA future", "global", null, 1, 30, true);
        await add("QA draft", "global", null, -2, 30, false);
        await add("QA maintenance", "organization", org, -4, null, true, "maintenance");
        await db.query(
          "insert into public.platform_users(user_id,role_id,status) select $1,role_id,'active' from public.platform_users where user_id=$2",
          [owner, staff],
        );
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const read = async (o: string, page = 1, limit = 10, kind: string | null = null) =>
          (await db.query(query, [o, page, limit, kind])).rows[0].v;
        const titles = (rows: { title: string }[]) => rows.map((a) => a.title).filter((a) => a.startsWith("QA "));
        const data = await read(org, 1, 10, "feature");
        expect(titles(data)).toEqual(["QA global", "QA exact"]);
        expect(data.find((a: { title: string }) => a.title === "QA exact")).toMatchObject({
          audience: "organization",
          body: "Synthetic announcement",
        });
        expect(Object.keys(data[0]).sort()).toEqual([
          "audience",
          "body",
          "ends_at",
          "id",
          "kind",
          "starts_at",
          "title",
          "truncated",
        ]);
        expect(titles(await read(org, 1, 1, "feature"))).toEqual(["QA global", "QA exact"]);
        expect(titles(await read(org, 2, 1, "feature"))).toEqual(["QA exact"]);
        expect(titles(await read(org, 1, 10, "maintenance"))).toEqual(["QA maintenance"]);
        await expectDbError(db, query, [other, 1, 10, null], /permission|forbidden|denied/i);
        await expectDbError(db, query, [org, 1, 21, null], /invalid/i);
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: peer, role: "authenticated", aal: "aal1" }),
        ]);
        expect(titles(await read(other, 1, 10, "feature"))).toEqual(["QA global", "QA foreign"]);
        await expectDbError(db, query, [org, 1, 10, null], /permission|forbidden|denied/i);
        await db.query("reset role");
        await db.query("set local role anon");
        await expectDbError(db, query, [org, 1, 10, null], /permission/i);
      },
    );
  });
});
