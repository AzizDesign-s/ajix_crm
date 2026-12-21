"use client";

import { useActionState, useId } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ChevronDown } from "lucide-react";
import { formatDateTime } from "@/lib/utils";
import { Link } from "@/i18n/navigation";
import type { HandoverBlocker } from "./organization-onboarding-model";
import { OrganizationOnboardingPresets } from "./organization-onboarding-presets-form";
import { saveOnboardingTask, signOffOnboarding } from "./organization-onboarding-task-action";
import type { OnboardingTaskList } from "./organization-onboarding-task-model";

const copy = (ar: boolean) =>
  ar
    ? {
        title: "مهام الإعداد",
        description: "راجع المهام المتبقية وافتح أي مهمة لتعديلها.",
        edit: "تعديل المهمة",
        presets: "إضافة مهام من قالب",
        label: "عنوان المهمة",
        assignee: "المسؤول",
        choose: "اختر مسؤولاً",
        status: "الحالة",
        open: "مفتوحة",
        done: "مكتملة",
        save: "حفظ",
        add: "إضافة مهمة",
        saved: "تم الحفظ",
        error: "تعذر الحفظ. راجع البيانات أو حد المهام (100) أو الصلاحيات.",
        empty: "لا توجد مهام بعد.",
        unavailable: "يتعذر عرض المهام حالياً.",
        inactive: "المسؤول غير نشط أو غير معيّن",
      }
    : {
        title: "Setup tasks",
        description: "See what’s left and open a task to edit it.",
        edit: "Edit task",
        presets: "Add tasks from a template",
        label: "Task title",
        assignee: "Assignee",
        choose: "Choose an assignee",
        status: "Status",
        open: "Open",
        done: "Done",
        save: "Save",
        add: "Add task",
        saved: "Saved",
        error: "Could not save. Check the fields, the 100-task limit, and your access.",
        empty: "No tasks yet.",
        unavailable: "Tasks are currently unavailable.",
        inactive: "Assignee unavailable or inactive",
      };

type Task = OnboardingTaskList["tasks"][number];

function TaskForm({
  org,
  staff,
  c,
  task,
}: {
  org: string;
  staff: NonNullable<OnboardingTaskList["staff"]>;
  c: ReturnType<typeof copy>;
  task?: Task;
}) {
  const [state, action, pending] = useActionState(saveOnboardingTask.bind(null, org, task?.id ?? null), "");
  const uid = useId();
  const field = "w-full rounded-md border border-border bg-background px-3 py-2 text-sm";
  return (
    <form
      action={action}
      className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_minmax(0,1fr)_auto] xl:items-end"
    >
      <label htmlFor={uid + "-label"} className="grid min-w-0 gap-1.5 text-sm">
        {c.label}
        <input className={field} id={uid + "-label"} name="label" required maxLength={120} defaultValue={task?.label} />
      </label>
      <label htmlFor={uid + "-staff"} className="grid min-w-0 gap-1.5 text-sm">
        {c.assignee}
        <select
          className={field}
          id={uid + "-staff"}
          name="assignee"
          required
          defaultValue={task?.assigneeActive ? (task.assignee ?? "") : ""}
        >
          <option value="">{task && !task.assigneeActive ? c.inactive : c.choose}</option>
          {staff.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name ? `${person.name} · ${person.id.slice(0, 8)}` : person.id.slice(0, 8)}
            </option>
          ))}
        </select>
      </label>
      <label htmlFor={uid + "-status"} className="grid min-w-0 gap-1.5 text-sm">
        {c.status}
        <select className={field} id={uid + "-status"} name="status" defaultValue={task?.status ?? "open"}>
          <option value="open">{c.open}</option>
          <option value="done">{c.done}</option>
        </select>
      </label>
      <Button type="submit" disabled={pending || staff.length === 0}>
        {task ? c.save : c.add}
      </Button>
      <p role="status" className="text-sm empty:hidden sm:col-span-full">
        {state === "saved" ? c.saved : state === "error" ? c.error : null}
      </p>
    </form>
  );
}

type SignoffContext = {
  locale: string;
  org: string;
  base: string;
  blockers: HandoverBlocker[];
  canReadSubscriptions: boolean;
};

