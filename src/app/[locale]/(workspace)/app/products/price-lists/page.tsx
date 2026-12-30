import { ChevronRight } from "lucide-react";
import { Disclosure } from "@/components/ui/disclosure";
import { cn } from "@/lib/utils";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { WorkspaceDirectoryFrame } from "@/features/crm/workspace-directory-frame";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { PriceListForm } from "@/features/products/price-list-form";
import { currentListPrice, priceBook, priceListAccess } from "@/features/products/price-list-model";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import type { SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("workspacePriceLists");
  return { title: t("title") };
}

export default async function WorkspacePriceLists({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requirePermission("products.read");
  const t = await getTranslations("workspacePriceLists");
  const access = priceListAccess(ctx);
  const sp = await searchParams;
  const id = z.uuid().safeParse(sp.list);
  const response =
    access.view && (!sp.list || id.success)
      ? await (
          await createClient()
        ).rpc("workspace_price_list_read", { p_org: ctx.organization.id, p_list: id.data ?? null })
      : null;
  const parsed = priceBook.safeParse(response?.error ? null : response?.data);
  const selected = parsed.success ? parsed.data.lists.find((l) => l.id === id.data) : null;
  return (
    <WorkspaceDirectoryFrame mode="list" title={t("title")} description={t("description")}>
      {!access.view ? (
        <ErrorState title={t("restricted")} />
      ) : !parsed.success ? (
        <ErrorState title={t("unavailable")} />
      ) : (
        <div
          className={cn(
            "grid min-w-0 grid-cols-1 items-start gap-4",
            access.edit && "xl:grid-cols-[minmax(0,1fr)_360px]",
          )}
        >
          <div className="min-w-0 space-y-4">
            <Card>
              <CardHeader title={t("title")} />
              <CardBody>
                {parsed.data.lists.length ? (
                  <ul className="divide-y divide-border">
                    {parsed.data.lists.map((l) => (
                      <li
                        key={l.id}
                        className={cn(
                          "relative -mx-2 flex items-center gap-3 rounded-lg px-2 py-3 hover:bg-surface-muted/60",
                          selected?.id === l.id && "bg-primary-soft/40",
                        )}
                      >
                        <Link
                          href={"/app/products/price-lists?list=" + l.id}
                          className="min-w-0 flex-1 text-sm font-medium break-words after:absolute after:inset-0 after:rounded-lg hover:underline"
                          aria-current={selected?.id === l.id ? "page" : undefined}
                        >
                          {l.name}
                        </Link>
                        <bdi className="text-13 text-muted">{l.currency}</bdi>
                        {l.archived_at ? <Badge>{t("archived")}</Badge> : null}
                        <ChevronRight className="size-4 shrink-0 text-subtle rtl:rotate-180" aria-hidden />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState title={t("empty")} />
                )}
              </CardBody>
            </Card>
            {selected ? (
              <Card>
                <CardHeader title={selected.name} />
                <CardBody className="space-y-4">
                  {parsed.data.entries.length ? (
                    <ul className="divide-y divide-border">
                      {parsed.data.entries.map((row) => (
                        <li key={row.product_id} className="flex justify-between gap-3 py-2 text-sm">
                          <span>{row.name}</span>
                          <bdi className="tabular font-medium">
                            {selected.currency}{" "}
                            {currentListPrice(parsed.data.entries, row.product_id, selected.currency)}
                          </bdi>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <EmptyState compact title={t("noEntries")} />
                  )}
                  {access.edit && !selected.archived_at ? (
                    <>
                      {parsed.data.products.length ? (
                        <PriceListForm
                          key={selected.id}
                          intent="entry"
                          list={selected.id}
                          currency={selected.currency}
                          products={parsed.data.products}
                          entries={parsed.data.entries}
                        />
                      ) : (
                        <p className="text-sm text-muted">{t("noProducts")}</p>
                      )}
                      <Disclosure label={t("manage")} className="-mx-2">
                        <div className="space-y-4 px-2">
                          <PriceListForm intent="rename" list={selected.id} name={selected.name} />
                          <PriceListForm intent="archive" list={selected.id} />
                        </div>
                      </Disclosure>
                    </>
                  ) : null}
                </CardBody>
              </Card>
            ) : null}
          </div>
          {access.edit ? (
            <Card>
              <CardHeader title={t("create")} />
              <CardBody>
                <PriceListForm intent="create" currency={ctx.organization.currency} />
              </CardBody>
            </Card>
          ) : null}
        </div>
      )}
    </WorkspaceDirectoryFrame>
  );
}
