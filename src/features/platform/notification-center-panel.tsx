import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { integrations } from "@/config/server-env";
import { createClient } from "@/lib/supabase/server";
import { notificationCenterCopy } from "./notification-center-copy";
import { platformTemplatePreview, platformTemplateRows } from "./notification-center-model";
import { PlatformInboxTest } from "./notification-center-test";

export async function NotificationCenterPanel({ locale, canManage }: { locale: string; canManage: boolean }) {
  const c = notificationCenterCopy(locale);
  const supabase = await createClient();
  const result = canManage ? await supabase.rpc("list_platform_notification_templates") : null;
  const rows = platformTemplateRows.safeParse(result?.data);
  return (
    <>
      <Card>
        <CardHeader title={c.test} description={c.testHelp} />
        <CardBody>
          <PlatformInboxTest />
        </CardBody>
      </Card>
      {canManage ? (
        <Card>
          <CardHeader title={c.email} description={c.providerHelp} />
          <CardBody>
            <Badge tone={integrations.email ? "green" : "amber"}>{integrations.email ? c.configured : c.missing}</Badge>
          </CardBody>
        </Card>
      ) : null}
      {canManage ? (
        <Card>
          <CardHeader title={c.templates} description={c.templatesHelp} />
          <CardBody className="space-y-3">
            {result?.error || !rows.success ? (
              <p role="alert" className="text-sm text-muted">
                {c.unavailable}
              </p>
            ) : rows.data.length === 0 ? (
              <p className="text-sm text-muted">{c.empty}</p>
            ) : (
              rows.data.map((row) => (
                <details key={row.template_key + row.locale} className="rounded-md border border-border p-3">
                  <summary className="cursor-pointer text-sm font-medium">
                    {row.template_key === "invitation" ? c.invitation : c.quotation}{" "}
                    <Badge>{row.locale.toUpperCase()}</Badge>
                  </summary>
                  <p className="mt-2 text-xs text-muted">
                    {row.template_key === "invitation" ? c.referenced : c.stored}
                  </p>
                  <div className="mt-2 rounded-md bg-surface-muted p-3" dir="auto">
                    <p className="text-sm font-semibold break-words">
                      {platformTemplatePreview(row.subject ?? c.noSubject)}
                    </p>
                    <p className="mt-2 text-sm break-words whitespace-pre-wrap">{platformTemplatePreview(row.body)}</p>
                  </div>
                </details>
              ))
            )}
          </CardBody>
        </Card>
      ) : null}
    </>
  );
}
