import { z } from "zod";
export const restrictedLinkManagement = z.object({
  version: z.uuid(),
  roles: z.array(z.object({ id: z.uuid(), name: z.string() })).max(100),
  links: z
    .array(
      z.object({
        id: z.uuid(),
        license_key: z.enum(["lite", "billing"]),
        role_name: z.string(),
        recipient_hint: z.string(),
        state: z.enum(["pending", "accepted", "revoked", "expired", "stale"]),
        created_at: z.iso.datetime({ offset: true }),
        expires_at: z.iso.datetime({ offset: true }),
      }),
    )
    .max(40),
});
export const workspaceRestrictedLinkManagement = restrictedLinkManagement.extend({
  subscription: z.uuid(),
  runtimeEnabled: z.boolean(),
});
export type RestrictedLinkAudience = "platform" | "workspace";
export type RestrictedLinkView = z.infer<typeof restrictedLinkManagement>;
const messages = {
  en: {
    title: "Restricted invitation links",
    intro: "Reserve a Lite or Billing seat for an existing, confirmed account. No email is sent.",
    off: "Restricted runtime is off. New links cannot be issued. Existing links can still be revoked.",
    lite: "Lite",
    billing: "Billing only",
    role: "Workspace role",
    choose: "Choose a role",
    email: "Existing account email",
    taskUpdates: "Allow updates to the member’s own task status",
    review: "Check eligibility",
    issue: "Issue one-time link",
    approve: "I confirm this reserves a seat for the email shown.",
    expires: "Expires",
    copy: "Copy link",
    copied: "Link copied.",
    copyFailed: "Copy failed. Select and copy the link manually.",
    oneTime: "This link is shown only once. Share it privately with the intended recipient.",
    dismiss: "Hide link",
    revoke: "Revoke link",
    confirmRevoke: "Confirm revocation",
    cancel: "Back",
    none: "No restricted links are recorded for this subscription.",
    ready:
      "Capacity and role passed the preview. The account, approval, and seat are checked again when issuing the link.",
    capacity: "Approved",
    used: "Active",
    reserved: "Reserved",
    states: {
      pending: "Pending",
      accepted: "Accepted",
      revoked: "Revoked",
      expired: "Expired",
      stale: "Previous approval",
    },
    issues: {
      invalid: "Check the role and account email.",
      unsupported_class: "This license class is not supported.",
      launch_disabled: "Restricted runtime is off.",
      not_approved: "This class has no current approved, opted-in capacity.",
      unavailable: "Could not issue or verify the link. The account must already exist and be confirmed.",
      conflict: "The subscription or approval changed. Refresh and try again.",
      invalid_role: "This role is no longer eligible.",
      missing_permission: "The role does not have the required Lite task permissions.",
      over_capacity: "All approved seats are assigned or reserved.",
      existing_access_or_invite: "This account already has a membership or a pending invitation.",
      forbidden: "Authorized platform access and two-step sign-in are required.",
    },
  },
  ar: {
    title: "روابط دعوة التراخيص المقيدة",
    intro: "احجز مقعدا محدودا أو للفوترة لحساب حالي مؤكد. لن يتم إرسال بريد إلكتروني.",
    off: "تشغيل التراخيص المقيدة متوقف. لا يمكن إصدار روابط جديدة، لكن يمكن إلغاء الروابط الحالية.",
    lite: "محدود",
    billing: "الفوترة فقط",
    role: "دور مساحة العمل",
    choose: "اختر دورا",
    email: "بريد الحساب الحالي",
    taskUpdates: "السماح بتحديث حالة المهام الموكلة إلى العضو",
    review: "التحقق من الأهلية",
    issue: "إصدار رابط للاستخدام مرة واحدة",
    approve: "أؤكد حجز مقعد للبريد المحدد.",
    expires: "ينتهي في",
    copy: "نسخ الرابط",
    copied: "تم نسخ الرابط.",
    copyFailed: "تعذر النسخ. حدد الرابط وانسخه يدويا.",
    oneTime: "يظهر الرابط مرة واحدة فقط. شاركه بشكل خاص مع الشخص المقصود.",
    dismiss: "إخفاء الرابط",
    revoke: "إلغاء الرابط",
    confirmRevoke: "تأكيد الإلغاء",
    cancel: "رجوع",
    none: "لا توجد روابط دعوة مقيدة مسجلة لهذا الاشتراك.",
    ready: "اجتازت السعة والدور التحقق الأولي. سيعاد التحقق من الحساب والموافقة والمقعد عند إصدار الرابط.",
    capacity: "معتمد",
    used: "نشط",
    reserved: "محجوز",
    states: { pending: "معلق", accepted: "مقبول", revoked: "ملغى", expired: "منتهي", stale: "موافقة سابقة" },
    issues: {
      invalid: "تحقق من الدور والبريد الإلكتروني.",
      unsupported_class: "فئة الترخيص غير مدعومة.",
      launch_disabled: "تشغيل التراخيص المقيدة متوقف.",
      not_approved: "لا توجد سعة معتمدة ومفعلة لهذا الترخيص حاليا.",
      unavailable: "تعذر إصدار الرابط أو التحقق منه. يجب أن يكون الحساب موجودا ومؤكدا.",
      conflict: "تغير الاشتراك أو الموافقة. حدث الصفحة وحاول مجددا.",
      invalid_role: "لم يعد هذا الدور مؤهلا.",
      missing_permission: "لا يملك الدور صلاحيات المهام اللازمة للترخيص المحدود.",
      over_capacity: "كل المقاعد المعتمدة مستخدمة أو محجوزة.",
      existing_access_or_invite: "الحساب عضو حاليا أو لديه دعوة معلقة.",
      forbidden: "يتطلب وصولا مصرحا به إلى المنصة والتحقق بخطوتين.",
    },
  },
};
export const restrictedLinkCopy = (locale: string, audience: RestrictedLinkAudience = "platform") => {
  const base = locale === "ar" ? messages.ar : messages.en;
  const states = { ...base.states, stale: locale === "ar" ? "لم يعد مؤهلاً" : "No longer eligible" };
  return audience === "workspace"
    ? {
        ...base,
        states,
        title: locale === "ar" ? "دعوات المستخدمين المحدودين والفوترة" : "Lite / Billing-only invitations",
        none:
          locale === "ar"
            ? "لا توجد روابط دعوة محدودة أنشأها مسؤولو مساحة العمل لهذا الاشتراك."
            : "No workspace-issued restricted invitation links for this subscription.",
        issues: {
          ...base.issues,
          forbidden:
            locale === "ar"
              ? "يلزم مسؤول كامل لمساحة العمل مع التحقق بخطوتين."
              : "A Full workspace administrator with verified two-step sign-in is required.",
        },
      }
    : { ...base, states };
};
