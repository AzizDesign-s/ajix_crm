import { WorkspaceBillingSummary } from "@/features/billing/workspace-billing-summary";
import { WorkspaceBillingReminders } from "@/features/billing/workspace-billing-reminders";
import { reminderDate } from "@/features/billing/workspace-billing-reminders-model";
import { getTranslations } from "next-intl/server";
import { StorageQuotaDetails } from "@/features/settings/workspace-storage-quota";
import { WorkspaceSubscriptionHistory } from "@/features/settings/workspace-subscription-history";
import { billingStorageQuota, subscriptionHistoryPage } from "@/features/settings/workspace-subscription-model";
import { RestrictedPaymentAcknowledgments } from "@/features/billing/restricted-payment-acknowledgments";
import { PublicFrame, PublicMessage } from "@/components/layouts/public-frame";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { Card, CardHeader, CardBody } from "@/components/ui/card";
import { PageHeader, DescriptionList } from "@/components/ui/page-header";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import { first, type SearchParams } from "@/lib/list-params";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { assignedTasks, billingSummary, discovery, selectRestrictedWorkspace } from "@/features/restricted/model";
import { TaskControls } from "@/features/restricted/task-controls";

export default async function RestrictedWorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const db = await createClient();
  const { data: session } = await db.auth.getClaims();
  const invalid = t("Restricted workspace access is unavailable", "الوصول المقيّد لمساحة العمل غير متاح");
  const title = t("Restricted workspace", "مساحة العمل المقيّدة");
  if (!session?.claims)
    return (
      <PublicFrame center>
        <PublicMessage
          mood="greet"
          title={title}
          body={t("Sign in to continue", "سجّل الدخول للمتابعة")}
          action={
            <Link className={buttonClass("primary", "lg")} href="/login">
              {t("Sign in", "تسجيل الدخول")}
            </Link>
          }
        />
      </PublicFrame>
    );
  const found = await db.rpc("discover_restricted_workspaces");
  const list = discovery.safeParse(found.data);
  const query = await searchParams;
  const requested = Array.isArray(query.workspace) ? null : first(query.workspace);
  const workspace = list.success ? selectRestrictedWorkspace(list.data, requested) : undefined;
  const mode = workspace?.license_key;
  const view = workspace
    ? mode === "billing"
      ? await db.rpc("workspace_billing_only_summary", {
          p_org: workspace.organization_id,
          p_subscription: workspace.subscription_id,
        })
      : await db.rpc("workspace_lite_assigned_tasks", { p_org: workspace.organization_id })
    : null;
  const billing = mode === "billing" && !view?.error ? billingSummary.safeParse(view?.data) : null;
  const tasks = mode === "lite" && !view?.error ? assignedTasks.safeParse(view?.data) : null;
  const historyPage = subscriptionHistoryPage(query);
  const history =
    mode === "billing" && workspace && billing?.success
      ? await db.rpc("workspace_billing_only_history", {
          p_org: workspace.organization_id,
          p_subscription: workspace.subscription_id,
          p_page: historyPage.page,
        })
      : null;
  const taskStatus = {
    open: t("Open", "مفتوحة"),
    in_progress: t("In progress", "قيد التنفيذ"),
    completed: t("Completed", "مكتملة"),
  };
  const priority = {
    low: t("Low", "منخفضة"),
    medium: t("Medium", "متوسطة"),
    high: t("High", "مرتفعة"),
    urgent: t("Urgent", "عاجلة"),
  };
  const billStatus = {
    issued: t("Issued", "صادرة"),
    partially_paid: t("Partially paid", "مدفوعة جزئياً"),
    paid: t("Paid", "مدفوعة"),
    overdue: t("Overdue", "متأخرة"),
    void: t("Void", "ملغاة"),
  };
  const subStatus = {
    active: t("Active", "نشط"),
    trialing: t("Trial", "تجريبي"),
    grace: t("Grace period", "فترة سماح"),
    suspended: t("Suspended", "موقوف"),
  };
  const cycle = { monthly: t("Monthly", "شهري"), annual: t("Annual", "سنوي"), custom: t("Custom", "مخصص") };
  const number = new Intl.NumberFormat(locale);
  const te = await getTranslations("errors");
  const tComments = await getTranslations("litePrivateComments");
  const planCopy = await getTranslations("workspaceSubscriptionDetails");
  const settingsCopy = await getTranslations("settings");
  const commentCapability =
    mode === "lite" && workspace && tasks?.success
      ? await db.rpc("workspace_lite_private_comments_enabled", { p_org: workspace.organization_id })
      : null;
  const showPrivateComments = commentCapability?.error === null && commentCapability.data === true;
  return (
    <PublicFrame>
      <PageHeader
        title={title}
        description={t(
          "You can only use capabilities explicitly assigned to your account.",
          "تتوفر فقط الصلاحيات الممنوحة صراحةً لحسابك.",
        )}
        actions={<SignOutButton compact />}
      />
      {found.error || !list.success ? (
        <Card>
          <ErrorState title={invalid} />
        </Card>
      ) : !list.data.length ? (
        <Card>
          <EmptyState
            title={t("No restricted workspaces assigned", "لا توجد مساحات عمل مقيّدة مخصصة")}
            body={t(
              "When an administrator assigns you one, it appears here.",
              "عندما يخصص لك المسؤول مساحة عمل، ستظهر هنا.",
            )}
            action={
              <Link className={buttonClass("outline")} href="/">
                {te("goHome")}
              </Link>
            }
          />
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader title={t("Workspaces", "مساحات العمل")} />
            <CardBody className="flex flex-wrap gap-2">
              {list.data.map((row) => (
                <Link
                  key={row.organization_id}
                  aria-current={workspace?.organization_id === row.organization_id ? "page" : undefined}
                  href={"/restricted?workspace=" + row.organization_id}
                  className={cn(
                    buttonClass(workspace?.organization_id === row.organization_id ? "primary" : "outline"),
                    "h-auto min-h-10 max-w-full [overflow-wrap:anywhere] whitespace-normal",
                  )}
                >
                  {row.name} ·{" "}
                  {row.license_key === "billing" ? t("Billing", "الفوترة") : t("Lite tasks", "مهام الترخيص الخفيف")}
                </Link>
              ))}
            </CardBody>
          </Card>
          {!workspace ? (
            <EmptyState
              title={requested === undefined ? t("Choose an assigned workspace", "اختر مساحة عمل مخصصة") : invalid}
            />
          ) : mode === "billing" ? (
            <Card>
              <CardHeader
                title={t("Billing summary", "ملخص الفوترة")}
                description={t(
                  "Read-only. Shows up to 25 issued invoices linked to the selected subscription.",
                  "للقراءة فقط. يعرض حتى 25 فاتورة صادرة مرتبطة بالاشتراك المحدد.",
                )}
              />
              {billing?.success ? (
                <CardBody>
                  <DescriptionList
                    columns={2}
                    items={[
                      { label: t("Plan", "الخطة"), value: billing.data.plan_name ?? "–" },
                      { label: t("Subscription status", "حالة الاشتراك"), value: subStatus[billing.data.status] },
                      { label: t("Cycle", "دورة الفوترة"), value: cycle[billing.data.billing_cycle] },
                      {
                        label: t("Period ends", "نهاية الفترة"),
                        value: formatDate(billing.data.current_period_end, locale),
                      },
                      {
                        label: settingsCopy("trialEnds"),
                        value:
                          billing.data.trial_ends_at === undefined
                            ? planCopy("unavailable")
                            : formatDate(billing.data.trial_ends_at, locale),
                      },
                      {
                        label: planCopy("graceEnds"),
                        value:
                          billing.data.grace_ends_at === undefined
                            ? planCopy("unavailable")
                            : formatDate(billing.data.grace_ends_at, locale),
                      },
                      {
                        label: t("Active Full seats", "المقاعد الكاملة النشطة"),
                        value: number.format(billing.data.active_full_seats),
                      },
                      {
                        label: t("Effective Full limit", "الحد الفعلي للمقاعد الكاملة"),
                        value:
                          billing.data.effective_full_seat_limit === null
                            ? t("Not configured", "غير مضبوط")
                            : number.format(billing.data.effective_full_seat_limit),
                      },
                    ]}
                  />
                  <StorageQuotaDetails
                    storage={billingStorageQuota(billing.data.storage_used_bytes, billing.data.storage_limit_mb)}
                    locale={locale}
                  />
                  <WorkspaceBillingSummary
                    raw={billing.data.invoices}
                    today={reminderDate(new Date())}
                    locale={locale}
                    limited
                  />
                  <WorkspaceBillingReminders
                    raw={billing.data.invoices}
                    today={reminderDate(new Date())}
                    locale={locale}
                    limited
                  />
                  {billing.data.invoices.length ? (
                    <ul className="mt-4 divide-y divide-border">
                      {billing.data.invoices.map((invoice) => (
                        <li className="grid gap-1 py-3 text-sm sm:grid-cols-3" key={invoice.invoice_number}>
                          <span>
                            <bdi>{invoice.invoice_number}</bdi> · {billStatus[invoice.status]}
                          </span>
                          <span>
                            {t("Due", "الاستحقاق")}: {formatDate(invoice.due_date, locale)}
                          </span>
                          <span>
                            {t("Balance", "الرصيد")}: {formatCurrency(invoice.balance_due, invoice.currency, locale)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <EmptyState title={t("No issued invoices", "لا توجد فواتير صادرة")} />
                  )}
                  <WorkspaceSubscriptionHistory
                    raw={history?.error ? null : history?.data}
                    page={historyPage.page}
                    baseHref={"/restricted?workspace=" + workspace.organization_id}
                    locale={locale}
                    timezone="UTC"
                    currentOnly
                  />
                  <RestrictedPaymentAcknowledgments
                    organization={workspace.organization_id}
                    subscription={workspace.subscription_id}
                    locale={locale}
                  />
                </CardBody>
              ) : (
                <ErrorState title={invalid} />
              )}
            </Card>
          ) : (
            <Card>
              <CardHeader
                title={t("Assigned tasks", "المهام المسندة")}
                description={t(
                  "Only your tasks are shown. Dates and status are available; related CRM records are not.",
                  "تظهر مهامك فقط. التواريخ والحالة متاحة دون سجلات CRM المرتبطة.",
                )}
              />
              {tasks?.success ? (
                tasks.data.length ? (
                  <ul className="divide-y divide-border">
                    {tasks.data.map((task) => (
                      <li className="flex flex-wrap items-center justify-between gap-3 p-4" key={task.id}>
                        <div className="space-y-1 text-sm">
                          <p>
                            {t("Assigned task", "مهمة مسندة")} · <bdi>{task.id.slice(0, 8)}</bdi>
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <Badge
                              tone={
                                task.status === "completed" ? "green" : task.status === "in_progress" ? "blue" : "slate"
                              }
                            >
                              {taskStatus[task.status]}
                            </Badge>
                            <Badge
                              tone={task.priority === "urgent" ? "red" : task.priority === "high" ? "amber" : "slate"}
                            >
                              {priority[task.priority]}
                            </Badge>
                          </div>
                          <p className="text-muted">
                            {t("Due", "الاستحقاق")}: {formatDate(task.due_at, locale)}
                          </p>
                        </div>
                        {showPrivateComments ? (
                          <Link
                            href={`/restricted/comments?workspace=${workspace.organization_id}&task=${task.id}`}
                            className={buttonClass("outline", "sm")}
                          >
                            {tComments("title")}
                          </Link>
                        ) : null}
                        {workspace.can_update_tasks && task.status !== "completed" ? (
                          <TaskControls
                            org={workspace.organization_id}
                            task={task.id}
                            status={task.status}
                            locale={locale}
                          />
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState title={t("No assigned tasks", "لا توجد مهام مسندة")} />
                )
              ) : (
                <ErrorState title={invalid} />
              )}
            </Card>
          )}
        </>
      )}
    </PublicFrame>
  );
}
