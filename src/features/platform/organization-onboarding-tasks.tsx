"use client";

import { useActionState, useId } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/utils";
import { OrganizationOnboardingPresets } from "./organization-onboarding-presets-form";
import { saveOnboardingTask, signOffOnboarding } from "./organization-onboarding-task-action";
import type { OnboardingTaskList } from "./organization-onboarding-task-model";

const copy = (ar: boolean) =>
  ar
    ? {
        title: "مهام تجهيز مساحة العمل",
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
        title: "Workspace onboarding tasks",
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
    <form action={action} className="grid gap-2 py-3 md:grid-cols-[2fr_2fr_1fr_auto] md:items-end">
      <label htmlFor={uid + "-label"} className="text-sm">
        {c.label}
        <input className={field} id={uid + "-label"} name="label" required maxLength={120} defaultValue={task?.label} />
      </label>
      <label htmlFor={uid + "-staff"} className="text-sm">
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
      <label htmlFor={uid + "-status"} className="text-sm">
        {c.status}
        <select className={field} id={uid + "-status"} name="status" defaultValue={task?.status ?? "open"}>
          <option value="open">{c.open}</option>
          <option value="done">{c.done}</option>
        </select>
      </label>
      <Button type="submit" disabled={pending || staff.length === 0}>
        {task ? c.save : c.add}
      </Button>
      <p role="status" className="text-sm md:col-span-4">
        {state === "saved" ? c.saved : state === "error" ? c.error : null}
      </p>
    </form>
  );
}

function HandoverSignoffs({ locale, data, org }: { locale: string; data: OnboardingTaskList; org: string }) {
  const ar = locale === "ar";
  const [state, action, pending] = useActionState(signOffOnboarding.bind(null, org), "");
  const copy = ar
    ? {
        title: "اعتماد تسليم مساحة العمل",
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
  const hasOpenTasks = data.tasks.some((task) => task.status === "open");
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
    <section className="space-y-3 py-4">
      <h3 className="font-semibold">{copy.title}</h3>
      <p className="text-sm text-muted">{copy.intro}</p>
      {data.staff ? (
        <form action={action} className="space-y-3">
          <p className="text-sm text-muted">{copy.requirements}</p>
          {hasOpenTasks ? (
            <p className="text-sm">{copy.tasks}</p>
          ) : (
            <>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="confirm" required />
                {copy.confirm}
              </label>
              <Button type="submit" loading={pending}>
                {copy.sign}
              </Button>
            </>
          )}
          <p role="status" className="text-sm">
            {feedback}
          </p>
        </form>
      ) : null}
      {data.signoffs.length ? (
        <>
          <h4 className="text-sm font-medium">{copy.history}</h4>
          <ol className="space-y-1 text-sm">
            {data.signoffs.map((proof) => (
              <li key={proof.id}>
                {proof.name ?? copy.unknown} · {formatDateTime(proof.at, locale)}
              </li>
            ))}
          </ol>
        </>
      ) : (
        <p className="text-sm text-muted">{copy.empty}</p>
      )}
    </section>
  );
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
  return (
    <Card className="xl:col-span-2">
      <CardHeader title={c.title} />
      <CardBody className="divide-y divide-border">
        {!data ? (
          <p className="text-sm">{c.unavailable}</p>
        ) : (
          <>
            {data.tasks.length === 0 && <p className="pb-3 text-sm">{c.empty}</p>}
            {data.tasks.map((task) =>
              data.staff ? (
                <TaskForm
                  key={task.id + task.label + task.assignee + task.status}
                  task={task}
                  org={org}
                  c={c}
                  staff={data.staff}
                />
              ) : (
                <div key={task.id} className="flex flex-wrap gap-3 py-3 text-sm">
                  <strong>{task.label}</strong>
                  <span>{c[task.status]}</span>
                  <span>{task.assigneeActive ? task.assigneeName || task.assignee?.slice(0, 8) : c.inactive}</span>
                </div>
              ),
            )}
            {data.staff && data.tasks.length < 100 ? <TaskForm org={org} c={c} staff={data.staff} /> : null}
            {data.staff && data.presetsAvailable ? <OrganizationOnboardingPresets org={org} locale={locale} /> : null}
            <HandoverSignoffs locale={locale} data={data} org={org} />
          </>
        )}
      </CardBody>
    </Card>
  );
}
