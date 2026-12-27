import { ArchivedDirectoryView } from "@/features/contacts/contact-archive-view";
import type { WorkspaceContext } from "@/lib/permissions";
import type { SearchParams } from "@/lib/list-params";
export function ArchivedLeadsView({ ctx, params }: { ctx: WorkspaceContext; params: SearchParams; locale: string }) {
  return <ArchivedDirectoryView ctx={ctx} params={params} directory="leads" />;
}
