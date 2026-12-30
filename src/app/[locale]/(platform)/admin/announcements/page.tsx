import { PageHeader } from "@/components/ui/page-header";
import { ArrowLeft, Megaphone, Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { OptimusTable } from "@/components/platform/optimus-table";
import { OptimusListMetrics } from "@/features/platform/optimus-commercial-ui";
import {
  OptimusCreateFrame,
  OptimusCreateSummary,
  optimusCreateButtonClass,
} from "@/components/platform/optimus-create-form";
import { operationsStructureCopy } from "@/features/platform/operations-structure-copy";
import { RecordForm } from "@/components/forms/record-form";
import { AdminListPagination, AdminListToolbar, AdminRowAction } from "@/components/platform/admin-list-controls";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert, ErrorState } from "@/components/ui/feedback";
import { saveAnnouncementDraft } from "@/features/platform/announcement-actions";
import { announcementCopy } from "@/features/platform/announcement-copy";
import { AnnouncementMenu } from "@/features/platform/announcement-menu";
import {
  announcementKinds,
  announcementPublicationTiming,
  announcementStates,
  announcementStatus,
} from "@/features/platform/announcement-model";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { buildQueryString, escapeSearch, first, parseListParams, type SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, formatNumber } from "@/lib/utils";

const path = "/admin/announcements";
type JoinedOrg = { name: string } | null;
const announcementFormValues = (row: Record<string, unknown>) =>
  Object.fromEntries(
    ["title", "body", "title_ar", "body_ar", "kind", "audience", "organization_id", "starts_at", "ends_at"].map(
      (key) => [key, row[key]],
    ),
  );

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("announcements") };
}

