import type { PoolClient } from "pg";
import { TEST_DATABASE_URL } from "./db-helpers";

export async function assignDisposableRestrictedLicense(
  db: PoolClient,
  staff: string,
  org: string,
  sub: string,
  member: string,
  kind: "billing" | "lite",
  allowStatusUpdate = false,
) {
  const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
  if (
    !url ||
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
    url.search ||
    (!["/ajix_lite_private_comments_qa", "/ajix_lite_private_comment_review_qa", "/ajix_personal_forecast_qa"].includes(
      url.pathname,
    ) &&
      !/^\/ajix_(billing_boundary|lite_boundary|restricted_discovery|license_defense)(?:_lifecycle)?_qa$/.test(
        url.pathname,
      ) &&
      !(url.hostname === "127.0.0.1" && url.port === "55439" && url.pathname === "/ajix_workspace_full_1348_qa"))
  )
    throw new Error("Restricted license fixtures require an approved disposable database.");
  const {
    rows: [plan],
  } = await db.query("select package_version_id from public.subscriptions where id=$1 and organization_id=$2", [
    sub,
    org,
  ]);
  await db.query(
    "insert into private.package_version_license_terms(package_version_id,license_key,seat_capacity) values($1,$2,1) on conflict do nothing",
    [plan.package_version_id, kind],
  );
  await db.query("update private.restricted_license_runtime set enabled=true where singleton");
  await db.query("set local role authenticated");
  await db.query("select set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub: staff, role: "authenticated", aal: "aal2" }),
  ]);
  const query = async (sql: string, values: unknown[]) => (await db.query(sql, values)).rows[0].v;
  await query("select public.prepare_restricted_license_capacity($1,$2,$3,null,1,true) v", [
    sub,
    plan.package_version_id,
    kind,
  ]);
  const terms = await query("select public.review_restricted_license_capacity($1,$2) v", [org, sub]);
  await query("select public.approve_restricted_license_capacity($1,$2,$3,$4,1,null,$5,true) v", [
    org,
    sub,
    kind,
    plan.package_version_id,
    terms.contract,
  ]);
  const review = await query("select public.read_restricted_license_launch_review($1,$2) v", [org, sub]);
  const approved = review.entries.find((entry: { license_key: string }) => entry.license_key === kind).approved_at;
  await query("select public.set_restricted_license_launch_review($1,$2,$3,$4,$5,false,true,true) v", [
    org,
    sub,
    plan.package_version_id,
    kind,
    approved,
  ]);
  if (
    (await query("select public.change_restricted_workspace_license($1,$2,$3,'full',$4,$5,$6,true) v", [
      org,
      sub,
      member,
      kind,
      approved,
      allowStatusUpdate,
    ])) !== "changed"
  )
    throw new Error("Disposable restricted license was not assigned through the lifecycle.");
  await db.query("reset role");
}

/** Test-only explicit reassignment within an isolated rollback transaction. */
export async function reassignDisposableOperationalWork(db: PoolClient, org: string, from: string, to: string) {
  await db.query("select set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub: to, role: "authenticated", aal: "aal2" }),
  ]);
  for (const table of ["leads", "deals", "quotations", "contacts", "companies", "products", "activities"] as const) {
    await db.query(
      `update public.${table} set owner_id=$3 where organization_id=$1 and owner_id=$2 and deleted_at is null`,
      [org, from, to],
    );
  }
}

/** Uses a reviewed transition; never deletes a feature grant directly. */
export async function clearDisposableRestrictedLicense(
  db: PoolClient,
  staff: string,
  org: string,
  sub: string,
  member: string,
  kind: "billing" | "lite",
  next: "full" | "revoke",
) {
  const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
  if (
    !url ||
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
    url.search ||
    (!/^\/ajix_(billing_boundary|lite_boundary|restricted_discovery)(?:_lifecycle)?_qa$/.test(url.pathname) &&
      !(url.hostname === "127.0.0.1" && url.port === "55439" && url.pathname === "/ajix_workspace_full_1348_qa"))
  )
    throw new Error("Restricted license fixtures require an approved disposable database.");
  await db.query("set local role authenticated");
  await db.query("select set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub: staff, role: "authenticated", aal: "aal2" }),
  ]);
  const result = (
    await db.query("select public.change_restricted_workspace_license($1,$2,$3,$4,$5,null,false,true) v", [
      org,
      sub,
      member,
      kind,
      next,
    ])
  ).rows[0].v;
  if (result !== (next === "full" ? "changed" : "revoked"))
    throw new Error("Disposable license cleanup rejected: " + result);
  await db.query("reset role");
}
