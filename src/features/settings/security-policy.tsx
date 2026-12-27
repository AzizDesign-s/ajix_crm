import { getTranslations } from "next-intl/server";
import { TwoFactorLink } from "@/components/shared/two-factor-link";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { memberNameMap } from "@/features/crm/lookups";
import { Link } from "@/i18n/navigation";
import type { WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { SecurityPolicyForm } from "./security-policy-form";
import { policyState, securityPolicy } from "./security-policy-model";

export async function WorkspaceSecurityPolicy({
  ctx,
  locale,
  verified,
}: {
  ctx: WorkspaceContext;
  locale: string;
  verified: boolean;
}) {
  const t = await getTranslations("securityPolicy");
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_security_policy", { p_org: ctx.organization.id, p_operation: "read" });
  const parsed = securityPolicy.safeParse(error ? null : data);
  const policy = parsed.success ? parsed.data : null;
  const names = policy?.history?.length ? await memberNameMap(ctx.organization.id) : null;
  const date = (value: string) => formatDateTime(value, locale, ctx.organization.timezone);
  const describe = (item: { two_factor: "optional" | "administrators" | "everyone"; enforced_from: string | null }) =>
    item.enforced_from
      ? t("historyRule", { rule: t(`rules.${item.two_factor}`), date: date(item.enforced_from) })
      : t(`rules.${item.two_factor}`);
  const state = policy ? policyState(policy) : null;
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody className="space-y-4">
        {!policy || !state ? (
          <p role="status" className="text-sm text-muted">
            {t("unavailable")}
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge tone={state === "active" ? "green" : state === "scheduled" ? "amber" : "slate"}>
                {t(`states.${state}`)}
              </Badge>
              <span>{describe(policy)}</span>
            </div>
            {policy.applies && !policy.enrolled ? (
              <Alert tone="warning">
                <p>{t("setUpNow")}</p>
                <Link href="/mfa?next=%2Fapp%2Fsecurity" className={buttonClass("outline", "sm", "mt-2")}>
                  {t("setUp")}
                </Link>
              </Alert>
            ) : null}
            {policy.manage ? (
              verified ? (
                <SecurityPolicyForm
                  key={policy.two_factor + policy.enforced_from}
                  current={policy.two_factor}
                  waiting={policy.waiting ?? { administrators: 0, everyone: 0 }}
                />
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-sm text-muted">{t("verifyFirst")}</p>
                  <TwoFactorLink next="/app/security" />
                </div>
              )
            ) : null}
            {policy.history ? (
              <details className="text-sm">
                <summary className="cursor-pointer font-medium">{t("history")}</summary>
                {policy.history.length ? (
                  <ul className="mt-2 divide-y divide-border">
                    {policy.history.map((item) => (
                      <li key={item.id} className="py-2">
                        <p>{describe(item)}</p>
                        <p className="text-xs text-muted">
                          {t("changedBy", {
                            name: names?.get(item.changed_by ?? "") ?? t("unknown"),
                            date: date(item.changed_at),
                          })}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-muted">{t("noHistory")}</p>
                )}
              </details>
            ) : null}
          </>
        )}
      </CardBody>
    </Card>
  );
}
