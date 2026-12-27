/**
 * Historical migrations are applied once. Never auto-replay broad grants on an
 * upgraded schema: newer migrations deliberately revoke sensitive RPC access.
 */
export function migrationPlan(files, applied, { ledgerExists, applicationExists }) {
  const known = new Set(files);
  const pending = files.filter((name) => !applied.has(name));
  const unknown = [...applied].filter((name) => !known.has(name));
  const lastApplied = files.filter((name) => applied.has(name)).at(-1);
  const earlierPending = lastApplied ? pending.filter((name) => name < lastApplied) : [];
  const blocker = unknown.length
    ? "The migration ledger contains files missing from this checkout."
    : applicationExists && (!ledgerExists || applied.size === 0)
      ? "The database already contains application tables but has no recorded baseline."
      : earlierPending.length
        ? "The migration ledger has gaps before later applied migrations; reconcile the historical baseline first."
        : null;
  return { pending, unknown, earlierPending, blocker };
}
