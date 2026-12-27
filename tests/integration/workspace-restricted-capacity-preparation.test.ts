import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, orgId, TEST_DATABASE_URL, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(!url || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || Boolean(url.search))(
  "restricted license capacity preparation",
  () => {
    it("prepares version-specific quantities without changing existing contract, assignment or access", async () => {
      const org = await orgId("falcon-interiors");
      let subscription = "",
        version = "",
        original: unknown;
      await withSetup(
        async (db) => {
          const s = (
            await db.query(
              "select id,package_version_id,price,user_limit from subscriptions where organization_id=$1 and status in ('active','trialing','grace','suspended')",
              [org],
            )
          ).rows[0]!;
          subscription = s.id;
          version = s.package_version_id;
          original = { price: s.price, user_limit: s.user_limit };
          await db.query(
            "insert into private.package_version_license_terms(package_version_id,license_key,seat_capacity,monthly_price_minor) values($1,'lite',10,1500),($1,'billing',1,0) on conflict(package_version_id,license_key) do update set monthly_price_minor=excluded.monthly_price_minor",
            [version],
          );
        },
        { email: "admin@ajix.dev", aal: "aal2" },
        async (db) => {
          const call = "select prepare_restricted_license_capacity($1,$2,$3,$4,$5,$6) as result";
          await expectDbError(db, call, [subscription, version, "billing", null, 2, true], /Invalid restricted/);
          await expectDbError(db, call, [subscription, version, "lite", null, 3, false], /Invalid restricted/);
          expect((await db.query(call, [subscription, version, "lite", null, 3, true])).rows[0]!.result).toBe(
            "prepared",
          );
          expect((await db.query(call, [subscription, version, "lite", null, 4, true])).rows[0]!.result).toBe(
            "conflict",
          );
          expect((await db.query(call, [subscription, version, "billing", null, 1, true])).rows[0]!.result).toBe(
            "prepared",
          );
          const summary = (await db.query("select read_restricted_license_preparation($1) as result", [subscription]))
            .rows[0]!.result;
          expect(summary.activation).toBe("disabled");
          expect(summary.terms).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                license_key: "lite",
                prepared_quantity: 3,
                monthly_price_minor: 1500,
                activation: "disabled",
              }),
            ]),
          );
          expect(
            (await db.query("select price,user_limit from subscriptions where id=$1", [subscription])).rows[0],
          ).toEqual(original);
        },
      );
      await asUser({ email: "sara@falcon.dev", aal: "aal2" }, async (db) => {
        await expectDbError(
          db,
          "select read_restricted_license_preparation($1)",
          [subscription],
          /permission|forbidden/i,
        );
      });
    });
  },
);
