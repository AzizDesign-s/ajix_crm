import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

afterAll(closePool);
const owner = { email: "owner@falcon.dev", aal: "aal2" as const };
const none = async () => {};
const as = (db: PoolClient, sub: string) =>
  db.query("select set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub, role: "authenticated", aal: "aal2" }),
  ]);
const value = async (db: PoolClient, sql: string, p: unknown[]) =>
  (await db.query(`select ${sql} data`, p)).rows[0].data;
const ACCESS = "public.workspace_stage_access($1,$2,$3,$4)";
const NUMBER = "public.workspace_quotation_numbering($1,$2,$3,$4,$5)";
const DESIGN = "public.workspace_save_quotation_design($1,$2)";

describe.skipIf(!TEST_DATABASE_URL)("build batch ten", () => {
  it("lets only chosen roles move or create deals in a limited stage", async () => {
    const org = await orgId("falcon-interiors"),
      boss = await userId("owner@falcon.dev"),
      sara = await userId("sara@falcon.dev"),
      outsider = await userId("owner@oasis.dev");
    let role = "",
      foreign = "",
      deal = "",
      pipeline = "";
    const stages: string[] = [];
    await withSetup(
      async (db) => {
        role = (
          await db.query(
            "select role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
            [org, sara],
          )
        ).rows[0].role_id;
        foreign = (
          await db.query(
            "select id from public.organization_roles where organization_id<>$1 and not is_superuser limit 1",
            [org],
          )
        ).rows[0].id;
        const rows = (
          await db.query(
            "select s.id,s.pipeline_id from public.pipeline_stages s join public.pipelines p on p.id=s.pipeline_id where s.organization_id=$1 and s.kind='open' and s.required_fields='{}' and p.is_default order by s.sort_order limit 2",
            [org],
          )
        ).rows;
        stages.push(...rows.map(({ id }) => id));
        pipeline = rows[0].pipeline_id;
        deal = (
          await db.query(
            "insert into public.deals(organization_id,name,pipeline_id,stage_id,owner_id) values($1,'QA ten',$2,$3,$4) returning id",
            [org, pipeline, stages[0], sara],
          )
        ).rows[0].id;
      },
      owner,
      async (db) => {
        const move = "select public.move_deal_stage($1,$2)";
        const create =
          "insert into public.deals(organization_id,name,pipeline_id,stage_id,owner_id) values($1,'QA ten new',$2,$3,$4) returning id";
        await expectDbError(db, `select ${ACCESS}`, [org, "save", stages[1], [foreign]], /invalid/i);
        await db.query(`select ${ACCESS}`, [org, "save", stages[1], []]);
        const read = await value(db, ACCESS, [org, "read", null, null]);
        expect(read.limits).toEqual({ [stages[1]!]: [] });
        expect(read.closed).toEqual([]);
        await as(db, sara);
        const own = await value(db, ACCESS, [org, "read", null, null]);
        expect(own).toEqual({ closed: [stages[1]], limits: null, roles: null });
        await expectDbError(db, move, [deal, stages[1]], /cannot move deals into this stage/i);
        await expectDbError(db, create, [org, pipeline, stages[1], sara], /cannot move deals into this stage/i);
        await expectDbError(db, `select ${ACCESS}`, [org, "save", stages[1], null], /permission/i);
        await as(db, boss);
        await db.query(`select ${ACCESS}`, [org, "save", stages[1], [role]]);
        await as(db, sara);
        await db.query(move, [deal, stages[1]]);
        await db.query(move, [deal, stages[0]]);
        await as(db, boss);
        // A full-access role is never blocked, even when no role is chosen.
        await db.query(`select ${ACCESS}`, [org, "save", stages[1], []]);
        await db.query(move, [deal, stages[1]]);
        await db.query(`select ${ACCESS}`, [org, "save", stages[1], null]);
        expect((await value(db, ACCESS, [org, "read", null, null])).limits).toEqual({});
        await as(db, outsider);
        await expectDbError(db, `select ${ACCESS}`, [org, "read", null, null], /permission/i);
        await db.query("reset role");
        expect(
          (
            await db.query(
              "select count(*)::int n from public.audit_logs where entity_id=$1 and action='pipeline.stage_access_changed'",
              [stages[1]],
            )
          ).rows[0].n,
        ).toBe(4);
      },
    );
  });

  it("changes the quotation number format without repeating or going back", async () => {
    const org = await orgId("falcon-interiors"),
      sara = await userId("sara@falcon.dev");
    await withSetup(none, owner, async (db) => {
      const next = async () => {
        await db.query("reset role");
        const number = await value(db, "private.next_document_number($1,'quotation','QT')", [org]);
        await db.query("set local role authenticated");
        return number;
      };
      const before = await value(db, NUMBER, [org, "read", null, null, null]);
      expect(before).toMatchObject({ year: "full", digits: 5 });
      expect(await next()).toBe(before.example.replace(/^.*?(?=-\d{4}-)/, "QT"));
      const short = await value(db, NUMBER, [org, "save", "short", 3, before.next + 500]);
      expect(short.next).toBe(before.next + 500);
      expect(await next()).toMatch(new RegExp(`^QT-\\d{2}-0*${before.next + 500}$`));
      await expectDbError(db, `select ${NUMBER}`, [org, "save", "short", 3, 1], /higher/i);
      await expectDbError(db, `select ${NUMBER}`, [org, "save", "weekly", 3, null], /invalid/i);
      await expectDbError(db, `select ${NUMBER}`, [org, "save", "none", 9, null], /invalid/i);
      await db.query(`select ${NUMBER}`, [org, "save", "none", 3, 1234567]);
      expect(await next()).toBe("QT-1234567");
      expect(await next()).toBe("QT-1234568");
      await as(db, sara);
      await expectDbError(db, `select ${NUMBER}`, [org, "read", null, null, null], /permission/i);
    });
  });

  it("skips a number that an older quotation already uses, and still numbers invoices", async () => {
    const org = await orgId("falcon-interiors"),
      boss = await userId("owner@falcon.dev");
    await withSetup(
      async (db) => {
        await db.query(
          "insert into public.quotations(organization_id,quote_number,title,currency,owner_id,created_by) values($1,'QT-777','QA ten','AED',$2,$2)",
          [org, boss],
        );
      },
      owner,
      async (db) => {
        await db.query(`select ${NUMBER}`, [org, "save", "none", 3, 777]);
        await db.query("reset role");
        expect(await value(db, "private.next_document_number($1,'quotation','QT')", [org])).toBe("QT-778");
        expect(await value(db, "private.next_document_number('qa-ten','invoice','AJX-INV')", [])).toMatch(
          /^AJX-INV-\d{4}-00001$/,
        );
      },
    );
  });

  it("stores only a valid quotation design from a permitted administrator", async () => {
    const org = await orgId("falcon-interiors"),
      sara = await userId("sara@falcon.dev"),
      outsider = await userId("owner@oasis.dev");
    const design = {
      accent: "green",
      logo: true,
      tax_number: false,
      discount: false,
      signature: true,
      footer: "Thank you",
      footer_ar: "شكرًا",
    };
    await withSetup(none, owner, async (db) => {
      const before = (
        await db.query("select quotation_settings s from public.organization_settings where organization_id=$1", [org])
      ).rows[0].s;
      await db.query(`select ${DESIGN}`, [org, design]);
      const after = (
        await db.query("select quotation_settings s from public.organization_settings where organization_id=$1", [org])
      ).rows[0].s;
      expect(after).toEqual({ ...before, design });
      for (const bad of [
        { ...design, accent: "red" },
        { ...design, logo: "yes" },
        { ...design, footer: "x".repeat(161) },
        { ...design, html: "x" },
        { accent: "navy" },
      ])
        await expectDbError(db, `select ${DESIGN}`, [org, bad], /invalid/i);
      for (const person of [sara, outsider]) {
        await as(db, person);
        await expectDbError(db, `select ${DESIGN}`, [org, design], /permission/i);
      }
    });
  });
});
