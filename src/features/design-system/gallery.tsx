"use client";

import { Building2, Mail, Moon, Plus, Search, Settings, Sun, Trash2, Users, WalletCards } from "lucide-react";
import { useTheme } from "next-themes";
import { useState, type ReactNode } from "react";
import { AreaChartView, BarChartView } from "@/components/charts";
import { Falcon } from "@/components/motion/falcon";
import { Avatar, AvatarGroup } from "@/components/ui/avatar";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, ChartCard, StatCard } from "@/components/ui/card";
import { Checkbox, Switch } from "@/components/ui/controls";
import { Alert, EmptyState, ErrorState, Skeleton } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { DateInput, Input, SearchInput, Textarea } from "@/components/ui/input";
import { Accordion, DropdownMenu, Modal, Popover, Sheet, Tabs, Tooltip } from "@/components/ui/overlay";
import { DescriptionList, LinkTabs, PageHeader, SectionHeader } from "@/components/ui/page-header";
import { Segment, SegmentedGroup } from "@/components/ui/segmented";
import { FilterSelect, Select } from "@/components/ui/select";
import { Link } from "@/i18n/navigation";

const colours: [group: string, arabic: string, names: string[]][] = [
  [
    "Surfaces",
    "الأسطح",
    ["background", "surface", "surface-muted", "surface-elevated", "surface-sunken", "topbar", "rail"],
  ],
  ["Text", "النص", ["foreground", "muted", "subtle", "primary", "primary-soft-foreground"]],
  ["Lines", "الحدود", ["border", "border-strong", "control-border", "field-border", "ring"]],
  ["Action", "الإجراء", ["action-fill", "action-fill-hover", "action-fill-foreground", "primary-soft", "danger-fill"]],
  [
    "Status",
    "الحالة",
    ["success", "success-soft", "warning", "warning-soft", "danger", "danger-soft", "info", "info-soft"],
  ],
  ["Charts", "المخططات", ["chart-1", "chart-2", "chart-3", "chart-4", "chart-5", "chart-6", "chart-neutral"]],
];
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"].map((month, i) => ({
  month,
  added: [3, 5, 4, 8, 7, 11][i] ?? 0,
}));

