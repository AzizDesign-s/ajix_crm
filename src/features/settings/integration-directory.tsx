import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/feedback";
import { integrations } from "@/config/server-env";
import { Link } from "@/i18n/navigation";
import { can, canWrite, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateTime, formatNumber } from "@/lib/utils";
import { credentialState, integrationDirectory } from "./integration-directory-model";
import { IntegrationExpiryForm } from "./integration-expiry-form";

const tones = { unknown: "slate", valid: "green", soon: "amber", expired: "red" } as const;

/** Every integration this product has, with its real state. Nothing here contacts a provider. */
export async function IntegrationDirectory({ ctx, locale }: { ctx: WorkspaceContext; locale: string }) {
  if (!can(ctx, "integrations.manage")) return null;
  const t = await getTranslations("integrationDirectory");
  const result = await (await createClient()).rpc("workspace_integration_directory", { p_org: ctx.organization.id });
  const data = integrationDirectory.safeParse(result.error ? null : result.data);
  if (!data.success) return <ErrorState title={t("unavailable")} />;
  const { forms, meta, meta_status: status } = data.data;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: ctx.organization.timezone }).format(new Date());
  const writable = canWrite(ctx, "integrations.manage");
  const marketing = can(ctx, "marketing.read") ? (
    <Link href="/app/marketing" className={buttonClass("outline", "sm")}>
      {t("openMarketing")}
    </Link>
  ) : null;
  const state = (ready: boolean, label: string) => <Badge tone={ready ? "green" : "slate"}>{label}</Badge>;
  const panel = (title: string, description: string, badge: ReactNode, body: ReactNode) => (
    <Card>
      <CardHeader title={title} description={description} actions={badge} />
      <CardBody className="space-y-3 text-sm">{body}</CardBody>
    </Card>
  );
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">{t("intro")}</p>
      {panel(
        t("forms"),
        t("formsNote"),
        state(forms.active > 0, forms.active > 0 ? t("active") : t("notConfigured")),
        <>
          <p>
            {t("formCounts", {
              active: formatNumber(forms.active, locale),
              total: formatNumber(forms.total, locale),
              count: forms.submissions,
              submissions: formatNumber(forms.submissions, locale),
            })}
          </p>
          {marketing}
        </>,
      )}
      {panel(
        t("meta"),
        t("metaNote"),
        state(
          integrations.meta && meta.some((page) => page.active),
          !integrations.meta ? t("serverNotConfigured") : meta.length ? t("connected") : t("notConfigured"),
        ),
        <>
          {status.has_error ? (
            <p role="alert" className="text-danger">
              {t("hasError")}
            </p>
          ) : null}
          <p className="text-muted">
            {status.last_event_at
              ? t("lastEvent", { date: formatDateTime(status.last_event_at, locale, ctx.organization.timezone) })
              : t("noEvents")}
          </p>
          <ul className="divide-y divide-border">
            {meta.map((page) => {
              const credential = credentialState(page.expires_on, today);
              return (
                <li key={page.id} className="flex flex-wrap items-end justify-between gap-3 py-3">
                  <div className="space-y-1">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      <bdi>{page.name ?? t("unnamed")}</bdi>
                      <Badge tone={tones[credential]}>{t(`credential.${credential}`)}</Badge>
                      {page.active ? null : <Badge>{t("inactive")}</Badge>}
                    </p>
                    <p className="text-xs text-muted">
                      {t("added", { date: formatDate(page.added_at, locale) })}
                      {page.expires_on ? " · " + t("expires", { date: formatDate(page.expires_on, locale) }) : ""}
                    </p>
                  </div>
                  {writable ? (
                    <IntegrationExpiryForm
                      key={page.expires_on}
                      org={ctx.organization.id}
                      connection={page.id}
                      expires={page.expires_on}
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
          {meta.length ? <p className="text-xs text-muted">{t("expiryNote")}</p> : null}
          {marketing}
        </>,
      )}
      {panel(
        t("email"),
        t("emailNote"),
        state(integrations.email, integrations.email ? t("configured") : t("serverNotConfigured")),
        <p className="text-muted">{t("emailManaged")}</p>,
      )}
    </div>
  );
}
