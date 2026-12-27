import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { WorkspaceDirectoryFrame } from "@/features/crm/workspace-directory-frame";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { PriceListForm } from "@/features/products/price-list-form";
import { priceBook, priceListAccess } from "@/features/products/price-list-model";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import type { SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";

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
    <WorkspaceDirectoryFrame
      kind="products"
      mode="list"
      title={t("title")}
      description={t("description")}
      actions={
        <Link href="/app/products" className={buttonClass("outline", "sm")}>
          {t("back")}
        </Link>
      }
    >
      {!access.view ? (
        <ErrorState title={t("restricted")} />
      ) : !parsed.success ? (
        <ErrorState title={t("unavailable")} />
      ) : (
        <>
          {access.edit ? (
            <Card>
              <CardHeader title={t("create")} />
              <CardBody>
                <PriceListForm intent="create" currency={ctx.organization.currency} />
              </CardBody>
            </Card>
          ) : null}
          <Card>
            <CardHeader title={t("title")} />
            <CardBody>
              {parsed.data.lists.length ? (
                <ul className="divide-y divide-border">
                  {parsed.data.lists.map((l) => (
                    <li key={l.id} className="flex flex-wrap items-center gap-3 py-2">
                      <Link
                        href={"/app/products/price-lists?list=" + l.id}
                        className="font-medium hover:underline"
                        aria-current={selected?.id === l.id ? "page" : undefined}
                      >
                        {l.name}
                      </Link>
                      <bdi>{l.currency}</bdi>
                      {l.archived_at ? <Badge>{t("archived")}</Badge> : null}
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
                        <bdi>
                          {selected.currency} {row.price}
                        </bdi>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState title={t("noEntries")} />
                )}
                {access.edit && !selected.archived_at ? (
                  <>
                    <PriceListForm intent="rename" list={selected.id} name={selected.name} />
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
                    <PriceListForm intent="archive" list={selected.id} />
                  </>
                ) : null}
              </CardBody>
            </Card>
          ) : null}
        </>
      )}
    </WorkspaceDirectoryFrame>
  );
}
