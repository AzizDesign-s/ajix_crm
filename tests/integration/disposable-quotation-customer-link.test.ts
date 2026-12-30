import { createHash } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_QUOTE_LINK === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_quote_link_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("public quotation decision bearer", () => {
  it("supports minimal preview and one decision for current approved sent quote only", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    await withSetup(
      async (db) => {
        await db.query(
          `update public.organization_settings set quotation_settings=(quotation_settings-'discount_approval_threshold')||'{"approval_required":false}'::jsonb where organization_id=$1`,
          [org],
        );
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const q = (
          await db.query("select public.create_quotation($1,$2) id", [
            org,
            {
              title: "Synthetic customer response link",
              currency: "AED",
              validity_days: 30,
              internal_notes: "Never return",
              customer_notes: "Shown to the customer",
              items: [
                {
                  name: "QA",
                  item_type: "custom",
                  quantity: 1,
                  unit: "unit",
                  unit_price: "20.15",
                  tax_category: "standard",
                  tax_rate: 0,
                },
              ],
            },
          ])
        ).rows[0].id;
        const v = (await db.query("select current_version_id from public.quotations where id=$1", [q])).rows[0]
          .current_version_id;
        const manage = "select public.workspace_quotation_response_link($1,$2,$3,$4) token";
        const redeem = "select public.redeem_quotation_response_link($1,$2) result";
        await expectDbError(db, manage, [org, q, v, "issue"], /permission/i);
        await db.query("select public.submit_quotation($1)", [q]);
        await db.query("select public.mark_quotation_sent($1,'manual')", [q]);
        await expectDbError(db, manage, [foreign, q, v, "issue"], /permission/i);
        await expectDbError(db, manage, [org, q, q, "issue"], /permission/i);
        const hash = async () => {
          const token = (await db.query(manage, [org, q, v, "issue"])).rows[0].token;
          expect(token).toMatch(/^[a-f0-9]{64}$/);
          return createHash("sha256").update(token).digest("hex");
        };
        const before = await hash();
        await db.query(manage, [org, q, v, "revoke"]);
        const expired = await hash();
        const current = await hash();
        await expectDbError(db, redeem, [current, "preview"], /permission/i);
        await expectDbError(db, "select digest from private.quotation_customer_links", [], /permission/i);
        await db.query("reset role");
        await db.query(
          "update private.quotation_customer_links set expires_at=now()-interval '1 minute',revoked_at=null where digest=$1",
          [expired],
        );
        const claims = (await db.query("select current_setting('request.jwt.claims') claims")).rows[0].claims;
        await db.query("select set_config('request.jwt.claims','{\"role\":\"service_role\"}',true)");
        await db.query("set local role service_role");
        const call = async (d: string, i: string) => (await db.query(redeem, [d, i])).rows[0].result;
        expect(await call(before, "accepted")).toBeNull();
        expect(await call(expired, "accepted")).toBeNull();
        const preview = await call(current, "preview");
        expect(preview).toMatchObject({ quote_number: expect.any(String), version_no: 1, total: 20.15 });
        expect(JSON.stringify(preview)).not.toContain("Never return");
        expect(await call(current, "accepted")).toEqual({ recorded: true });
        expect(await call(current, "declined")).toBeNull();
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [claims]);
        expect(
          (
            await db.query(
              "select internal_status,customer_status,current_version_id from public.quotations where id=$1",
              [q],
            )
          ).rows[0],
        ).toEqual({ internal_status: "approved", customer_status: "accepted", current_version_id: v });
        expect(
          (
            await db.query(
              "select event,channel,recorded_by from public.quotation_responses where quotation_id=$1 and version_id=$2 and event='accepted'",
              [q, v],
            )
          ).rows,
        ).toEqual([{ event: "accepted", channel: "system", recorded_by: null }]);
      },
    );
  });
});
