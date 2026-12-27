import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(!url || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || Boolean(url.search))(
  "directory duplicate review",
  () => {
    it("reviews exact permitted matches without exposing hidden identifiers or out-of-scope candidates", async () => {
      const org = await orgId("falcon-interiors"),
        foreign = await orgId("oasis-realty"),
        actor = await userId("manager@falcon.dev"),
        peer = await userId("owner@falcon.dev");
      const contact = randomUUID(),
        email = randomUUID(),
        phone = randomUUID(),
        peerContact = randomUUID();
      const company = randomUUID(),
        byName = randomUUID(),
        byEmail = randomUUID(),
        peerCompany = randomUUID(),
        deletedCompany = randomUUID();
      let role: string;
      await withSetup(
        async (db) => {
          role = (
            await db.query("select role_id from organization_memberships where organization_id=$1 and user_id=$2", [
              org,
              actor,
            ])
          ).rows[0].role_id;
          for (const key of ["companies.read", "contacts.read"])
            await db.query(
              "insert into role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,'own') on conflict(role_id,permission_key) do update set scope='own'",
              [org, role, key],
            );
          await db.query(
            "insert into contacts(id,organization_id,owner_id,first_name,email,phone) values($1,$2,$3,'QA Source','synthetic@example.invalid','+971500001230'),($4,$2,$3,'QA Email','SYNTHETIC@example.invalid',null),($5,$2,$3,'QA Phone',null,'+971 50 000 1230'),($6,$2,$7,'QA Peer','synthetic@example.invalid',null)",
            [contact, org, actor, email, phone, peerContact, peer],
          );
          await db.query(
            "insert into companies(id,organization_id,owner_id,name,email,deleted_at) values($1,$2,$3,'QA Duplicate','business@example.invalid',null),($4,$2,$3,'qa duplicate',null,null),($5,$2,$3,'Different Label','BUSINESS@example.invalid',null),($6,$2,$7,'QA Duplicate','business@example.invalid',null),($8,$2,$3,'QA Duplicate','business@example.invalid',now())",
            [company, org, actor, byName, byEmail, peerCompany, peer, deletedCompany],
          );
        },
        { email: "manager@falcon.dev" },
        async (db) => {
          const lookup = async (entity: string, id: string, scope = org) =>
            (await db.query("select public.workspace_directory_duplicate_review($1,$2,$3) d", [scope, entity, id]))
              .rows[0].d;
          expect(await lookup("contact", contact)).toEqual(
            expect.arrayContaining([
              { id: email, label: "QA Email", archived: false, email: true, phone: false, name: false },
              { id: phone, label: "QA Phone", archived: false, email: false, phone: true, name: false },
            ]),
          );
          expect(await lookup("contact", contact)).toHaveLength(2);
          expect(await lookup("company", company)).toEqual(
            expect.arrayContaining([
              { id: byName, label: "qa duplicate", archived: false, email: false, phone: false, name: true },
              { id: byEmail, label: "Different Label", archived: false, email: true, phone: false, name: false },
            ]),
          );
          expect(await lookup("company", company)).toHaveLength(2);
          expect(await lookup("company", peerCompany)).toBeNull();
          expect(await lookup("company", deletedCompany)).toBeNull();
          expect(await lookup("contact", contact, foreign)).toBeNull();
          await db.query("reset role");
          for (const [entity, field] of [
            ["contact", "first_name"],
            ["contact", "email_normalized"],
            ["company", "name"],
          ]) {
            await db.query(
              "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,$3,$4,'hidden') on conflict(role_id,entity,field) do update set access='hidden'",
              [org, role, entity, field],
            );
          }
          await db.query(
            "insert into contacts(organization_id,owner_id,first_name,email) select $1,$2,'Extra QA ' || g,'synthetic@example.invalid' from generate_series(1,8) g",
            [org, actor],
          );
          await db.query("set local role authenticated");
          expect(await lookup("contact", contact)).toEqual([
            { id: phone, label: null, archived: false, email: false, phone: true, name: false },
          ]);
          expect(await lookup("company", company)).toEqual([
            { id: byEmail, label: null, archived: false, email: true, phone: false, name: false },
          ]);
          await db.query("reset role");
          await db.query(
            "delete from field_permissions where organization_id=$1 and role_id=$2 and entity='contact' and field='email_normalized'",
            [org, role],
          );
          await db.query("set local role authenticated");
          expect(await lookup("contact", contact)).toHaveLength(6);
          await db.query("set local role anon");
          await expectDbError(
            db,
            "select public.workspace_directory_duplicate_review($1,'contact',$2)",
            [org, contact],
            /permission/i,
          );
        },
      );
    });
  },
);
