import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, orgId, TEST_DATABASE_URL, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_bulk_full_invitation_qa" &&
  !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("workspace Full bulk invitation links", () => {
  it("checks capacity and conflicts, atomically reserves seats and audits links without sending", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty");
    const preview = "select workspace_preview_bulk_full_invitation($1,$2,$3,$4::text[]) as result";
    const issue = "select workspace_issue_bulk_full_invitation($1,$2,$3,$4::text[],$5) as result";
    const emails = ["first@bulk-example.test", "second@bulk-example.test"];
    let role = "",
      admin = "",
      foreignTeam = "";
    await withSetup(
      async (db) => {
        role = (
          await db.query(
            "select id from organization_roles where organization_id=$1 and not is_superuser order by rank limit 1",
            [org],
          )
        ).rows[0].id;
        admin = (await db.query("select id from organization_roles where organization_id=$1 and is_superuser", [org]))
          .rows[0].id;
        foreignTeam = (
          await db.query(
            "insert into teams(organization_id,name) values($1,'Synthetic Foreign Invite Team') returning id",
            [other],
          )
        ).rows[0].id;
        await db.query(
          "delete from private.subscription_full_capacity where subscription_id in (select id from subscriptions where organization_id=$1)",
          [org],
        );
        const qty = Number(
          (
            await db.query(
              "select (private.workspace_seat_summary($1)->>'active')::int+(private.workspace_seat_summary($1)->>'reserved')::int as n",
              [org],
            )
          ).rows[0].n,
        );
        await db.query(
          "update subscriptions set user_limit=$2 where organization_id=$1 and status in ('trialing','active','grace','suspended')",
          [org, qty + 2],
        );
        await db.query(
          "create function pg_temp.synthetic_invite_failure() returns trigger language plpgsql as $$ begin if new.email::text='force-rollback@bulk-example.test' then raise exception 'Synthetic insert failure'; end if; return new; end; $$",
        );
        await db.query(
          "create trigger synthetic_invite_failure before insert on invitations for each row execute function pg_temp.synthetic_invite_failure()",
        );
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const pv = async (values: string[]) => (await db.query(preview, [org, role, null, values])).rows[0].result;
        expect(await pv(emails)).toMatchObject({
          available: 2,
          can_issue: true,
          rows: emails.map((email) => ({ email, status: "ready" })),
        });
        expect(await pv([...emails, "other@bulk-example.test"])).toMatchObject({ can_issue: false, available: 2 });
        expect(await pv(["owner@falcon.dev"])).toMatchObject({ can_issue: false, rows: [{ status: "member" }] });
        await expectDbError(
          db,
          preview,
          [org, role, null, ["ONE@bulk-example.test", "one@bulk-example.test"]],
          /distinct valid/,
        );
        await expectDbError(db, preview, [org, role, foreignTeam, emails], /permission/i);
        await expectDbError(db, preview, [org, admin, null, emails], /permission/i);
        await expectDbError(db, issue, [org, role, null, emails, false], /confirm/i);
        await expectDbError(
          db,
          issue,
          [org, role, null, [emails[0], "force-rollback@bulk-example.test"], true],
          /synthetic insert failure/i,
        );
        expect(await pv(emails)).toMatchObject({
          available: 2,
          can_issue: true,
          rows: emails.map((email) => ({ email, status: "ready" })),
        });
        const links = (await db.query(issue, [org, role, null, emails, true])).rows[0].result as {
          email: string;
          token: string;
        }[];
        expect(links.map((x) => x.email)).toEqual(emails);
        expect(links.every((x) => x.token.length > 20)).toBe(true);
        expect(await pv(emails)).toMatchObject({
          available: 0,
          can_issue: false,
          rows: emails.map((email) => ({ email, status: "pending" })),
        });
        await expectDbError(db, issue, [org, role, null, emails, true], /fresh eligible preview/i);
        await db.query("reset role");
        const rows = await db.query(
          "select license_key,status,token_hash is not null as hashed from invitations where organization_id=$1 and email::text=any($2::text[])",
          [org, emails],
        );
        expect(rows.rows).toEqual(emails.map(() => ({ license_key: "full", status: "pending", hashed: true })));
        const audit = await db.query(
          "select changes from audit_logs where organization_id=$1 and action='workspace.invitation.bulk_links_created'",
          [org],
        );
        expect(audit.rows).toEqual([{ changes: { count: 2, role_id: role, team_id: null } }]);
      },
    );
    await asUser({ email: "owner@falcon.dev", aal: "aal1" }, async (db) => {
      await expectDbError(db, preview, [org, role, null, emails], /permission/i);
    });
    await asUser({ email: "sara@falcon.dev", aal: "aal2" }, async (db) => {
      await expectDbError(db, preview, [org, role, null, emails], /permission/i);
    });
  });
});
