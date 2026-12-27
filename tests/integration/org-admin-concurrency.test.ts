import { Pool } from "pg";
import { describe, expect, it } from "vitest";

const port = Number(process.env.AJIX_ORG_GUARD_TEST_PORT);
const suite = Number.isInteger(port) && port > 0 && port <= 65535 ? describe : describe.skip;

suite("last active organization admin concurrency", () => {
  it.each(["read committed", "repeatable read", "serializable"] as const)(
    "keeps a surviving admin at %s",
    async (isolation) => {
      const db = new Pool({
        host: "127.0.0.1",
        port,
        database: "ajix_admin_guard_qa",
        user: "postgres",
        password: process.env.AJIX_ORG_GUARD_TEST_PASSWORD ?? "",
        ssl: false,
        max: 3,
        connectionTimeoutMillis: 5000,
      });
      const email = "guard-" + isolation.replace(" ", "-") + "@example.test";
      try {
        const other = await db.query(`insert into auth.users(email) values ($1) returning id`, [email]);
        const actor = other.rows[0].id;
        const original = (
          await db.query(`select m.id, m.organization_id, m.role_id
          from public.organization_memberships m join public.organizations o on o.id = m.organization_id
          join auth.users u on u.id = m.user_id join public.organization_roles r on r.id = m.role_id
          where o.slug = 'oasis-realty' and u.email = 'owner@oasis.dev' and m.status = 'active' and r.is_superuser`)
        ).rows[0];
        if (!original) throw new Error("Expected the disposable seed with the original admin active.");
        // Isolate the last-admin invariant from the separate designated-owner guard. This is a disposable synthetic fixture only.
        const ownerBefore = (
          await db.query("select owner_user_id from public.organizations where id=$1", [original.organization_id])
        ).rows[0].owner_user_id;
        await db.query("update public.organizations set owner_user_id=null where id=$1", [original.organization_id]);
        const second = (
          await db.query(
            `insert into public.organization_memberships(organization_id,user_id,role_id,status)
          values ($1,$2,$3,'active') returning id`,
            [original.organization_id, actor, original.role_id],
          )
        ).rows[0].id;
        const a = await db.connect();
        const b = await db.connect();
        try {
          await a.query("begin");
          expect(
            (
              await a.query("update public.organization_memberships set status='deactivated' where id=$1", [
                original.id,
              ])
            ).rowCount,
          ).toBe(1);
          await b.query("begin isolation level " + isolation);
          await b.query("set local statement_timeout = '15s'");
          const { pid } = (await b.query("select pg_backend_pid() as pid")).rows[0];
          const attempt = b.query("delete from public.organization_memberships where id=$1", [second]).then(
            () => null,
            (error: { code: string }) => error.code,
          );
          let blocked = false;
          for (let tick = 0; tick < 60; tick++) {
            const wait = await db.query("select cardinality(pg_blocking_pids($1)) as blockers", [pid]);
            if (wait.rows[0].blockers > 0) {
              blocked = true;
              break;
            }
            await new Promise((resolve) => setTimeout(resolve, 25));
          }
          await a.query("commit");
          expect(blocked).toBe(true);
          expect(await attempt).toBe(isolation === "read committed" ? "P0001" : "40001");
          await b.query("rollback");
          const active = await db.query(
            `select m.id from public.organization_memberships m
            join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
            where m.organization_id=$1 and m.status='active' and r.is_superuser`,
            [original.organization_id],
          );
          expect(active.rows).toEqual([{ id: second }]);
        } finally {
          await a.query("rollback").catch(() => {});
          await b.query("rollback").catch(() => {});
          a.release();
          b.release();
          // Restore the original administrator before removing the synthetic fixture.
          await db.query("update public.organization_memberships set status='active' where id=$1", [original.id]);
          await db.query("delete from public.organization_memberships where id=$1", [second]);
          await db.query("delete from auth.users where id=$1", [actor]);
          await db.query("update public.organizations set owner_user_id=$1 where id=$2", [
            ownerBefore,
            original.organization_id,
          ]);
        }
      } finally {
        await db.end();
      }
    },
  );
});
