import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55439" ||
    target.pathname !== "/ajix_quote_search_scope_qa" ||
    Boolean(target.search),
)("quotation search visibility", () => {
  for (const [entity, field, access, canReadTitle] of [
    ["quotation", "pricing", "hidden", false],
    ["product", "max_discount_percent", "hidden", false],
    ["quotation", "pricing", "read", true],
  ] as const) {
    it(`matches quote numbers and applies the ${entity}.${field} ${access} policy to both title channels`, async () => {
      const org = await orgId("falcon-interiors");
      const foreign = await orgId("oasis-realty");
      const actor = await userId("sara@falcon.dev");
      const peerUser = await userId("owner@falcon.dev");
      let quote = "",
        peer = "";
      await withSetup(
        async (db) => {
          await db.query(
            "insert into public.role_permissions(organization_id,role_id,permission_key,scope) select organization_id,role_id,'quotations.read','own' from public.organization_memberships where organization_id=$1 and user_id=$2 on conflict(role_id,permission_key) do update set scope=excluded.scope",
            [org, actor],
          );
          await db.query(
            "delete from public.role_permissions where organization_id=$1 and role_id=(select role_id from public.organization_memberships where organization_id=$1 and user_id=$2) and permission_key='quotations.approve'",
            [org, actor],
          );
          await db.query(
            "insert into public.field_permissions(organization_id,role_id,entity,field,access) select organization_id,role_id,$3,$4,$5 from public.organization_memberships where organization_id=$1 and user_id=$2 on conflict(role_id,entity,field) do update set access=excluded.access",
            [org, actor, entity, field, access],
          );
          const data = await db.query(
            "insert into public.quotations(organization_id,quote_number,title,owner_id) values($1,'Q-SEARCH-SCOPE-OWN','QA synthetic quotation title',$2),($1,'Q-SEARCH-SCOPE-PEER','QA unrelated synthetic quotation title',$3) returning id,quote_number",
            [org, actor, peerUser],
          );
          quote = data.rows.find((row) => row.quote_number.endsWith("OWN"))?.id;
          peer = data.rows.find((row) => row.quote_number.endsWith("PEER"))?.id;
          if (!quote || !peer) throw new Error("Missing synthetic quotations");
        },
        { email: "sara@falcon.dev" },
        async (db) => {
          const sql = "select public.global_search($1,$2) as result";
          const number = [
            { id: quote, label: "Q-SEARCH-SCOPE-OWN", sublabel: canReadTitle ? "QA synthetic quotation title" : null },
          ];
          expect((await db.query(sql, [org, "Q-SEARCH-SCOPE"])).rows[0].result.quotations).toEqual(number);
          expect((await db.query(sql, [org, "synthetic quotation title"])).rows[0].result.quotations).toEqual(
            canReadTitle ? number : [],
          );
          if (access === "hidden")
            expect(
              (await db.query("select title from public.quotations where organization_id=$1 and id=$2", [org, quote]))
                .rows,
            ).toEqual([]);
          expect((await db.query(sql, [org, "Q-SEARCH-SCOPE-PEER"])).rows[0].result.quotations).toEqual([]);
          await expectDbError(db, sql, [foreign, "Q-SEARCH-SCOPE"], /permission/i);
        },
      );
    });
  }
});
