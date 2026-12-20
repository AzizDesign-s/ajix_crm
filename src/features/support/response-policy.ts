export const MAX_RESPONSE_TARGET_MINUTES = 43200;

export function parseResponseTarget(value: string) {
  const input = value.trim();
  if (!input) return null;
  if (!/^\d+$/.test(input)) return undefined;
  const parsed = Number(input);
  return parsed >= 1 && parsed <= MAX_RESPONSE_TARGET_MINUTES ? parsed : undefined;
}

export function supportResponseTargetState(
  dueAt: string | null,
  replyAt: string | null,
  now: number,
  terminal = false,
) {
  const due = dueAt ? Date.parse(dueAt) : NaN;
  const reply = replyAt ? Date.parse(replyAt) : NaN;
  if (!Number.isFinite(due) || !Number.isFinite(now) || (replyAt && !Number.isFinite(reply))) return "untracked";
  if (Number.isFinite(reply)) return reply <= due ? "onTime" : "breached";
  if (terminal) return "closedWithoutReply";
  return now <= due ? "pending" : "breached";
}

export function responsePolicyCopy(locale: string) {
  return locale === "ar"
    ? {
        title: "هدف أول رد عام",
        minutes: "الهدف بالدقائق",
        save: "حفظ الهدف",
        saved: "تم حفظ الهدف",
        hint: "يُطبّق على التذاكر الجديدة فقط، بالدقائق التقويمية. اترك الحقل فارغًا لتعطيله.",
        invalid: "أدخل عددًا صحيحًا بين 1 و43200 دقيقة، أو اترك الحقل فارغًا.",
        unavailable: "تعذّر تحميل سياسة الرد.",
        pending: "بانتظار الرد",
        onTime: "ضمن الهدف",
        breached: "تجاوز الهدف",
        untracked: "لا يوجد هدف مسجل",
        closedWithoutReply: "أُغلقت دون رد عام",
        due: "الموعد المستهدف",
      }
    : {
        title: "First public reply target",
        minutes: "Target in minutes",
        save: "Save target",
        saved: "Target saved",
        hint: "Applies to new tickets only, in calendar minutes. Leave blank to disable.",
        invalid: "Enter a whole number from 1 to 43,200 minutes, or leave the field blank.",
        unavailable: "Could not load the response policy.",
        pending: "Awaiting reply",
        onTime: "Within target",
        breached: "Target missed",
        untracked: "No target recorded",
        closedWithoutReply: "Closed without a public reply",
        due: "Target deadline",
      };
}

export const responseQueueFilters = ["due", "overdue", "answered"] as const;

export function responseQueueFilter(value: string | undefined) {
  return responseQueueFilters.find((item) => value === item);
}

export function responseQueueBoundary(value: number) {
  return new Date(value).toISOString();
}

export function responseEscalationCopy(locale: string) {
  return locale === "ar"
    ? { active: "مصعّدة داخليًا", historical: "تم تسجيل تصعيد داخلي سابقًا" }
    : { active: "Internally escalated", historical: "Internal escalation recorded" };
}

export type ResponseEscalation = { ticket_id: string; marked_at: string; active: boolean };
