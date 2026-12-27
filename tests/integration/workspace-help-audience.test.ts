import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  url && url.hostname === "127.0.0.1" && !url.search && url.pathname === "/ajix_workspace_help_audience_ready_qa",
);
afterAll(closePool);
describe.skipIf(!enabled)("published Help audience", () => {
  it("keeps staff content private, binds publication to two-person review, and returns one language for active customer versions", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty"),
      owner = await userId("owner@falcon.dev"),
      author = await userId("admin@ajix.dev"),
      reviewer = await userId("rahul@falcon.dev");
    await withSetup(
      async (db) => {
        await db.query(
          "insert into public.platform_users(user_id,role_id,status) select $1,role_id,'active' from public.platform_users where user_id=$2",
          [reviewer, author],
        );
      },
      { email: "admin@ajix.dev", aal: "aal2" },
      async (db) => {
        const actor = async (id: string, aal = "aal2") => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: id, role: "authenticated", aal }),
          ]);
        };
        const draftQuery = "select public.platform_help_edit($1,$2,$3,$4,$5,$6)";
        const audience = "select public.platform_help_set_audience($1,$2,$3) v";
        const publish = "select public.publish_workspace_help_version($1,$2,$3) v";
        const review = "select public.platform_help_review($1,$2,true)";
        const read = "select public.workspace_published_help($1,$2,$3,1) v";
        const listing = async () => (await db.query("select public.platform_help_listing() v")).rows[0].v;
        const generation = async (id: string): Promise<number> =>
          (await listing()).find((a: { id: string }) => a.id === id).review_generation;
        const reviewCustomer = "select public.review_workspace_help_version($1,$2,true,$3) v";
        const readHelp = async (locale: string, id: string | null = null) =>
          (await db.query(read, [org, locale, id])).rows[0].v;
        await db.query(draftQuery, [null, "Private manual", "دليل خاص", "Internal staff only", "محتوى داخلي", false]);
        const internal = (await listing()).find((a: { title_en: string }) => a.title_en === "Private manual");
        expect(internal.audience).toBe("internal");
        await db.query(review, [internal.id, "submit"]);
        await actor(reviewer);
        await db.query(review, [internal.id, "approve"]);
        await db.query(draftQuery, [internal.id, null, null, null, null, true]);
        await actor(author);
        await db.query(draftQuery, [
          null,
          "Customer manual",
          "دليل العميل",
          "Customer English instructions",
          "تعليمات العميل",
          false,
        ]);
        const article = (await listing()).find((a: { title_en: string }) => a.title_en === "Customer manual");
        await db.query(review, [article.id, "submit"]);
        await actor(reviewer);
        await db.query(review, [article.id, "approve"]);
        await actor(author);
        expect((await db.query(audience, [article.id, "workspace", true])).rows[0].v).toBe("updated");
        expect((await listing()).find((a: { id: string }) => a.id === article.id).review_state).toBe("draft");
        expect((await db.query(publish, [article.id, true, await generation(article.id)])).rows[0].v).toBe(
          "unavailable",
        );
        await actor(owner, "aal1");
        expect((await readHelp("en", internal.id)).article).toBeNull();
        expect((await readHelp("en", article.id)).article).toBeNull();
        await expectDbError(db, read, [other, "en", null], /permission|forbidden|denied/i);
        await expectDbError(db, audience, [article.id, "workspace", true], /permission|forbidden|denied/i);
        await expectDbError(db, "select * from private.platform_help_articles", [], /permission/i);
        await actor(author);
        await db.query(review, [article.id, "submit"]);
        await expectDbError(
          db,
          reviewCustomer,
          [article.id, "approve", await generation(article.id)],
          /permission|forbidden|denied/i,
        );
        await actor(reviewer);
        const current = await generation(article.id);
        expect((await db.query(reviewCustomer, [article.id, "approve", current - 1])).rows[0].v).toBe("stale");
        await expectDbError(db, review, [article.id, "approve"], /unavailable/i);
        expect((await db.query(reviewCustomer, [article.id, "approve", current])).rows[0].v).toBe("updated");
        expect((await db.query(publish, [article.id, true, current])).rows[0].v).toBe("unavailable");
        await expectDbError(db, draftQuery, [article.id, null, null, null, null, true], /unavailable/i);
        await expectDbError(db, publish, [article.id, false, await generation(article.id)], /confirmation/i);
        expect((await db.query(publish, [article.id, true, await generation(article.id)])).rows[0].v).toBe("published");
        expect((await db.query(audience, [article.id, "internal", true])).rows[0].v).toBe("unavailable");
        await actor(owner, "aal1");
        const english = await readHelp("en", article.id),
          arabic = await readHelp("ar", article.id);
        expect(english.article).toEqual({
          id: article.id,
          title: "Customer manual",
          body: "Customer English instructions",
          published_at: expect.any(String),
        });
        expect(arabic.article).toEqual({
          id: article.id,
          title: "دليل العميل",
          body: "تعليمات العميل",
          published_at: expect.any(String),
        });
        expect(english.titles.every((a: object) => Object.keys(a).sort().join(",") === "id,published_at,title")).toBe(
          true,
        );
        expect(english.titles.map((a: { id: string }) => a.id)).not.toContain(internal.id);
        await actor(author);
        await db.query("select public.platform_help_lifecycle($1,'revise',true)", [article.id]);
        const revision = (await listing()).find((a: { revises_id: string | null }) => a.revises_id === article.id);
        expect(revision.audience).toBe("workspace");
        await actor(owner, "aal1");
        expect((await readHelp("en", revision.id)).article).toBeNull();
        expect((await readHelp("en", article.id)).article).not.toBeNull();
        await actor(author);
        await db.query(review, [revision.id, "submit"]);
        await actor(reviewer);
        expect(
          (await db.query(reviewCustomer, [revision.id, "approve", await generation(revision.id)])).rows[0].v,
        ).toBe("updated");
        await db.query(publish, [revision.id, true, await generation(revision.id)]);
        await actor(owner, "aal1");
        expect((await readHelp("en", article.id)).article).toBeNull();
        expect((await readHelp("ar", revision.id)).article?.id).toBe(revision.id);
        await db.query("reset role");
        await db.query("set local role anon");
        await expectDbError(db, read, [org, "en", article.id], /permission/i);
      },
    );
  });
});
