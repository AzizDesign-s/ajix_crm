import { getTranslations } from "next-intl/server";
import { AdminListPagination, AdminListToolbar, AdminRowAction } from "@/components/platform/admin-list-controls";
import { OptimusTable } from "@/components/platform/optimus-table";
import { StatusBadge } from "@/components/ui/badge";
import { Button, buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert, EmptyState, ErrorState } from "@/components/ui/feedback";
import { Sheet } from "@/components/ui/overlay";
import { LinkTabs, PageHeader } from "@/components/ui/page-header";
import { OptimusListMetrics } from "@/features/platform/optimus-commercial-ui";
import { SupportAccessRequestForm } from "@/features/platform/components";
import { RevokeGrantButton, TicketControls } from "@/features/support/components";
import { deskCopy } from "@/features/support/desk-copy";
import {
  activeSupportStates,
  grantStates,
  isSupportId,
  parseDeskList,
  supportCategories,
  supportPriorities,
  supportTicketStates,
  type SupportPriority,
  type SupportStatus,
} from "@/features/support/desk-model";
import {
  responseEscalationCopy,
  responsePolicyCopy,
  responseQueueBoundary,
  responseQueueFilter,
  supportResponseTargetState,
  type ResponseEscalation,
} from "@/features/support/response-policy";
import { SupportResponsePolicyForm } from "@/features/support/response-policy-form";
import { supportLayoutCopy } from "@/features/support/support-layout-copy";
import { ticketAgeLabel } from "@/features/support/ticket-age";
import { TicketCustomerCard } from "@/features/support/ticket-customer-card";
import { organizationIdsByName } from "@/features/platform/customer-state";
import { TicketThread } from "@/features/support/ticket-thread";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { go } from "@/lib/auth/redirect";
import { buildQueryString, escapeSearch, first, type SearchParams } from "@/lib/list-params";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";

const path = "/admin/support";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("supportDesk") };
}

