import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  url &&
  url.hostname === "127.0.0.1" &&
  !url.search &&
  (url.pathname === "/ajix_package_inquiry_qa" ||
    (url.port === "55439" && url.pathname === "/ajix_workspace_full_1348_qa")),
);
afterAll(closePool);
describe.skipIf(!enabled)("request-only package plan changes", () => {
  it("requires authorized current plans and offers; supports review/cancel without changing agreements", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty"),
      owner = await userId("owner@falcon.dev"),
      peer = await userId("owner@oasis.dev"),
      staff = await userId("admin@ajix.dev");
    const standard = randomUUID(),
      custom = randomUUID(),
      draft = randomUUID();
    let sub = "",
      version = "",
      standardPackage = "",
      baseline: unknown;
    await withSetup(
      async (db) => {
        const s = (
          await db.query("select * from public.subscriptions where organization_id=$1 and status='active'", [org])
        ).rows[0];
        sub = s.id;
        version = s.package_version_id;
        baseline = s;
        for (const [v, tier, published] of [
          [standard, "professional", true],
          [custom, "custom", true],
          [draft, "starter", false],
        ] as const) {
          const p = (
            await db.query("insert into public.packages(key,name,tier) values($1,$2,$3) returning id", [
              "qa-" + v,
              "Synthetic offer " + tier,
              tier,
            ])
          ).rows[0].id;
          if (v === standard) standardPackage = p;
          await db.query(
            "insert into public.package_versions(id,package_id,version,is_published,monthly_price,user_limit,storage_limit_mb,notes) values($1,$2,1,$3,123.45,5,1000,'private QA note')",
            [v, p, published],
          );
          await db.query("update public.packages set current_version_id=$1 where id=$2", [v, p]);
        }
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const read = "select public.read_workspace_package_change($1,$2) v";
        const update = "select public.update_workspace_package_change($1,$2,$3,$4,$5,$6,$7) v";
        const view = async (subscription: string | null = null) =>
          (await db.query(read, [org, subscription])).rows[0].v;
        const mutate = async (
          intent: string,
          target: string | null = null,
          request: string | null = null,
          source = version,
        ) => (await db.query(update, [org, sub, intent, source, target, "upgrade", request])).rows[0].v;
        const actor = async (id: string, aal: string) => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: id, role: "authenticated", aal }),
          ]);
        };
        const reference = (await db.query("select public.workspace_package_offer_comparison($1) v", [org])).rows[0].v;
        expect(reference.current.id).toBe(version);
        const visibleReference = reference.offers.find((o: { id: string }) => o.id === standard);
        expect(visibleReference).toMatchObject({ monthly_price: "123.45", user_limit: 5, storage_limit_mb: 1000 });
        expect(visibleReference).not.toHaveProperty("notes");
        expect(reference.offers.some((o: { id: string }) => o.id === custom || o.id === draft)).toBe(false);
        const offerings = (await view()).offers.map((o: { id: string }) => o.id);
        expect(offerings).toContain(standard);
        expect(offerings).not.toContain(version);
        expect(offerings).not.toContain(custom);
        expect(offerings).not.toContain(draft);
        expect(await mutate("request", custom)).toBe("conflict");
        expect(await mutate("request", draft)).toBe("conflict");
        expect(await mutate("request", standard, null, randomUUID())).toBe("conflict");
        await expectDbError(db, read, [other, null], /permission|denied|forbidden/i);
        await actor(owner, "aal1");
        await expectDbError(
          db,
          update,
          [org, sub, "request", version, standard, "upgrade", null],
          /permission|denied|forbidden/i,
        );
        await actor(owner, "aal2");
        expect(await mutate("request", standard)).toBe("requested");
        expect(await mutate("request", standard)).toBe("duplicate");
        const request = (await view()).rows[0].id;
        await actor(peer, "aal2");
        await expectDbError(
          db,
          update,
          [org, sub, "cancelled", null, null, null, request],
          /permission|denied|forbidden/i,
        );
        await actor(owner, "aal2");
        await expectDbError(
          db,
          update,
          [org, sub, "reviewed", null, null, null, request],
          /permission|denied|forbidden/i,
        );
        expect(await mutate("cancelled", null, request)).toBe("cancelled");
        expect(await mutate("request", standard)).toBe("requested");
        let current = (await view()).rows[0].id;
        await actor(staff, "aal2");
        expect((await view(sub)).rows[0].current_offer).toBe(true);
        expect(await mutate("reviewed", null, current)).toBe("reviewed");
        await actor(owner, "aal2");
        expect(await mutate("request", standard)).toBe("requested");
        current = (await view()).rows[0].id;
        await db.query("reset role");
        await db.query("update public.packages set is_available=false where id=$1", [standardPackage]);
        await actor(staff, "aal2");
        expect((await view(sub)).rows[0].current_offer).toBe(false);
        expect(await mutate("reviewed", null, current)).toBe("conflict");
        expect(await mutate("declined", null, current)).toBe("declined");
        await db.query("reset role");
        expect((await db.query("select * from public.subscriptions where id=$1", [sub])).rows[0]).toEqual(baseline);
        expect(
          Number(
            (
              await db.query(
                "select count(*) n from public.audit_logs where organization_id=$1 and action like 'package_change.inquiry_%'",
                [org],
              )
            ).rows[0].n,
          ),
        ).toBe(6);
      },
    );
  });
});
