/** Resolve only confirmed save outcomes; edit flows never opt in to another record. */
export function recordFormOutcome({
  another,
  allowCreateAnother,
  redirectTo,
  id,
  stay = false,
}: {
  another: boolean;
  allowCreateAnother: boolean;
  redirectTo?: string;
  id?: string;
  stay?: boolean;
}) {
  if (another && allowCreateAnother) return { kind: "reset" } as const;
  if (stay || !redirectTo || (redirectTo.includes(":id") && !id)) return { kind: "refresh" } as const;
  return { kind: "navigate", href: redirectTo.replace(":id", id ?? "") } as const;
}
