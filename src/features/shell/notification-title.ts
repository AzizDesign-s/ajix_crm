/**
 * Notices are stored in one language. These are the sentences the CRM writes itself, so each reader
 * sees them in the language of the page. Anything a person wrote stays exactly as it was.
 */
const sentences: [en: string, ar: string][] = [
  ["An activity was assigned to you: {0}", "تم إسناد نشاط إليك: {0}"],
  ["A deal was assigned to you: {0}", "تم إسناد صفقة إليك: {0}"],
  ["A lead was assigned to you: {0}", "تم إسناد عميل محتمل إليك: {0}"],
  ["An activity was assigned to you", "تم إسناد نشاط إليك"],
  ["A deal was assigned to you", "تم إسناد صفقة إليك"],
  ["A lead was assigned to you", "تم إسناد عميل محتمل إليك"],
  ["Leads assigned to you: {0}", "عملاء محتملون أُسندوا إليك: {0}"],
  ["Deals assigned to you: {0}", "صفقات أُسندت إليك: {0}"],
  ["Activities assigned to you: {0}", "أنشطة أُسندت إليك: {0}"],
  ["New invoice {0}, due {1}", "فاتورة جديدة {0} مستحقة في {1}"],
  ["Customer accepted quotation {0}", "قبل العميل عرض السعر {0}"],
  ["Customer declined quotation {0}", "رفض العميل عرض السعر {0}"],
  ["Customer asked for changes to quotation {0}", "طلب العميل تعديل عرض السعر {0}"],
  ["Your deal was marked as won", "تم تسجيل صفقتك كصفقة رابحة"],
  ["Your deal was marked as lost", "تم تسجيل صفقتك كصفقة خاسرة"],
  ["You were added to a meeting", "تمت إضافتك إلى اجتماع"],
  ["An invitation you sent was accepted", "تم قبول دعوة أرسلتها"],
  ["File storage is {0}% full", "امتلأت مساحة تخزين الملفات بنسبة {0}%"],
  ["Approval requested: {0}", "طلب موافقة: {0}"],
  ["Approval still waiting: {0}", "موافقة ما زالت معلقة: {0}"],
  ["Quotation {0}: approved", "عرض السعر {0}: تمت الموافقة"],
  ["Quotation {0}: rejected", "عرض السعر {0}: مرفوض"],
  ["Quotation {0}: changes requested", "عرض السعر {0}: مطلوب تعديلات"],
  ["New sign-in from {0}", "تسجيل دخول جديد من {0}"],
  ["Your role is now {0}", "دورك الآن هو {0}"],
  ["{0} now has full administrator access", "أصبح لدى {0} صلاحية مسؤول كاملة"],
  ["Two-factor authentication is required for your account", "يلزم تفعيل المصادقة الثنائية لحسابك"],
  ["Two-factor help requested: {0}", "طلب مساعدة في المصادقة الثنائية: {0}"],
  ["An administrator reset your two-factor authentication", "أعاد مسؤول تعيين المصادقة الثنائية لحسابك"],
  ["Access review is due", "حان موعد مراجعة الصلاحيات"],
  ["{0}: access expires on {1}", "{0}: ينتهي الوصول في {1}"],
  ["{0} mentioned you in a note", "أشار إليك {0} في ملاحظة"],
  ["{0} mentioned you in a comment", "أشار إليك {0} في تعليق"],
  ["{0} replied to your comment", "رد {0} على تعليقك"],
  ["Task reminder", "تذكير بمهمة"],
  ["Upcoming meeting", "اجتماع قريب"],
  ["Upcoming follow-up", "متابعة قريبة"],
  ["Overdue task in your scheduled reminder", "مهمة متأخرة في تذكيرك المجدول"],
  ["New lead: {0}", "عميل محتمل جديد: {0}"],
  ["AJIX Support requests temporary access", "يطلب دعم AJIX وصولًا مؤقتًا"],
  ["New reply on support ticket {0}", "رد جديد على تذكرة الدعم {0}"],
  ["Support ticket {0} was resolved", "تم حل تذكرة الدعم {0}"],
  ["Support ticket {0} was closed", "تم إغلاق تذكرة الدعم {0}"],
  ["New support ticket {0}", "تذكرة دعم جديدة {0}"],
  ["Customer replied on ticket {0}", "رد من العميل على التذكرة {0}"],
  ["Subscription renews soon", "يتجدد الاشتراك قريبًا"],
  ["Your trial and its licenses end on {0}", "تنتهي الفترة التجريبية وتراخيصها في {0}"],
  ["Your grace period ends and licenses stop on {0}", "تنتهي فترة السماح وتتوقف التراخيص في {0}"],
  ["Your subscription and its licenses end on {0}", "ينتهي الاشتراك وتراخيصه في {0}"],
  ["Invoice {0} is due on {1}", "موعد سداد الفاتورة {0} هو {1}"],
  ["Invoice {0} is overdue since {1}", "تجاوزت موعد السداد الفاتورة {0} المستحقة في {1}"],
  ["AJIX test notification", "إشعار تجريبي من AJIX"],
  // Second lines.
  [
    "If this was not you, sign the session out and change your password.",
    "إذا لم تكن أنت، فأنهِ الجلسة وغيّر كلمة المرور.",
  ],
  ["Captured from {0}", "المصدر: {0}"],
  ["Your subscription period ends on {0}.", "تنتهي فترة اشتراكك في {0}."],
  [
    "This test appears only in your Platform inbox. No email was sent.",
    "يظهر هذا الاختبار في صندوق إشعارات المنصة الخاص بك فقط. لم يُرسل أي بريد إلكتروني.",
  ],
];

const pattern = (sentence: string) =>
  new RegExp(
    "^" +
      sentence
        .split(/\{\d\}/)
        .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        .join("(.+)") +
      "$",
    "u",
  );
const compile = (from: 0 | 1) =>
  sentences.map((pair) => ({ test: pattern(pair[from]), say: pair[from === 0 ? 1 : 0] }));
const rules = { ar: compile(0), en: compile(1) };

/** Notices saved with the older name are shown with the name the rest of the CRM uses. */
const plainName = (text: string) =>
  text
    .replace(/^Two-factor (?:authentication|help)/u, (found) =>
      found.endsWith("help") ? "Two-step sign-in help" : "Two-step sign-in",
    )
    .replace(/two-factor authentication/gu, "two-step sign-in")
    .replace(/المصادقة الثنائية/gu, "التحقق بخطوتين");

export function notificationText(value: string, locale: string): string;
export function notificationText(value: string | null, locale: string): string | null;
export function notificationText(value: string | null, locale: string) {
  if (!value) return value;
  for (const { test, say } of rules[locale === "ar" ? "ar" : "en"]) {
    const match = test.exec(value);
    if (match) return plainName(say).replace(/\{(\d)\}/g, (_, index: string) => match[Number(index) + 1] ?? "");
  }
  const own = rules[locale === "ar" ? "en" : "ar"].some(({ test }) => test.test(value));
  return own ? plainName(value) : value;
}

/** Puts repeats of one kind behind the newest of them, keeping the order they arrived in. */
export function groupNotices<T extends { type: string }>(rows: readonly T[], from = 3) {
  const kinds = new Map<string, T[]>();
  for (const row of rows) kinds.set(row.type, [...(kinds.get(row.type) ?? []), row]);
  return rows.flatMap((row) => {
    const same = kinds.get(row.type)!;
    if (same.length < from) return [{ row, more: [] as T[] }];
    return same[0] === row ? [{ row, more: same.slice(1) }] : [];
  });
}