/** Every shared part in one place, with sample data only. */
export function DesignSystemGallery({ locale }: { locale: string }) {
  const ar = locale === "ar";
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const { resolvedTheme, setTheme } = useTheme();
  const [view, setView] = useState("list");
  const [on, setOn] = useState(true);
  const [checked, setChecked] = useState(true);
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState(false);
  const [sheet, setSheet] = useState(false);
  const part = (id: string, title: string, use: string, children: ReactNode) => (
    <section id={id} aria-labelledby={id + "-title"} className="scroll-mt-4 space-y-4 border-t border-border pt-6">
      <div>
        <h2 id={id + "-title"} className="text-section font-semibold">
          {title}
        </h2>
        <p className="mt-1 max-w-[70ch] text-sm text-muted">{use}</p>
      </div>
      {children}
    </section>
  );
  const parts = [
    ["colour", t("Colour", "الألوان")],
    ["type", t("Type", "الخطوط")],
    ["space", t("Spacing and shape", "المسافات والشكل")],
    ["buttons", t("Buttons", "الأزرار")],
    ["forms", t("Form fields", "حقول النماذج")],
    ["navigation", t("Navigation", "التنقل")],
    ["data", t("Data display", "عرض البيانات")],
    ["charts", t("Charts", "المخططات")],
    ["feedback", t("Feedback and states", "الرسائل والحالات")],
    ["overlays", t("Overlays", "النوافذ")],
    ["motion", t("Gradient and motion", "التدرجات والحركة")],
  ];
  return (
    <main id="main" className="mx-auto max-w-(--content-max) px-(--page-gutter) py-8">
      <PageHeader
        title={t("AJIX design system", "نظام تصميم AJIX")}
        description={t(
          "The shared parts every portal uses. Sample data only; this page is not part of the product.",
          "المكونات المشتركة التي تستخدمها جميع البوابات. بيانات تجريبية فقط، وهذه الصفحة ليست جزءًا من المنتج.",
        )}
        actions={
          <>
            <Link href="/design-system" locale={ar ? "en" : "ar"} className="px-2 text-sm font-medium text-primary">
              {ar ? "English" : "العربية"}
            </Link>
            <Button
              variant="outline"
              size="icon"
              aria-label={t("Switch theme", "تبديل المظهر")}
              onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
            >
              <Sun className="hidden dark:block" />
              <Moon className="dark:hidden" />
            </Button>
          </>
        }
      />
      <nav aria-label={t("Parts", "الأقسام")} className="mb-6 flex flex-wrap gap-x-4 gap-y-1 text-13">
        {parts.map(([id, label]) => (
          <a key={id} href={"#" + id} className="py-1 font-medium text-primary hover:underline">
            {label}
          </a>
        ))}
      </nav>
      <div className="space-y-10">
        {part(
          "colour",
          t("Colour", "الألوان"),
          t(
            "Use the name of the job, never a hex value. Gold fills mark the one main action; status colours always come with words.",
            "استخدم اسم الوظيفة وليس قيمة اللون. اللون الذهبي للإجراء الرئيسي الوحيد، وألوان الحالة ترافقها كلمات دائمًا.",
          ),
          <div className="grid gap-6 md:grid-cols-2">
            {colours.map(([group, arabic, names]) => (
              <div key={group}>
                <h3 className="mb-2 text-sm font-semibold">{t(group, arabic)}</h3>
                <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {names.map((name) => (
                    <li key={name} className="flex min-w-0 items-center gap-2 text-13">
                      <span
                        aria-hidden
                        className="size-8 shrink-0 rounded-md border border-border"
                        style={{ background: "var(--" + name + ")" }}
                      />
                      <bdi className="truncate font-mono text-xs">{name}</bdi>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>,
        )}
        {part(
          "type",
          t("Type", "الخطوط"),
          t(
            "Public Sans for Latin, IBM Plex Sans Arabic for Arabic. Sentence case, and nothing under 12px.",
            "خط Public Sans للاتينية وIBM Plex Sans Arabic للعربية، ولا يقل أي نص عن 12 بكسل.",
          ),
          <dl className="divide-y divide-border">
            {(
              [
                ["text-page", "28", "text-page font-semibold"],
                ["text-section", "20", "text-section font-semibold"],
                ["text-base", "16", "text-base font-semibold"],
                ["text-sm", "14", "text-sm"],
                ["text-13", "13", "text-13"],
                ["text-xs", "12", "text-xs"],
              ] as const
            ).map(([name, size, cls]) => (
              <div key={name} className="grid items-baseline gap-2 py-3 sm:grid-cols-[10rem_1fr]">
                <dt className="font-mono text-xs text-muted">
                  {name} · {size}px
                </dt>
                <dd className={cls}>
                  {t("Follow up with the customer before Thursday", "تابع مع العميل قبل يوم الخميس")}
                </dd>
              </div>
            ))}
          </dl>,
        )}
        {part(
          "space",
          t("Spacing and shape", "المسافات والشكل"),
          t(
            "Spacing steps by 4px. Small controls use a 6 to 8px corner and cards 12px; shadows are for things that float.",
            "تتدرج المسافات بمقدار 4 بكسل. زوايا عناصر التحكم من 6 إلى 8 بكسل والبطاقات 12 بكسل، والظل للعناصر العائمة فقط.",
          ),
          <div className="flex flex-wrap items-end gap-6">
            {[1, 2, 3, 4, 6, 8].map((n) => (
              <div key={n} className="text-center text-xs text-muted">
                <span aria-hidden className="mb-1 block bg-chart-2" style={{ width: n * 4, height: n * 4 }} />
                {n * 4}
              </div>
            ))}
            {["rounded-sm", "rounded-md", "rounded-lg", "rounded-xl"].map((r) => (
              <div key={r} className="text-center font-mono text-xs text-muted">
                <span aria-hidden className={"mb-1 block h-12 w-20 border border-border-strong bg-surface " + r} />
                {r}
              </div>
            ))}
            {["shadow-xs", "shadow-md", "shadow-lg"].map((r) => (
              <div key={r} className="text-center font-mono text-xs text-muted">
                <span aria-hidden className={"mb-1 block h-12 w-20 rounded-lg bg-surface-elevated " + r} />
                {r}
              </div>
            ))}
          </div>,
        )}
        {part(
          "buttons",
          t("Buttons", "الأزرار"),
          t(
            "One primary per view, placed last. The label says what happens. Icon-only buttons need an accessible name.",
            "زر رئيسي واحد في كل شاشة ويأتي أخيرًا. يصف النص ما سيحدث، والأزرار ذات الأيقونة فقط تحتاج إلى اسم يمكن قراءته.",
          ),
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Button>{t("Save changes", "حفظ التغييرات")}</Button>
              <Button variant="outline">{t("Export", "تصدير")}</Button>
              <Button variant="secondary">{t("Preview", "معاينة")}</Button>
              <Button variant="gradient-1">{t("Start tour", "بدء الجولة")}</Button>
              <Button variant="gradient-2">{t("Upgrade", "ترقية")}</Button>
              <Button variant="ghost">{t("Cancel", "إلغاء")}</Button>
              <Button variant="danger">{t("Delete lead", "حذف العميل المحتمل")}</Button>
              <Button variant="danger-outline">{t("Remove", "إزالة")}</Button>
              <Button variant="link">{t("View details", "عرض التفاصيل")}</Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="xs">28</Button>
              <Button size="sm">36</Button>
              <Button size="md">40</Button>
              <Button size="lg">44</Button>
              <Button>
                <Plus aria-hidden />
                {t("New lead", "عميل محتمل جديد")}
              </Button>
              <Button loading>{t("Saving", "جارٍ الحفظ")}</Button>
              <Button disabled>{t("Unavailable", "غير متاح")}</Button>
              <Tooltip content={t("Settings", "الإعدادات")}>
                <Button variant="outline" size="icon" aria-label={t("Settings", "الإعدادات")}>
                  <Settings aria-hidden />
                </Button>
              </Tooltip>
              <Button variant="ghost" size="icon-sm" aria-label={t("Delete", "حذف")}>
                <Trash2 aria-hidden />
              </Button>
            </div>
          </div>,
        )}
        {part(
          "forms",
          t("Form fields", "حقول النماذج"),
          t(
            "Every field has a visible label. Hints sit under the field, and errors say how to fix the value.",
            "لكل حقل عنوان ظاهر. تظهر التلميحات أسفل الحقل، وتوضح رسائل الخطأ طريقة التصحيح.",
          ),
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <FormField label={t("Full name", "الاسم الكامل")} required>
              <Input defaultValue={t("Sample person", "شخص تجريبي")} />
            </FormField>
            <FormField
              label={t("Work email", "البريد الإلكتروني للعمل")}
              error={t("Enter an address like name@company.com.", "أدخل عنوانًا مثل name@company.com.")}
            >
              <Input defaultValue="name@" dir="ltr" />
            </FormField>
            <FormField label={t("Team", "الفريق")} hint={t("You can change this later.", "يمكنك تغييره لاحقًا.")}>
              <Select
                options={[
                  { value: "1", label: t("Sales", "المبيعات") },
                  { value: "2", label: t("Support", "الدعم") },
                ]}
              />
            </FormField>
            <FormField label={t("Start date", "تاريخ البدء")}>
              <DateInput defaultValue="2027-01-15" />
            </FormField>
            <FormField label={t("Reference", "المرجع")}>
              <Input defaultValue="QT-0042" disabled />
            </FormField>
            <FormField label={t("Search", "بحث")}>
              <SearchInput
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onClear={() => setSearch("")}
                placeholder={t("Name, email or phone", "الاسم أو البريد أو الهاتف")}
              />
            </FormField>
            <FormField label={t("Notes", "ملاحظات")} className="sm:col-span-2">
              <Textarea rows={3} />
            </FormField>
            <div className="space-y-3 self-end text-sm">
              <div className="flex items-center gap-2">
                <Checkbox
                  checked={checked}
                  onCheckedChange={(v) => setChecked(Boolean(v))}
                  aria-label={t("Notify the owner", "إشعار المسؤول")}
                />
                {t("Notify the owner", "إشعار المسؤول")}
              </div>
              <Switch checked={on} onCheckedChange={setOn} label={t("Require approval", "طلب الموافقة")} />
            </div>
          </div>,
        )}
        {part(
          "navigation",
          t("Navigation", "التنقل"),
          t(
            "Tabs move between pages of one area. A segmented control changes how the same data is shown.",
            "تنقلك علامات التبويب بين صفحات القسم الواحد، ويغيّر عنصر التقسيم طريقة عرض البيانات نفسها.",
          ),
          <div className="space-y-4">
            <LinkTabs
              active="a"
              tabs={[
                { key: "a", label: t("All leads", "كل العملاء المحتملين"), href: "/design-system" },
                { key: "b", label: t("Board", "اللوحة"), href: "/design-system" },
                { key: "c", label: t("Duplicates", "المكررات"), href: "/design-system" },
              ]}
            />
            <div className="flex flex-wrap items-center gap-3">
              <SegmentedGroup label={t("View", "العرض")}>
                {[
                  ["list", t("List", "قائمة")],
                  ["cards", t("Cards", "بطاقات")],
                  ["timeline", t("Timeline", "مخطط زمني")],
                ].map(([key, label]) => (
                  <Segment key={key} active={view === key} onClick={() => setView(key!)}>
                    {label}
                  </Segment>
                ))}
              </SegmentedGroup>
              <FilterSelect aria-label={t("Status", "الحالة")}>
                <option>{t("Status", "الحالة")}</option>
                <option>{t("Open", "مفتوح")}</option>
              </FilterSelect>
              <FilterSelect aria-label={t("Owner", "المسؤول")} data-active>
                <option>{t("Assigned to me", "مسند إليّ")}</option>
              </FilterSelect>
            </div>
          </div>,
        )}
        {part(
          "data",
          t("Data display", "عرض البيانات"),
          t(
            "Numbers use even-width digits and never break across lines. Badges carry a word, not just a colour.",
            "تُكتب الأرقام بعرض ثابت ولا تنقسم على سطرين، وتحمل الشارات كلمة وليس لونًا فقط.",
          ),
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                label={t("Organizations", "المؤسسات")}
                value="128"
                hint={t("Sample figure", "رقم تجريبي")}
                icon={<Building2 />}
              />
              <StatCard
                label={t("Members", "الأعضاء")}
                value="1,942"
                icon={<Users />}
                trend={{ value: "+4%", positive: true }}
              />
              <StatCard
                label={t("Monthly revenue", "الإيراد الشهري")}
                value="AED 1,284,500.00"
                icon={<WalletCards />}
              />
              <StatCard
                label={t("Overdue", "المتأخر")}
                value="3"
                tone="danger"
                hint={t("Past the due date", "بعد تاريخ الاستحقاق")}
                icon={<Mail />}
              />
            </div>
            <Card>
              <CardHeader
                title={t("Recent leads", "أحدث العملاء المحتملين")}
                description={t("Sample rows", "صفوف تجريبية")}
                actions={
                  <Button size="sm" variant="ghost">
                    {t("View all", "عرض الكل")}
                  </Button>
                }
              />
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr>
                      <th scope="col" className="px-4 py-2.5 text-start sm:px-5">
                        {t("Name", "الاسم")}
                      </th>
                      <th scope="col" className="px-4 py-2.5 text-start">
                        {t("Status", "الحالة")}
                      </th>
                      <th scope="col" className="px-4 py-2.5 text-end">
                        {t("Value", "القيمة")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {[
                      ["Sample A", "active", "AED 12,000"],
                      ["Sample B", "pending", "AED 4,500"],
                      ["Sample C", "overdue", "AED 980"],
                    ].map(([name, status, value]) => (
                      <tr key={name}>
                        <td className="px-4 py-2.5 font-medium sm:px-5">
                          <span className="flex items-center gap-2.5">
                            <Avatar name={name} size="sm" />
                            {name}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <StatusBadge status={status!} label={status!} />
                        </td>
                        <td className="tabular px-4 py-2.5 text-end">{value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
            <div className="flex flex-wrap items-center gap-2">
              {(["slate", "blue", "green", "amber", "red"] as const).map((tone) => (
                <Badge key={tone} tone={tone}>
                  {tone}
                </Badge>
              ))}
              <AvatarGroup names={["Sample One", "Sample Two", "Sample Three", "Sample Four", "Sample Five"]} />
            </div>
            <Card>
              <CardBody>
                <DescriptionList
                  items={[
                    { label: t("Company", "الشركة"), value: t("Sample company", "شركة تجريبية") },
                    { label: t("Phone", "الهاتف"), value: "—" },
                  ]}
                />
              </CardBody>
            </Card>
          </div>,
        )}
        {part(
          "charts",
          t("Charts", "المخططات"),
          t(
            "Six colours in a fixed order, checked for colour-blind readers in both themes. One axis, thin marks.",
            "ستة ألوان بترتيب ثابت، ومُختبرة لذوي عمى الألوان في المظهرين. محور واحد وخطوط رفيعة.",
          ),
          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard
              title={t("New organizations", "المؤسسات الجديدة")}
              description={t("Sample data", "بيانات تجريبية")}
            >
              <AreaChartView
                data={months}
                xKey="month"
                wholeNumbers
                areas={[{ key: "added", label: t("Added", "أضيفت") }]}
              />
            </ChartCard>
            <ChartCard
              title={t("Leads by month", "العملاء المحتملون شهريًا")}
              description={t("Sample data", "بيانات تجريبية")}
            >
              <BarChartView
                data={months}
                xKey="month"
                wholeNumbers
                bars={[{ key: "added", label: t("Leads", "العملاء") }]}
              />
            </ChartCard>
          </div>,
        )}
        {part(
          "feedback",
          t("Feedback and states", "الرسائل والحالات"),
          t(
            "Say what happened and what to do next. An empty list invites the first step.",
            "اذكر ما حدث وما الخطوة التالية. القائمة الفارغة دعوة للبدء.",
          ),
          <div className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              <Alert tone="info">{t("Your trial ends on 15 January.", "تنتهي الفترة التجريبية في 15 يناير.")}</Alert>
              <Alert tone="success">{t("Invitation sent.", "تم إرسال الدعوة.")}</Alert>
              <Alert tone="warning">{t("This workspace is read-only.", "مساحة العمل للقراءة فقط.")}</Alert>
              <Alert tone="danger">
                {t("The file could not be saved. Try again.", "تعذر حفظ الملف. حاول مرة أخرى.")}
              </Alert>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              <Card>
                <EmptyState
                  title={t("No leads yet", "لا يوجد عملاء محتملون بعد")}
                  body={t("Add one by hand or import a file.", "أضف عميلًا يدويًا أو استورد ملفًا.")}
                  icon={<Search />}
                  action={<Button size="sm">{t("Create your first lead", "أنشئ أول عميل محتمل")}</Button>}
                />
              </Card>
              <Card>
                <ErrorState title={t("The list could not load", "تعذر تحميل القائمة")} />
              </Card>
              <Card>
                <CardBody role="status" className="space-y-3" aria-label={t("Loading", "جارٍ التحميل")}>
                  <Skeleton className="h-5 w-2/3" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-5/6" />
                  <Skeleton className="h-24 w-full" />
                </CardBody>
              </Card>
            </div>
          </div>,
        )}
        {part(
          "overlays",
          t("Overlays", "النوافذ"),
          t(
            "Dialogs are for one short decision or form; use a side sheet for longer detail. All close with Escape.",
            "النوافذ لقرار أو نموذج قصير، واللوحة الجانبية للتفاصيل الأطول. تُغلق جميعها بمفتاح Escape.",
          ),
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setModal(true)}>
                {t("Open dialog", "فتح نافذة")}
              </Button>
              <Button variant="outline" onClick={() => setSheet(true)}>
                {t("Open side sheet", "فتح لوحة جانبية")}
              </Button>
              <DropdownMenu
                trigger={<Button variant="outline">{t("Open menu", "فتح قائمة")}</Button>}
                items={[
                  { label: t("Edit", "تعديل"), onSelect: () => {} },
                  { label: t("Duplicate", "تكرار"), onSelect: () => {} },
                  { type: "separator" },
                  { label: t("Delete", "حذف"), destructive: true, onSelect: () => {} },
                ]}
              />
              <Popover trigger={<Button variant="outline">{t("Open popover", "فتح نافذة منبثقة")}</Button>}>
                <p className="max-w-56 text-sm">{t("Short, related controls go here.", "عناصر تحكم قصيرة ومرتبطة.")}</p>
              </Popover>
            </div>
            <Modal
              open={modal}
              onOpenChange={setModal}
              title={t("Archive this lead?", "أرشفة هذا العميل المحتمل؟")}
              description={t("You can restore it later.", "يمكنك استعادته لاحقًا.")}
              footer={
                <>
                  <Button variant="outline" onClick={() => setModal(false)}>
                    {t("Cancel", "إلغاء")}
                  </Button>
                  <Button onClick={() => setModal(false)}>{t("Archive", "أرشفة")}</Button>
                </>
              }
            >
              <p className="text-sm">{t("It leaves your active list.", "سيخرج من قائمتك النشطة.")}</p>
            </Modal>
            <Sheet open={sheet} onOpenChange={setSheet} title={t("Lead details", "تفاصيل العميل المحتمل")}>
              <p className="text-sm">{t("Sample content", "محتوى تجريبي")}</p>
            </Sheet>
            <SectionHeader title={t("In the page", "داخل الصفحة")} />
            <Tabs
              tabs={[
                {
                  value: "1",
                  label: t("Activity", "النشاط"),
                  content: <p className="text-sm">{t("First tab", "الأولى")}</p>,
                },
                {
                  value: "2",
                  label: t("Notes", "الملاحظات"),
                  content: <p className="text-sm">{t("Second tab", "الثانية")}</p>,
                },
              ]}
            />
            <Accordion
              items={[
                {
                  value: "1",
                  title: t("When does a trial end?", "متى تنتهي الفترة التجريبية؟"),
                  content: t("On the date shown in billing.", "في التاريخ الظاهر في الفوترة."),
                },
              ]}
            />
          </div>,
        )}
        {part(
          "motion",
          t("Gradient and motion", "التدرجات والحركة"),
          t(
            "Gradients mark the navigation, a home greeting and the main action. The falcon plays one short scene, then rests; point at it to see it again. Everything stands still when reduced motion is on.",
            "التدرجات للتنقل وترحيب الصفحة الرئيسية والإجراء الرئيسي. يؤدي الصقر مشهدًا قصيرًا ثم يتوقف، ويعيده عند تمرير المؤشر. تتوقف كل الحركة عند تفعيل تقليل الحركة.",
          ),
          <div className="space-y-4">
            <PageHeader
              titleLevel={2}
              hero
              title={t("Good morning, Layla", "صباح الخير يا ليلى")}
              description={t("Three follow-ups are due today.", "ثلاث متابعات مستحقة اليوم.")}
              actions={
                <Tooltip content={t("Opens today's list", "يفتح قائمة اليوم")}>
                  <Button variant="outline">{t("See today", "عرض اليوم")}</Button>
                </Tooltip>
              }
            />
            <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {(
                [
                  ["greet", t("Welcome", "ترحيب")],
                  ["search", t("Nothing found", "لا نتائج")],
                  ["alert", t("Something failed", "حدث خطأ")],
                  ["done", t("Finished", "اكتمل")],
                  ["dance", t("Dance: something new arrived", "رقصة: وصل شيء جديد")],
                ] as const
              ).map(([mood, label]) => (
                <li
                  key={mood}
                  className="flex flex-col items-center gap-2 rounded-xl border border-border bg-surface p-4"
                >
                  <Falcon mood={mood} />
                  <span className="text-13 text-muted">{label}</span>
                </li>
              ))}
            </ul>
          </div>,
        )}
      </div>
    </main>
  );
}