function HandoverSignoffs({
  locale,
  data,
  org,
  base,
  blockers,
  canReadSubscriptions,
}: SignoffContext & { data: OnboardingTaskList }) {
  const ar = locale === "ar";
  const [state, action, pending] = useActionState(signOffOnboarding.bind(null, org), "");
  const copy = ar
    ? {
        title: "اعتماد تسليم مساحة العمل",
        blocked: "ما يجب إكماله قبل الاعتماد",
        ownerLink: "عرض دعوات المالك",
        tasksLink: "عرض مهام الإعداد",
        subscriptionLink: "عرض الاشتراك",
        workspaceLink: "عرض نظرة عامة",
        intro: "يحفظ الاعتماد سجلًا مؤرخًا. لا يمنع إضافة مهام جديدة لاحقًا.",
        requirements: "يتطلب مساحة عمل نشطة، ومسؤول مؤسسة نشطًا، واشتراكًا ساريًا، وعدم وجود مهام إعداد مفتوحة.",
        confirm: "راجعت جاهزية مساحة العمل وأؤكد اعتماد التسليم.",
        sign: "اعتماد التسليم",
        history: "آخر 10 اعتمادات",
        unknown: "موظف غير معروف",
        signed: "تم تسجيل الاعتماد.",
        workspace: "مساحة العمل غير نشطة.",
        owner: "لا يوجد مسؤول مؤسسة نشط.",
        subscription: "لا يوجد اشتراك مؤهل وسارٍ.",
        tasks: "أكمل مهام الإعداد المفتوحة قبل الاعتماد.",
        error: "تعذّر الاعتماد. تحقق من صلاحياتك والتحقق بخطوتين وحاول مرة أخرى.",
        empty: "لم يُسجَّل أي اعتماد بعد.",
      }
    : {
        title: "Onboarding handover sign-off",
        blocked: "What’s blocking sign-off",
        ownerLink: "View owner invitations",
        tasksLink: "View setup tasks",
        subscriptionLink: "View subscription",
        workspaceLink: "View workspace overview",
        intro: "Records a dated sign-off. You can still add onboarding tasks afterward.",
        requirements:
          "Requires an active workspace, an active organization admin, a current eligible subscription, and no open onboarding tasks.",
        confirm: "I reviewed workspace readiness and confirm this handover.",
        sign: "Sign off handover",
        history: "Latest 10 sign-offs",
        unknown: "Unknown staff member",
        signed: "Sign-off recorded.",
        workspace: "The workspace is not active.",
        owner: "There is no active organization admin.",
        subscription: "There is no current eligible subscription.",
        tasks: "Complete the open onboarding tasks before signing off.",
        error: "Could not sign off. Check your access and two-step verification, then try again.",
        empty: "No sign-offs recorded yet.",
      };
  if (!data.signoffs) return null;
  const blockerLinks = {
    workspace: { href: base + "?tab=overview", label: copy.workspaceLink },
    owner: { href: base + "?tab=onboarding#owner-invitations", label: copy.ownerLink },
    subscription: canReadSubscriptions ? { href: base + "?tab=subscription", label: copy.subscriptionLink } : null,
    tasks: { href: base + "?tab=onboarding#setup-tasks", label: copy.tasksLink },
  };
  const feedback =
    state === "signed" ||
    state === "workspace" ||
    state === "owner" ||
    state === "subscription" ||
    state === "tasks" ||
    state === "error"
      ? copy[state]
      : null;
  return (
    <Card>
      <CardHeader title={copy.title} description={copy.intro} />
      <CardBody className="space-y-4">
        {blockers.length ? (
          <section className="space-y-2 rounded-lg border border-border bg-surface-muted p-4">
            <h3 className="text-sm font-semibold">{copy.blocked}</h3>
            <ul className="list-disc space-y-2 ps-5 text-sm">
              {blockers.map((reason) => {
                const link = blockerLinks[reason];
                return (
                  <li key={reason}>
                    {copy[reason]}{" "}
                    {link ? (
                      <Link href={link.href} className="font-medium text-primary underline-offset-4 hover:underline">
                        {link.label}
                      </Link>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
        {data.staff ? (
          <form action={action} className="space-y-3">
            <p className="text-sm text-muted">{copy.requirements}</p>
            {blockers.length === 0 ? (
              <>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="confirm" required />
                  {copy.confirm}
                </label>
                <Button type="submit" loading={pending}>
                  {copy.sign}
                </Button>
              </>
            ) : null}
            <p role="status" className="text-sm empty:hidden">
              {feedback}
            </p>
          </form>
        ) : null}
        {data.signoffs.length ? (
          <section className="space-y-2 border-t border-border pt-4">
            <h3 className="text-sm font-medium">{copy.history}</h3>
            <ol className="space-y-1 text-sm">
              {data.signoffs.map((proof) => (
                <li key={proof.id}>
                  {proof.name ?? copy.unknown} · {formatDateTime(proof.at, locale)}
                </li>
              ))}
            </ol>
          </section>
        ) : (
          <p className="text-sm text-muted">{copy.empty}</p>
        )}
      </CardBody>
    </Card>
  );
}

export function OrganizationOnboardingSignoffs({
  data,
  ...context
}: SignoffContext & { data: OnboardingTaskList | null }) {
  return data?.signoffs ? <HandoverSignoffs data={data} {...context} /> : null;
}

export function OrganizationOnboardingTasks({
  locale,
  data,
  org,
}: {
  locale: string;
  data: OnboardingTaskList | null;
  org: string;
}) {
  const c = copy(locale === "ar");
  const open = data?.tasks.filter((task) => task.status === "open").length;
  const number = new Intl.NumberFormat(locale);
  const disclosure =
    "flex cursor-pointer list-none flex-wrap items-center gap-2 rounded-lg px-4 py-3 text-sm font-medium hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 [&::-webkit-details-marker]:hidden";
  return (
    <Card id="setup-tasks" className="scroll-mt-24">
      <CardHeader title={c.title} description={c.description} />
      <CardBody className="space-y-4">
        {!data ? (
          <p className="text-sm text-muted">{c.unavailable}</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <Badge tone={open ? "amber" : "slate"}>
                {c.open}: {number.format(open ?? 0)}
              </Badge>
              <Badge tone="green">
                {c.done}: {number.format(data.tasks.length - (open ?? 0))}
              </Badge>
            </div>
            {data.tasks.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted">{c.empty}</p>
            ) : (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {data.tasks.map((task) => {
                  const assignee = task.assigneeActive ? task.assigneeName || task.assignee?.slice(0, 8) : c.inactive;
                  const summary = (
                    <>
                      <span className="min-w-0 flex-1 break-words">
                        <strong className="block font-medium">{task.label}</strong>
                        {assignee ? (
                          <span className="mt-1 block text-xs font-normal text-muted">{assignee}</span>
                        ) : null}
                      </span>
                      <Badge tone={task.status === "done" ? "green" : "amber"}>{c[task.status]}</Badge>
                    </>
                  );
                  return (
                    <li key={task.id}>
                      {data.staff ? (
                        <details className="group">
                          <summary className={disclosure}>
                            {summary}
                            <span className="text-xs text-muted">{c.edit}</span>
                            <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open:rotate-180" />
                          </summary>
                          <div className="border-t border-border bg-background p-4">
                            <TaskForm
                              key={task.id + task.label + task.assignee + task.status}
                              task={task}
                              org={org}
                              c={c}
                              staff={data.staff}
                            />
                          </div>
                        </details>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">{summary}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {data.staff && data.tasks.length < 100 ? (
              <details className="group rounded-lg border border-border">
                <summary className={disclosure}>
                  <span className="flex-1">{c.add}</span>
                  <ChevronDown aria-hidden="true" className="size-4 group-open:rotate-180" />
                </summary>
                <div className="border-t border-border p-4">
                  <TaskForm org={org} c={c} staff={data.staff} />
                </div>
              </details>
            ) : null}
            {data.staff && data.presetsAvailable ? (
              <details className="group rounded-lg border border-border">
                <summary className={disclosure}>
                  <span className="flex-1">{c.presets}</span>
                  <ChevronDown aria-hidden="true" className="size-4 group-open:rotate-180" />
                </summary>
                <div className="border-t border-border p-4">
                  <OrganizationOnboardingPresets org={org} locale={locale} />
                </div>
              </details>
            ) : null}
          </>
        )}
      </CardBody>
    </Card>
  );
}