export default async function SupportDeskPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const access = await requirePlatform("support.read");
  const canManage = canPlatform(access, "support.manage");
  const canRequest = canPlatform(access, "support.access_customer_data");
  const [t, tn, tc, ts, tp] = await Promise.all([
    getTranslations("support"),
    getTranslations("nav"),
    getTranslations("common"),
    getTranslations("settings"),
    getTranslations("priority"),
  ]);
  const copy = deskCopy(locale);
  const ui = supportLayoutCopy(locale);
  const targetCopy = responsePolicyCopy(locale);
  const escalationCopy = responseEscalationCopy(locale);
  // This authenticated server route takes one timestamp for the whole response.
  // eslint-disable-next-line react-hooks/purity
  const snapshot = Date.now();
  const ageLabel = locale === "ar" ? "العمر منذ الإنشاء" : "Age since creation";
  const ageHelp =
    locale === "ar"
      ? "يُحسب العمر منذ إنشاء التذكرة عند تحميل الصفحة، ولا يقيس زمن الاستجابة أو الالتزام باتفاقية مستوى الخدمة."
      : "Age is measured from ticket creation when the page loads. It does not indicate response time or an SLA breach.";
  const sp = await searchParams;
  const ticketId = first(sp.ticket);
  const tab = first(sp.tab) === "access" ? "access" : "tickets";
  const supabase = await createClient();
  const header = <PageHeader title={tn("supportDesk")} description={ui.description} />;
  const goBack = (href: string, label = copy.back) => (
    <Link href={href} className={buttonClass("outline")}>
      {label}
    </Link>
  );
  const error = (href: string) => (
    <ErrorState title={copy.loadError} body={copy.loadHelp} action={goBack(href, copy.retry)} />
  );
  const priorityLabel = (p: string) => tp(p === "normal" ? "medium" : (p as "low"));
  const statusLabel = (s: string) => t(`statuses.${s}` as "statuses.open");
  const orgName = (relation: unknown) => (relation as { name?: string } | null)?.name ?? copy.noOrganization;

  if (ticketId !== undefined) {
    const backHref = path + buildQueryString(sp, { ticket: null, messages: null });
    if (!isSupportId(ticketId))
      return (
        <>
          {header}
          <Card>
            <EmptyState title={copy.ticketMissing} body={copy.ticketMissingHelp} action={goBack(backHref)} />
          </Card>
        </>
      );
    const { data: ticket, error: ticketError } = await supabase
      .from("support_tickets")
      .select(
        "id, ticket_number, organization_id, status, priority, assigned_to, resolution, created_at, updated_at, subject, organizations(name)",
      )
      .eq("id", ticketId)
      .maybeSingle();
    if (ticketError)
      return (
        <>
          {header}
          <Card>{error(backHref)}</Card>
        </>
      );
    if (!ticket)
      return (
        <>
          {header}
          <Card>
            <EmptyState title={copy.ticketMissing} body={copy.ticketMissingHelp} action={goBack(backHref)} />
          </Card>
        </>
      );
    const [staff, modules] = await Promise.all([
      canManage
        ? supabase.from("platform_users").select("user_id").eq("status", "active")
        : Promise.resolve({ data: [], error: null }),
      canRequest && ticket.organization_id && ticket.status !== "closed"
        ? supabase
            .from("modules")
            .select("key, name, name_ar")
            .neq("category", "system")
            .eq("is_available", true)
            .order("sort_order")
        : Promise.resolve({ data: [], error: null }),
    ]);
    const staffIds = (staff.data ?? []).map((member) => member.user_id);
    const profiles = staffIds.length
      ? await supabase.from("profiles").select("id, full_name").in("id", staffIds)
      : { data: [], error: null };
    const detailActions =
      canManage || (canRequest && ticket.organization_id && ticket.status !== "closed") ? (
        <div className="flex flex-wrap gap-2">
          {canManage ? (
            <Sheet
              title={ui.manage}
              description={ticket.ticket_number}
              trigger={<Button variant="outline">{ui.manage}</Button>}
            >
              <TicketControls
                key={ticket.id + ":" + ticket.updated_at}
                ticketId={ticket.id}
                status={ticket.status as SupportStatus}
                priority={ticket.priority as SupportPriority}
                assignedTo={ticket.assigned_to}
                resolution={ticket.resolution}
                staffError={Boolean(staff.error ?? profiles.error)}
                staff={(profiles.data ?? []).map((profile) => ({
                  value: profile.id,
                  label: profile.full_name ?? copy.author,
                }))}
              />
            </Sheet>
          ) : null}
          {canRequest && ticket.organization_id && ticket.status !== "closed" ? (
            <Sheet
              title={ui.access}
              description={ui.accessDescription}
              trigger={<Button variant="outline">{ui.access}</Button>}
            >
              <p className="mb-4 text-sm text-muted">{ts("supportAccessIntro")}</p>
              {modules.error ? (
                <Alert tone="warning">{copy.requestUnavailable}</Alert>
              ) : (
                <SupportAccessRequestForm
                  orgId={ticket.organization_id}
                  ticketId={ticket.id}
                  modules={[
                    { value: "settings", label: tn("settings") },
                    ...(modules.data ?? []).map((module) => ({
                      value: module.key,
                      label: locale === "ar" ? (module.name_ar ?? module.name) : module.name,
                    })),
                  ]}
                />
              )}
            </Sheet>
          ) : null}
        </div>
      ) : undefined;
    const timing = await supabase
      .from("support_tickets")
      .select("response_tracking_started_at, first_staff_public_reply_at")
      .eq("id", ticket.id)
      .maybeSingle();
    const firstReply = timing.data?.first_staff_public_reply_at;
    const responseValue =
      timing.error || !timing.data
        ? locale === "ar"
          ? "غير متاح"
          : "Unavailable"
        : !timing.data.response_tracking_started_at
          ? locale === "ar"
            ? "غير متابع لهذه التذكرة"
            : "Not tracked for this ticket"
          : firstReply
            ? ticketAgeLabel(ticket.created_at, Date.parse(firstReply), locale)
            : locale === "ar"
              ? "لم يُسجّل رد عام من فريق الدعم بعد"
              : "No public staff reply recorded yet";
    const dueResult = await supabase
      .from("support_tickets")
      .select("first_response_due_at")
      .eq("id", ticket.id)
      .maybeSingle();
    const due = dueResult.data?.first_response_due_at ?? null;
    const targetState = supportResponseTargetState(
      due,
      firstReply ?? null,
      snapshot,
      ticket.status === "closed" || ticket.status === "resolved",
    );
    const { data: escalationRows } = await supabase.rpc("platform_support_response_escalations", {
      p_tickets: [ticket.id],
    });
    const escalation = (escalationRows as ResponseEscalation[] | null)?.[0];
    const messageLimit = Math.min(250, Math.max(50, Number.parseInt(first(sp.messages) ?? "50", 10) || 50));
    return (
      <>
        <PageHeader
          title={ticket.subject}
          description={ticket.ticket_number + " · " + orgName(ticket.organizations)}
          breadcrumbs={[{ label: tn("supportDesk"), href: backHref }, { label: ticket.ticket_number }]}
          actions={
            <div className="flex flex-wrap gap-2">
              {goBack(backHref)}
              {detailActions}
            </div>
          }
        />
        {ticket.organization_id ? (
          <TicketCustomerCard organization={ticket.organization_id} access={access} locale={locale} />
        ) : null}
        <div className="mb-4 rounded-xl border border-border bg-surface px-3 py-3 sm:px-4">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm md:grid-cols-4">
            <div className="min-w-0">
              <dt className="text-xs text-muted">{ageLabel}</dt>
              <dd className="mt-1 font-medium">{ticketAgeLabel(ticket.created_at, snapshot, locale)}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-muted">
                {locale === "ar" ? "أول رد عام من فريق الدعم" : "First public staff reply"}
              </dt>
              <dd className="mt-1 font-medium">{responseValue}</dd>
              {firstReply ? (
                <dd className="mt-0.5 text-xs text-muted">
                  <time dateTime={firstReply}>{formatDateTime(firstReply, locale)}</time>
                </dd>
              ) : null}
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-muted">{targetCopy.title}</dt>
              <dd className="mt-1 font-medium">
                {dueResult.error || timing.error ? targetCopy.unavailable : targetCopy[targetState]}
              </dd>
              {due ? (
                <dd className="mt-0.5 text-xs text-muted">
                  {targetCopy.due}: <time dateTime={due}>{formatDateTime(due, locale)}</time>
                </dd>
              ) : null}
            </div>
            {escalation ? (
              <div className="min-w-0">
                <dt className="text-xs text-muted">
                  {escalation.active ? escalationCopy.active : escalationCopy.historical}
                </dt>
                <dd className="mt-1 font-medium">
                  <time dateTime={escalation.marked_at}>{formatDateTime(escalation.marked_at, locale)}</time>
                </dd>
              </div>
            ) : null}
          </dl>
          <p className="mt-3 text-xs text-muted">{ageHelp}</p>
        </div>
        <TicketThread
          ticketId={ticketId}
          locale={locale}
          staffView
          canReply={canManage}
          messageLimit={messageLimit}
          backHref={backHref}
          threadParams={sp}
        />
      </>
    );
  }

  const tabs = (
    <LinkTabs
      active={tab}
      tabs={[
        { key: "tickets", label: ui.queue, href: path },
        { key: "access", label: ts("supportAccess"), href: path + "?tab=access" },
      ]}
    />
  );
  const list = parseDeskList(sp);
  if (tab === "access") {
    const now = new Date().toISOString();
    let query = supabase
      .from("support_access_grants")
      .select(
        "id, organization_id, ticket_id, requested_by, reason, module_scope, duration_hours, status, expires_at, created_at, organizations(name)",
        { count: "exact" },
      )
      .order("created_at", { ascending: false })
      .order("id")
      .range(list.from, list.to);
    if (list.grantStatus === "expired")
      query = query.or("status.eq.expired,and(status.eq.approved,expires_at.lte." + now + ")");
    else if (list.grantStatus === "approved") query = query.eq("status", "approved").gt("expires_at", now);
    else if (list.grantStatus) query = query.eq("status", list.grantStatus);
    if (list.q) query = query.ilike("reason", "%" + escapeSearch(list.q) + "%");
    const [{ data: grants, count, error: grantError }, { data: modules }] = await Promise.all([
      query,
      supabase.from("modules").select("key, name, name_ar"),
    ]);
    const moduleLabels = new Map(
      (modules ?? []).map((module) => [module.key, locale === "ar" ? (module.name_ar ?? module.name) : module.name]),
    );
    const toolbar = (
      <AdminListToolbar
        key={tab}
        resultCount={grantError ? undefined : (count ?? 0)}
        filters={[
          {
            key: "grant_status",
            label: copy.statusLabel,
            options: grantStates.map((value) => ({ value, label: copy.grants[value] })),
          },
        ]}
      />
    );
    return (
      <>
        {header}
        {tabs}
        {grantError ? (
          <Card>
            {toolbar}
            {error(path + "?tab=access")}
          </Card>
        ) : (
          <OptimusTable
            id="support-access"
            labels={{ columns: ui.columns, reset: ui.reset, empty: copy.noGrants }}
            columns={[
              { key: "organization", label: ui.organization, required: true },
              { key: "scope", label: copy.scope },
              { key: "dates", label: ui.date },
              { key: "status", label: copy.statusLabel },
              { key: "actions", label: ui.action, required: true },
            ]}
            rows={(grants ?? []).map((grant) => {
              const status =
                grant.status === "approved" && grant.expires_at && grant.expires_at <= now
                  ? "expired"
                  : (grant.status as (typeof grantStates)[number]);
              const canRevoke =
                (status === "approved" || status === "pending") && (canManage || grant.requested_by === access.userId);
              return {
                key: grant.id,
                cells: {
                  organization: (
                    <div className="max-w-sm whitespace-normal">
                      <p className="font-medium">{orgName(grant.organizations)}</p>
                      <p dir="auto" className="mt-1 text-xs break-words text-muted">
                        {grant.reason}
                      </p>
                    </div>
                  ),
                  scope: (
                    <div className="max-w-xs whitespace-normal">
                      {(grant.module_scope ?? []).map((key: string) => moduleLabels.get(key) ?? key).join(", ") || "—"}
                      <p className="mt-1 text-xs text-muted">
                        {t("durationHours")}: {grant.duration_hours}
                      </p>
                    </div>
                  ),
                  dates: (
                    <div className="space-y-1 text-xs">
                      <p>
                        {copy.requested}: {formatDateTime(grant.created_at, locale)}
                      </p>
                      {grant.expires_at ? (
                        <p>
                          {copy.expires}: {formatDateTime(grant.expires_at, locale)}
                        </p>
                      ) : null}
                    </div>
                  ),
                  status: <StatusBadge status={status} label={copy.grants[status] ?? status} />,
                  actions: (
                    <div className="flex flex-wrap gap-2">
                      {grant.ticket_id ? (
                        <AdminRowAction
                          href={path + buildQueryString(sp, { ticket: grant.ticket_id, messages: null })}
                          label={ui.open}
                          iconOnly
                        />
                      ) : null}
                      {canRevoke ? <RevokeGrantButton id={grant.id} /> : null}
                    </div>
                  ),
                },
              };
            })}
            toolbar={toolbar}
            footer={
              (count ?? 0) > 0 ? (
                <AdminListPagination page={list.page} pageSize={list.pageSize} total={count ?? 0} />
              ) : list.grantStatus || list.q || list.page > 1 ? (
                <div className="p-3">{goBack(path + "?tab=access", copy.clear)}</div>
              ) : undefined
            }
          />
        )}
      </>
    );
  }

  const policy = canManage ? await supabase.rpc("support_response_policy_read") : null;
  const responseFilter = responseQueueFilter(first(sp.response));
  const targetMinutes = policy?.data?.target_minutes as number | null | undefined;
  const byQueue = list.sort === "queue_rank";
  let query = supabase
    .from("support_tickets")
    .select("id, ticket_number, subject, category, priority, status, created_at, updated_at, organizations(name)", {
      count: "exact",
    });
  // Waiting for AJIX first, then the most urgent, then the longest wait.
  if (byQueue) query = query.order("queue_rank").order("updated_at");
  else query = query.order(list.sort, { ascending: list.direction === "asc" });
  query = query.order("id").range(list.from, list.to);
  if (list.status === "active") query = query.in("status", activeSupportStates);
  else if (list.status !== "all") query = query.eq("status", list.status);
  if (list.priority) query = query.eq("priority", list.priority);
  if (list.category) query = query.eq("category", list.category);
  if (responseFilter) {
    query = query.not("first_response_due_at", "is", null);
    if (responseFilter === "answered") query = query.not("first_staff_public_reply_at", "is", null);
    else {
      const asOf = responseQueueBoundary(snapshot);
      query = query.is("first_staff_public_reply_at", null).in("status", activeSupportStates);
      query =
        responseFilter === "due" ? query.gte("first_response_due_at", asOf) : query.lt("first_response_due_at", asOf);
    }
  }
  if (list.q) {
    const term = escapeSearch(list.q);
    const customers = canPlatform(access, "organizations.read") ? await organizationIdsByName(supabase, term) : [];
    query = query.or(
      "ticket_number.ilike.%" +
        term +
        "%,subject.ilike.%" +
        term +
        "%" +
        (customers.length ? ",organization_id.in.(" + customers.join(",") + ")" : ""),
    );
  }
  const overviewCount = () => supabase.from("support_tickets").select("id", { count: "exact", head: true });
  const [{ data: tickets, count, error: ticketError }, totalTickets, activeTickets, resolvedTickets] =
    await Promise.all([
      query,
      overviewCount(),
      overviewCount().in("status", [...activeSupportStates]),
      overviewCount().eq("status", "resolved"),
    ]);
  // A database without the queue order still opens, sorted by the latest update.
  if (byQueue && ticketError?.code === "42703") return go(path + buildQueryString(sp, { sort: "updated_at" }));
  const escalationRows = tickets?.length
    ? (await supabase.rpc("platform_support_response_escalations", { p_tickets: tickets.map((ticket) => ticket.id) }))
        .data
    : [];
  const escalated = new Set(
    (escalationRows as ResponseEscalation[] | null)?.filter((entry) => entry.active).map((entry) => entry.ticket_id),
  );
  const queueLabel = locale === "ar" ? "الأكثر إلحاحاً أولاً" : "Most urgent first";
  const filtered = list.status !== "active" || Boolean(list.priority || list.category || list.q || responseFilter);
  const toolbar = (
    <AdminListToolbar
      searchPlaceholder={copy.search}
      sort={{
        label: byQueue
          ? queueLabel
          : list.sort === "created_at"
            ? list.direction === "asc"
              ? locale === "ar"
                ? "الأقدم أولاً"
                : "Oldest ticket"
              : locale === "ar"
                ? "الأحدث أولاً"
                : "Newest ticket"
            : ui.recent,
        options: [
          { label: queueLabel, href: path + buildQueryString(sp, { sort: null, dir: null, page: null }) },
          { label: ui.recent, href: path + buildQueryString(sp, { sort: "updated_at", dir: "desc", page: null }) },
          {
            label: locale === "ar" ? "الأحدث أولاً" : "Newest ticket",
            href: path + buildQueryString(sp, { sort: "created_at", dir: "desc", page: null }),
          },
          {
            label: locale === "ar" ? "الأقدم أولاً" : "Oldest ticket",
            href: path + buildQueryString(sp, { sort: "created_at", dir: "asc", page: null }),
          },
        ],
      }}
      resultCount={ticketError ? undefined : (count ?? 0)}
      key={tab}
      filters={[
        {
          key: "response",
          label: locale === "ar" ? "هدف الرد الأول" : "First-response target",
          options: [
            { value: "due", label: locale === "ar" ? "بانتظار الرد ضمن المهلة" : "Awaiting reply, within target" },
            { value: "overdue", label: locale === "ar" ? "بانتظار الرد بعد المهلة" : "Awaiting reply, overdue" },
            { value: "answered", label: locale === "ar" ? "تم الرد (مع هدف)" : "Answered (with target)" },
          ],
        },
        {
          key: "status",
          label: tc("status"),
          emptyLabel: copy.active,
          options: [
            { value: "all", label: copy.all },
            ...supportTicketStates.map((value) => ({ value, label: statusLabel(value) })),
          ],
        },
        {
          key: "priority",
          label: tc("priority"),
          options: supportPriorities.map((value) => ({ value, label: priorityLabel(value) })),
        },
        {
          key: "category",
          label: t("category"),
          options: supportCategories.map((value) => ({ value, label: t(`categories.${value}`) })),
        },
      ]}
    >
      {canManage ? (
        <SupportResponsePolicyForm
          key={String(targetMinutes)}
          minutes={targetMinutes ?? null}
          unavailable={targetMinutes === undefined || Boolean(policy?.error)}
        />
      ) : null}
    </AdminListToolbar>
  );
  return (
    <>
      {header}
      {tabs}
      <div className="flex min-w-0 flex-col gap-4">
        <div className="order-2 sm:order-1">
          <OptimusListMetrics
            locale={locale}
            items={[
              {
                label: locale === "ar" ? "إجمالي التذاكر" : "Total tickets",
                href: path + "?status=all",
                value: totalTickets.error ? null : totalTickets.count,
              },
              { label: copy.active, color: 1, href: path, value: activeTickets.error ? null : activeTickets.count },
              {
                label: statusLabel("resolved"),
                color: 3,
                href: path + "?status=resolved",
                value: resolvedTickets.error ? null : resolvedTickets.count,
              },
            ]}
          />
        </div>
        <div className="order-1 min-w-0 sm:order-2">
          {ticketError ? (
            <Card>
              {toolbar}
              {error(path + buildQueryString(sp, {}))}
            </Card>
          ) : (
            <OptimusTable
              id="support-tickets"
              allowExport={canManage}
              labels={{ columns: ui.columns, reset: ui.reset, empty: filtered ? copy.noMatches : copy.noTickets }}
              columns={[
                { key: "subject", label: ui.subject, required: true },
                { key: "organization", label: ui.organization },
                { key: "category", label: t("category") },
                { key: "priority", label: tc("priority") },
                { key: "status", label: tc("status") },
                {
                  key: "age",
                  label: ageLabel,
                  heading: (
                    <Link
                      href={
                        path +
                        buildQueryString(sp, {
                          sort: "created_at",
                          dir: list.sort === "created_at" && list.direction === "asc" ? "desc" : "asc",
                          page: 1,
                        })
                      }
                      className="inline-flex min-h-8 items-center gap-1 hover:underline"
                      title={ageHelp}
                    >
                      {ageLabel}
                      {list.sort === "created_at" ? (
                        <span aria-hidden>{list.direction === "asc" ? "↓" : "↑"}</span>
                      ) : null}
                    </Link>
                  ),
                },
                {
                  key: "updated",
                  label: ui.updated,
                  heading: (
                    <Link
                      href={
                        path +
                        buildQueryString(sp, {
                          sort: "updated_at",
                          dir: list.sort === "updated_at" && list.direction === "desc" ? "asc" : "desc",
                          page: "1",
                        })
                      }
                      className="inline-flex min-h-8 items-center gap-1 hover:underline"
                      title={list.sort === "updated_at" && list.direction === "desc" ? ui.leastRecent : ui.recent}
                    >
                      {ui.updated}
                      {list.sort === "updated_at" ? (
                        <span aria-hidden>{list.direction === "asc" ? "↑" : "↓"}</span>
                      ) : null}
                    </Link>
                  ),
                },
                { key: "actions", label: ui.action, required: true },
              ]}
              rows={(tickets ?? []).map((ticket) => {
                const href = path + buildQueryString(sp, { ticket: ticket.id, messages: null });
                return {
                  key: ticket.id,
                  cells: {
                    subject: (
                      <div className="max-w-sm whitespace-normal">
                        <Link href={href} className="font-medium break-words hover:underline">
                          {ticket.subject}
                        </Link>
                        <p className="mt-1 text-xs text-muted">{ticket.ticket_number}</p>
                        {escalated.has(ticket.id) ? (
                          <p className="mt-1 text-xs text-warning">{escalationCopy.active}</p>
                        ) : null}
                      </div>
                    ),
                    organization: <span className="whitespace-normal">{orgName(ticket.organizations)}</span>,
                    category: t(`categories.${ticket.category}` as "categories.general"),
                    priority: <StatusBadge status={ticket.priority} label={priorityLabel(ticket.priority)} />,
                    status: (
                      <StatusBadge
                        status={
                          ticket.status === "resolved" || ticket.status === "closed"
                            ? "completed"
                            : ticket.status === "waiting_on_customer"
                              ? "pending"
                              : "active"
                        }
                        label={statusLabel(ticket.status)}
                      />
                    ),
                    age: ticketAgeLabel(ticket.created_at, snapshot, locale),
                    updated: formatDateTime(ticket.updated_at, locale),
                    actions: <AdminRowAction href={href} label={ui.open} iconOnly />,
                  },
                };
              })}
              toolbar={toolbar}
              footer={
                (count ?? 0) > 0 ? (
                  <AdminListPagination page={list.page} pageSize={list.pageSize} total={count ?? 0} />
                ) : (
                  <div className="p-3">
                    {filtered || list.page > 1 ? goBack(path, copy.clear) : goBack(path + "?status=all", copy.all)}
                  </div>
                )
              }
            />
          )}
        </div>
      </div>
    </>
  );
}
