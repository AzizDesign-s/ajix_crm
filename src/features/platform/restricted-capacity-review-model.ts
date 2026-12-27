import { z } from "zod";

const key = z.enum(["lite", "billing"]);
const quantity = z.number().int().nonnegative();
const timestamp = z.iso.datetime({ offset: true });
const capacity = z.object({
  contract: z.object({ version: z.uuid(), organization_id: z.uuid() }),
  launch_enabled: z.literal(false),
  terms: z
    .array(
      z.object({
        license_key: key,
        prepared_quantity: quantity.nullable(),
        approved_quantity: quantity.nullable(),
        approved_at: timestamp.nullable(),
      }),
    )
    .max(2),
});
const launch = z.object({
  package_version_id: z.uuid(),
  runtime_enabled: z.literal(false),
  entries: z
    .array(
      z.object({
        license_key: key,
        approved_quantity: quantity,
        approved_at: timestamp,
        opt_in_recorded: z.boolean(),
        reviewed_at: timestamp.nullable(),
      }),
    )
    .max(2),
});

export function restrictedCapacityReview(org: string, version: string, review: unknown, launchReview: unknown) {
  const a = capacity.safeParse(review),
    b = launch.safeParse(launchReview);
  if (
    !a.success ||
    !b.success ||
    a.data.contract.organization_id !== org ||
    a.data.contract.version !== version ||
    b.data.package_version_id !== version
  )
    return null;
  const terms = new Map(a.data.terms.map((t) => [t.license_key, t]));
  const entries = new Map(b.data.entries.map((t) => [t.license_key, t]));
  if (terms.size !== a.data.terms.length || entries.size !== b.data.entries.length) return null;
  for (const [k, e] of entries) {
    const t = terms.get(k);
    if (
      !t ||
      t.approved_quantity !== e.approved_quantity ||
      t.approved_at !== e.approved_at ||
      (e.opt_in_recorded && !e.reviewed_at)
    )
      return null;
  }
  if (
    a.data.terms.some(
      (t) =>
        t.approved_quantity !== null &&
        (t.approved_quantity !== t.prepared_quantity || !t.approved_at || !entries.has(t.license_key)),
    )
  )
    return null;
  return a.data.terms.map((t) => {
    const e = entries.get(t.license_key);
    const state =
      t.prepared_quantity === null
        ? "notPrepared"
        : t.approved_quantity === null
          ? "approvalMissing"
          : t.approved_quantity === 0
            ? "noApprovedSeats"
            : e?.opt_in_recorded
              ? "reviewReady"
              : "reviewPending";
    return {
      license: t.license_key,
      prepared: t.prepared_quantity,
      approved: t.approved_quantity,
      approvalAt: t.approved_at,
      reviewAt: e?.reviewed_at ?? null,
      state,
    } as const;
  });
}

const snapshot = z.object({ capacity: z.unknown(), launch: z.unknown(), runtime_enabled: z.boolean() });
export function restrictedCapacityReviewSnapshot(org: string, version: string, data: unknown) {
  const parsed = snapshot.safeParse(data);
  if (!parsed.success) return null;
  const rows = restrictedCapacityReview(org, version, parsed.data.capacity, parsed.data.launch);
  return rows ? { rows, runtimeEnabled: parsed.data.runtime_enabled } : null;
}
