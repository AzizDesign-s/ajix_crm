import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const u = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  u && u.hostname === "127.0.0.1" && !u.search && u.pathname === "/ajix_workspace_help_search_qa",
);
afterAll(closePool);
describe.skipIf(!enabled)("localized workspace Help search", () => {
  it("returns safe excerpts from exact active customer articles, with literal search and exact organization authorization", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty"),
      customer = await userId("owner@falcon.dev");
    const search = "select public.search_workspace_published_help($1,$2,$3) v";
    let visible = "";
    await withSetup(
      async (db) => {
        const add = async (
          title: string,
          localeTitle: string,
          body: string,
          audience: string,
          review: string,
          offset: number | null,
          archived: boolean,
        ) =>
          (
            await db.query(
              `
     insert into private.platform_help_articles(title_en,title_ar,body_en,body_ar,audience,review_state,published_at,archived_at)
     values($1,$2,$3,'تعليمات للعميل ١٢٣',$4,$5,
       case when $6::integer is not null then statement_timestamp()+$6::int*interval '1 day' end,
       case when $7 then statement_timestamp() end) returning id`,
              [title, localeTitle, body, audience, review, offset, archived],
            )
          ).rows[0].id;
        visible = await add(
          "Orchid manual",
          "دليل الأوركيد",
          "Intro " + " ".repeat(100) + "support 50%_ literal",
          "workspace",
          "approved",
          -4,
          false,
        );
        await add("Orchid archived", "إصدار مؤرشف", "Orchid", "workspace", "approved", -5, true);
        await add("Orchid internal", "خاص", "Orchid", "internal", "approved", -3, false);
        await add("Orchid draft", "مسودة", "Orchid", "workspace", "draft", null, false);
        await add("Orchid future", "مستقبل", "Orchid", "workspace", "approved", 3, false);
        for (let i = 0; i < 6; i++) await add("Matching item " + i, "مقال", "Body", "workspace", "approved", -5, false);
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const find = async (locale: string, query: string) => (await db.query(search, [org, locale, query])).rows[0].v;
        expect(await find("en", "ORCHID")).toEqual([{ id: visible, label: "Orchid manual", sublabel: null }]);
        expect(await find("ar", "الأوركيد")).toEqual([{ id: visible, label: "دليل الأوركيد", sublabel: null }]);
        expect(await find("ar", "Orchid")).toEqual([]);
        expect(await find("en", "50%_")).toEqual([
          { id: visible, label: "Orchid manual", sublabel: expect.stringContaining("50%_") },
        ]);
        expect(await find("en", "%_")).toHaveLength(1);
        expect(await find("en", "%x")).toEqual([]);
        expect(await find("en", "Matching")).toHaveLength(5);
        expect(await find("en", "o")).toEqual([]);
        const opened = (await db.query("select public.workspace_published_help($1,'en',$2,1) v", [org, visible]))
          .rows[0].v;
        expect(opened.article.id).toBe(visible);
        await expectDbError(db, search, [other, "en", "Orchid"], /permission|denied|forbidden/i);
        await expectDbError(db, search, [org, "en", "x".repeat(81)], /invalid/i);
        await expectDbError(db, search, [org, "xx", "Orchid"], /invalid/i);
        expect((await db.query("select (auth.uid()=$1)::boolean valid", [customer])).rows[0].valid).toBe(true);
        await db.query("reset role");
        await db.query("set local role anon");
        await expectDbError(db, search, [org, "en", "Orchid"], /permission/i);
      },
    );
  });
});
