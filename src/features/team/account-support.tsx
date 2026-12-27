import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { can, canWrite, scopeOf, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { AccountSupportControls } from "./account-support-controls";

const status = z.object({
  shared: z.boolean(),
  last_sign_in_at: z.iso.datetime({ offset: true }).nullable(),
  sessions: z.number().int().nonnegative().nullable(),
});

export async function EmployeeAccountSupport({
  ctx,
  member,
  locale,
}: {
  ctx: WorkspaceContext;
  member: string;
  locale: string;
}) {
  if (
    !ctx.role.is_superuser ||
    !can(ctx, "team.read") ||
    !canWrite(ctx, "team.manage") ||
    scopeOf(ctx, "team.manage") !== "all"
  )
    return null;
  const t = await getTranslations("employeeAccount");
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_employee_account_status", { p_org: ctx.organization.id, p_member: member });
  const parsed = status.safeParse(error ? null : data);
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody className="space-y-4">
        {!parsed.success ? (
          <p role="status" className="text-sm text-muted">
            {t("unavailable")}
          </p>
        ) : (
          <>
            {parsed.data.shared ? (
              <p className="text-sm text-muted">{t("sharedAccount")}</p>
            ) : (
              <dl className="grid gap-3 sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted">{t("lastSignIn")}</dt>
                  <dd className="mt-1 text-sm">
                    {parsed.data.last_sign_in_at
                      ? formatDateTime(parsed.data.last_sign_in_at, locale, ctx.organization.timezone)
                      : t("never")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">{t("sessions")}</dt>
                  <dd className="tabular mt-1 text-sm">
                    {new Intl.NumberFormat(locale).format(parsed.data.sessions ?? 0)}
                  </dd>
                </div>
              </dl>
            )}
            <AccountSupportControls member={member} canEndSessions={!parsed.data.shared} />
          </>
        )}
      </CardBody>
    </Card>
  );
}