export default async function AnnouncementsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const access = await requirePlatform("announcements.manage");
  const t = await getTranslations("admin"),
    tn = await getTranslations("nav"),
    tc = await getTranslations("common");
  const c = announcementCopy(locale);
  const sp = await searchParams;
  const ui = operationsStructureCopy(locale);
  const listHref = path + buildQueryString(sp, { new: null, edit: null });
  const lp = parseListParams(sp, { sortable: ["created_at"], defaultSort: "created_at", filters: ["kind", "state"] });
  const kind = announcementKinds.find((k) => k === lp.filters.kind);
  const state = announcementStates.find((s) => s === lp.filters.state);
  const requested = first(sp.edit);
  const composing = Boolean(requested) || first(sp.new) === "1";
  const editing = requested && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(requested) ? requested : undefined;
  const db = await createClient();
  const editor = editing
    ? db.from("platform_announcements").select("*").eq("id", editing).eq("is_published", false).maybeSingle()
    : null;
  const now = new Date();
  let q = db
    .from("platform_announcements")
    .select("id,title,body,kind,audience,is_published,starts_at,ends_at,organizations(name)", { count: "exact" });
  if (lp.q) q = q.ilike("title", "%" + escapeSearch(lp.q) + "%");
  if (kind) q = q.eq("kind", kind);
  if (state === "draft") q = q.eq("is_published", false);
  else if (state) {
    q = q.eq("is_published", true);
    if (state === "ended") q = q.lte("ends_at", now.toISOString());
    else {
      q = q.or("ends_at.is.null,ends_at.gt." + now.toISOString());
      q = state === "live" ? q.lte("starts_at", now.toISOString()) : q.gt("starts_at", now.toISOString());
    }
  }
  const countNotices = () => db.from("platform_announcements").select("id", { count: "exact", head: true });
  const [notices, orgs, draft, allCount, draftCount, liveCount] = await Promise.all([
    composing
      ? { data: [], count: 0, error: null }
      : q
          .order("created_at", { ascending: lp.direction === "asc" })
          .order("id")
          .range(lp.from, lp.to),
    composing ? db.from("organizations").select("id,name").order("name").limit(1000) : { data: [], error: null },
    editor,
    composing ? null : countNotices(),
    composing ? null : countNotices().eq("is_published", false),
    composing
      ? null
      : countNotices()
          .eq("is_published", true)
          .lte("starts_at", now.toISOString())
          .or("ends_at.is.null,ends_at.gt." + now.toISOString()),
  ]);
  const editingDraft = draft?.data;
  const orgOptions = (orgs.data ?? []).map((o) => ({ value: o.id, label: o.name }));
  async function save(values: Record<string, unknown>) {
    "use server";
    return saveAnnouncementDraft(values, editing, locale);
  }
  if (composing) {
    const editorTitle = requested ? c.edit : t("announcementNew");
    const back = (
      <Link href={listHref} className={optimusCreateButtonClass("secondary")}>
        <ArrowLeft aria-hidden="true" className="rtl:rotate-180" />
        {locale === "ar" ? "العودة إلى الإعلانات" : "Back to announcements"}
      </Link>
    );
    const setupNotice = orgs.error ? (
      <Alert tone="warning">{c.orgFailed}</Alert>
    ) : !orgOptions.length ? (
      <Alert tone="info">{c.noOrgs}</Alert>
    ) : null;
    const summary = (
      <OptimusCreateSummary
        title={locale === "ar" ? "ملخص المسودة" : "Draft summary"}
        items={[
          { label: tc("status"), value: c.draft },
          { label: locale === "ar" ? "التسليم" : "Delivery", value: c.inAppOnly },
        ]}
      />
    );
    if (requested && !editingDraft)
      return (
        <OptimusCreateFrame title={editorTitle} description={c.help} actions={back}>
          <Card>
            <ErrorState title={c.failed} action={back} />
          </Card>
        </OptimusCreateFrame>
      );
    return (
      <RecordForm
        key={editing ?? "new"}
        platformLayout={{
          title: editorTitle,
          buddy: !editing,
          description: c.help,
          actions: back,
          aside: summary,
          icon: <Megaphone aria-hidden="true" />,
        }}
        footer={setupNotice}
        schema="announcement"
        sections={[
          {
            title: locale === "ar" ? "تفاصيل الإعلان" : "Announcement details",
            fields: [
              { name: "title", label: c.title, required: true, span: 2 },
              { name: "body", label: c.body, type: "textarea", required: true, span: 2 },
              { name: "title_ar", label: c.titleAr, hint: c.arabicHint, span: 2 },
              { name: "body_ar", label: c.bodyAr, type: "textarea", span: 2 },
              {
                name: "kind",
                label: t("kind"),
                type: "select",
                required: true,
                options: announcementKinds.map((k) => ({ value: k, label: c[k] })),
              },
              {
                name: "audience",
                label: t("audience"),
                type: "select",
                required: true,
                options: [
                  { value: "global", label: c.audienceAll },
                  { value: "organization", label: t("organization"), disabled: !orgOptions.length },
                ],
              },
              {
                name: "organization_id",
                label: t("organization"),
                type: "select",
                options: orgOptions,
                showWhen: { field: "audience", in: ["organization"] },
                span: 2,
              },
              { name: "starts_at", label: t("startsAt"), type: "datetime", hint: c.startsHint },
              { name: "ends_at", label: t("endsAt"), type: "datetime", hint: c.endsHint },
            ],
          },
        ]}
        defaultValues={editingDraft ? announcementFormValues(editingDraft) : { kind: "general", audience: "global" }}
        action={save}
        redirectTo={listHref}
        cancelHref={listHref}
        submitLabel={c.saveDraft}
      />
    );
  }
  const showCount = (value: typeof allCount) =>
    value && !value.error && value.count !== null ? formatNumber(value.count, locale) : null;
  const filters = (
    <AdminListToolbar
      searchPlaceholder={c.title}
      resultCount={notices.error ? undefined : (notices.count ?? 0)}
      sort={{
        label:
          lp.direction === "asc"
            ? locale === "ar"
              ? "الأقدم أولاً"
              : "Oldest announcement"
            : locale === "ar"
              ? "الأحدث أولاً"
              : "Newest announcement",
        options: [
          {
            label: locale === "ar" ? "الأحدث أولاً" : "Newest announcement",
            href: path + buildQueryString(sp, { sort: null, dir: null, page: null }),
          },
          {
            label: locale === "ar" ? "الأقدم أولاً" : "Oldest announcement",
            href: path + buildQueryString(sp, { sort: "created_at", dir: "asc", page: null }),
          },
        ],
      }}
      filters={[
        { key: "kind", label: t("kind"), options: announcementKinds.map((value) => ({ value, label: c[value] })) },
        { key: "state", label: tc("status"), options: announcementStates.map((value) => ({ value, label: c[value] })) },
      ]}
    />
  );
  return (
    <>
      <PageHeader
        title={tn("announcements")}
        description={c.help}
        actions={
          <Link href={path + buildQueryString(sp, { new: "1", edit: null })} className={optimusCreateButtonClass()}>
            <Plus aria-hidden="true" />
            {t("announcementNew")}
          </Link>
        }
      />
      <OptimusListMetrics
        locale={locale}
        items={[
          { label: locale === "ar" ? "إجمالي الإعلانات" : "Total announcements", value: showCount(allCount) },
          {
            label: locale === "ar" ? "المسودات" : "Drafts",
            color: 1,
            href: path + "?state=draft",
            value: showCount(draftCount),
          },
          { label: c.live, color: 3, href: path + "?state=live", value: showCount(liveCount) },
        ]}
      />
      <div className="grid min-w-0 gap-4">
        {notices.error ? filters : null}
        {notices.error ? (
          <Card>
            <ErrorState
              title={c.failed}
              action={
                <a href={"/" + locale + path} className={buttonClass("outline")}>
                  {tc("retry")}
                </a>
              }
            />
          </Card>
        ) : null}
        {!notices.error ? (
          <OptimusTable
            id="announcements"
            allowExport
            sync={{ table: "announcements", account: access.userId }}
            toolbar={filters}
            columns={[
              { key: "title", label: c.title, required: true, className: "min-w-64" },
              { key: "status", label: tc("status") },
              { key: "kind", label: t("kind") },
              { key: "audience", label: t("audience") },
              { key: "schedule", label: ui.schedule, className: "min-w-44" },
              { key: "actions", label: ui.actions, required: true },
            ]}
            labels={{
              columns: ui.columns,
              reset: ui.reset,
              empty: lp.q || kind || state || lp.page > 1 ? c.noMatches : c.noRows,
            }}
            footer={
              (notices.count ?? 0) > 0 ? (
                <AdminListPagination page={lp.page} pageSize={lp.pageSize} total={notices.count ?? 0} />
              ) : undefined
            }
            rows={(notices.data ?? []).map((a) => {
              const s = announcementStatus(a, now.getTime());
              const k = announcementKinds.find((x) => x === a.kind) ?? "general";
              const audience =
                a.audience === "global"
                  ? c.audienceAll
                  : ((a.organizations as unknown as JoinedOrg)?.name ?? c.missingOrg);
              const schedule =
                t("startsAt") +
                ": " +
                formatDateTime(a.starts_at, locale) +
                (a.ends_at ? " · " + t("endsAt") + ": " + formatDateTime(a.ends_at, locale) : "");
              const expired = Boolean(a.ends_at && Date.parse(a.ends_at) <= now.getTime());
              return {
                key: a.id,
                cells: {
                  title: (
                    <>
                      <p className="font-semibold break-words">{a.title}</p>
                      <p className="mt-1 line-clamp-2 max-w-lg text-xs break-words text-muted">{a.body}</p>
                    </>
                  ),
                  status: (
                    <Badge
                      tone={s === "live" ? "green" : s === "scheduled" ? "blue" : s === "ended" ? "amber" : "slate"}
                    >
                      {c[s]}
                    </Badge>
                  ),
                  kind: <Badge>{c[k]}</Badge>,
                  audience,
                  schedule: (
                    <div className="space-y-1 text-xs text-muted">
                      <p>
                        {t("startsAt")}: {formatDateTime(a.starts_at, locale)}
                      </p>
                      {a.ends_at ? (
                        <p>
                          {t("endsAt")}: {formatDateTime(a.ends_at, locale)}
                        </p>
                      ) : null}
                      {expired ? <p>{c.expiredHelp}</p> : null}
                    </div>
                  ),
                  actions: (
                    <div className="flex items-center gap-1">
                      {!a.is_published ? (
                        <AdminRowAction
                          href={path + buildQueryString(sp, { edit: a.id, new: null })}
                          label={c.edit}
                          kind="edit"
                          iconOnly
                        />
                      ) : null}
                      <AnnouncementMenu
                        id={a.id}
                        title={a.title}
                        body={a.body}
                        published={a.is_published}
                        timing={announcementPublicationTiming(a, now.getTime())}
                        audience={audience}
                        schedule={schedule}
                      />
                    </div>
                  ),
                },
              };
            })}
          />
        ) : null}
      </div>
    </>
  );
}
