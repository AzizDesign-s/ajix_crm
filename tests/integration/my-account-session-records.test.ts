import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  url && url.hostname === "127.0.0.1" && !url.search && url.pathname === "/ajix_account_sessions_qa",
);
afterAll(closePool);
describe.skipIf(!enabled)("account-only Supabase Auth session records", () => {
  it("projects only owner metadata and fails closed on missing or unsupported provider data", async () => {
    const caller = await userId("owner@falcon.dev"),
      peer = await userId("owner@oasis.dev"),
      current = randomUUID(),
      other = randomUUID();
    await withSetup(
      async () => {},
      { email: "owner@falcon.dev" },
      async (db) => {
        await db.query("set local timezone = 'UTC'");
        const query = "select public.read_my_account_session_records() as result";
        const read = async () => (await db.query(query)).rows[0].result;
        const claims = async (sub: string, id: string) => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub, session_id: id, role: "authenticated", aal: "aal1" }),
          ]);
        };
        await claims(caller, current);
        expect(await read()).toBeNull();
        await db.query("reset role");
        await db.query(
          "create table auth.sessions(id uuid primary key,user_id uuid not null,created_at timestamptz,ip inet,user_agent text,refresh_token_hmac_key text)",
        );
        await db.query(
          "insert into auth.sessions(id,user_id,created_at,ip,user_agent,refresh_token_hmac_key) values($1,$2,'2020-01-01T12:00:00Z','192.0.2.7','synthetic-device','synthetic-key'),($3,$4,'2050-01-01T12:00:00Z','192.0.2.247','synthetic-peer-agent','synthetic-peer-key')",
          [current, caller, other, peer],
        );
        for (let i = 1; i <= 12; i++)
          await db.query(
            "insert into auth.sessions(id,user_id,created_at) values(gen_random_uuid(),$1,'2024-01-01T00:00:00Z'::timestamptz+$2::int*interval '1 day')",
            [caller, i],
          );
        await claims(caller, current);
        const result = await read();
        expect(result.records).toHaveLength(10);
        expect(result.records[0]).toEqual({ created_at: "2020-01-01T12:00:00+00:00", current: true });
        expect(result.records.filter((r: { current: boolean }) => r.current)).toHaveLength(1);
        expect(result.records.every((r: object) => Object.keys(r).sort().join(",") === "created_at,current")).toBe(
          true,
        );
        expect(JSON.stringify(result)).not.toContain("2050");
        await expectDbError(db, "select ip from auth.sessions", [], /permission/i);
        await claims(caller, other);
        expect(await read()).toBeNull();
        await claims(caller, "unrecognized");
        expect(await read()).toBeNull();
        await claims(peer, other);
        expect((await read()).records).toEqual([{ created_at: "2050-01-01T12:00:00+00:00", current: true }]);
        await db.query("reset role");
        await db.query("alter table auth.sessions alter column created_at type text");
        await claims(caller, current);
        expect(await read()).toBeNull();
        await db.query("reset role");
        await db.query("set local role anon");
        await expectDbError(db, query, [], /permission/i);
      },
    );
  });
});
