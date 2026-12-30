import { can, canWrite, type WorkspaceContext } from "@/lib/permissions";

export const documentParents = {
  lead: ["lead_id", "leads"],
  contact: ["contact_id", "contacts"],
  company: ["company_id", "companies"],
  deal: ["deal_id", "deals"],
  quotation: ["quotation_id", "quotations"],
  product: ["product_id", "products"],
} as const;

export type DocumentKind = keyof typeof documentParents;
export const documentPageSize = 20;
export const documentMaxPage = 500;

export function availableDocumentKinds(ctx: WorkspaceContext) {
  return (Object.keys(documentParents) as DocumentKind[]).filter((kind) => {
    const [, module] = documentParents[kind];
    return can(ctx, `${module}.read`) || (kind === "quotation" && can(ctx, "quotations.approve"));
  });
}

/** Kinds of record this person may add a file to. The database checks the chosen record again. */
export function uploadDocumentKinds(ctx: WorkspaceContext) {
  return availableDocumentKinds(ctx).filter((kind) => canWrite(ctx, `${documentParents[kind][1]}.update`));
}

export function documentPage(raw: string | undefined) {
  return raw && /^\d{1,3}$/.test(raw) ? Math.max(1, Math.min(documentMaxPage, Number(raw))) : 1;
}

export function documentParentFilter(kinds: DocumentKind[]) {
  return kinds.map((kind) => `${documentParents[kind][0]}.not.is.null`).join(",");
}

export function documentKind(row: Partial<Record<(typeof documentParents)[DocumentKind][0], unknown>>) {
  const matches = (Object.keys(documentParents) as DocumentKind[]).filter((kind) =>
    Boolean(row[documentParents[kind][0]]),
  );
  return matches.length === 1 ? matches[0]! : null;
}
