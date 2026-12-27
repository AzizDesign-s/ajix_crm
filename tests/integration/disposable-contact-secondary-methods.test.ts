import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(!url || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || Boolean(url.search))(
  "secondary contact methods permission boundary",
  () => {
    it("normalizes writes, preserves legacy metadata on unrelated updates, and blocks restricted aliases and record scope", async () => {
      const org = await orgId("falcon-interiors"),
        foreignOrg = await orgId("oasis-realty"),
        actor = await userId("manager@falcon.dev"),
        peer = await userId("owner@falcon.dev");
      const own = randomUUID(),
        other = randomUUID(),
        foreign = randomUUID();
      let role: string;
      await withSetup(
        async (db) => {
          role = (
            await db.query("select role_id from organization_memberships where organization_id=$1 and user_id=$2", [
              org,
              actor,
            ])
          ).rows[0].role_id;
          for (const key of ["contacts.read", "contacts.update", "contacts.create"])
            await db.query(
              "insert into role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,'own') on conflict(role_id,permission_key) do update set scope='own'",
              [org, role, key],
            );
          await db.query(
            "insert into contacts(id,organization_id,owner_id,first_name,phones) values($1,$2,$3,'QA own',$7),($4,$2,$5,'QA peer','[]'),($6,$8,null,'QA foreign','[]')",
            [own, org, actor, other, peer, foreign, JSON.stringify([{ value: "+971500000011" }]), foreignOrg],
          );
        },
        { email: "manager@falcon.dev" },
        async (db) => {
          const write = "update contacts set emails=$2 where id=$1 returning emails, phones";
          const changed = await db.query(write, [own, JSON.stringify(["QA@example.com", "qa@EXAMPLE.com"])]);
          expect(changed.rows).toEqual([{ emails: ["qa@example.com"], phones: [{ value: "+971500000011" }] }]);
          expect((await db.query(write, [foreign, JSON.stringify(["hidden@example.com"])])).rowCount).toBe(0);
          expect((await db.query(write, [other, JSON.stringify(["peer@example.com"])])).rowCount).toBe(0);
          const phone = await db.query("update contacts set phones=$2 where id=$1 returning phones", [
            own,
            JSON.stringify(["+971 50 000 0022", "+971500000022"]),
          ]);
          expect(phone.rows[0].phones).toEqual(["+971500000022"]);
          await expectDbError(db, write, [own, JSON.stringify(["invalid"])], /invalid secondary/i);
          await expectDbError(
            db,
            write,
            [own, JSON.stringify(Array.from({ length: 11 }, (_, i) => i + "@example.com"))],
            /too many/i,
          );
          await db.query("reset role");
          for (const field of ["email_normalized", "whatsapp"])
            await db.query(
              "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'contact',$3,'read') on conflict(role_id,entity,field) do update set access='read'",
              [org, role, field],
            );
          await db.query("set local role authenticated");
          await expectDbError(db, write, [own, "[]"], /permission/i);
          await expectDbError(db, "update contacts set phones='[]' where id=$1", [own], /permission/i);
          await expectDbError(
            db,
            "insert into contacts(organization_id,owner_id,first_name,phones) values($1,$2,'QA denied',$3)",
            [org, actor, JSON.stringify(["+971500000033"])],
            /permission/i,
          );
          await db.query("reset role");
          await db.query(
            "update field_permissions set access='hidden' where organization_id=$1 and role_id=$2 and entity='contact' and field='email_normalized'",
            [org, role],
          );
          await db.query("set local role authenticated");
          expect((await db.query("select email,emails from contacts where id=$1", [own])).rowCount).toBe(0);
        },
      );
    });
  },
);
