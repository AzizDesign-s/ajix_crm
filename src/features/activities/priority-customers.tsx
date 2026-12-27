import { Star } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { Link } from "@/i18n/navigation";
import { can, hasModule, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

const LIMIT = 10;
const starredCustomers = z.array(z.object({ kind: z.enum(["contact", "company"]), id: z.uuid(), name: z.string() }));

/** Contacts and companies the user has starred, limited to records they may still open. */
export async function PriorityCustomers({ ctx }: { ctx: WorkspaceContext }) {
  const kinds = [
    ...(hasModule(ctx, "contacts") && can(ctx, "contacts.read") ? (["contact"] as const) : []),
    ...(hasModule(ctx, "companies") && can(ctx, "companies.read") ? (["company"] as const) : []),
  ];
  if (!kinds.length) return null;
  const t = await getTranslations("priorityCustomers");
  const db = await createClient();
  const org = ctx.organization.id;
  const { data, error } = await db.rpc("workspace_starred_customers", { p_org: org });
  const starred = starredCustomers.safeParse(error ? null : data);
  const rows = starred.success ? starred.data.filter((row) => kinds.includes(row.kind as never)) : [];
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description", { limit: LIMIT })} />
      <CardBody>
        {!starred.success ? (
          <ErrorState title={t("unavailable")} />
        ) : !rows.length ? (
          <EmptyState title={t("empty")} icon={<Star />} />
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <Link
                  href={`/app/${row.kind === "contact" ? "contacts" : "companies"}/${row.id}`}
                  className="font-medium break-words hover:text-primary"
                >
                  {row.name}
                </Link>
                <span className="text-xs text-muted">{t(row.kind)}</span>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
