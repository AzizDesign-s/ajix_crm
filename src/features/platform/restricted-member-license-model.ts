import { z } from "zod";

export const restrictedMemberChoicesSchema = z
  .array(
    z.object({
      id: z.string().uuid(),
      name: z.string(),
      license_key: z.enum(["full", "lite", "billing"]),
    }),
  )
  .max(100);
export type RestrictedMemberChoice = z.infer<typeof restrictedMemberChoicesSchema>[number];

export const copy = {
  en: {
    title: "Existing-member license changes",
    summary:
      "Review a change for one active member. This does not change pricing, send invitations, or enable rollout.",
    member: "Workspace member",
    unnamed: "Unnamed member",
    select: "Choose a member",
    destination: "New access",
    chooseDestination: "Choose an action",
    full: "Full",
    lite: "Lite",
    billing: "Billing only",
    revoke: "Deactivate membership",
    updateTasks: "Allow the member to update their own assigned task status",
    preview: "Check eligibility",
    submit: "Confirm change",
    clear: "Review another change",
    acknowledge: "I confirm this changes the selected member’s workspace access.",
    off: "New Lite or Billing assignments are unavailable while the restricted-license runtime is off.",
    noMembers: "No eligible active members appear in this view. Owners and administrators are excluded.",
    loadFailed: "Could not load the member selection. No change was made.",
    bounded: "Showing up to 100 active members. Existing restricted members are listed first.",
    effects: {
      full: "Restores Full access under the existing role. A Full seat is required.",
      lite: "Removes Full workspace access. The member may use only their permitted assigned-task view.",
      billing:
        "Removes Full workspace access. The member may only view permitted subscription and issued-invoice summaries.",
      revoke:
        "Deactivates this membership and removes its restricted access. Open operational work must be reassigned first.",
    },
    states: {
      ready: "Eligible at the time of this check. Confirmation checks permissions, capacity and current work again.",
      changed: "Membership access changed.",
      revoked: "Membership deactivated and restricted access removed.",
      unavailable: "The member or the current subscription is no longer available for this change.",
      launch_disabled: "Restricted-license runtime is off. No change was made.",
      protected_member: "Owners and administrators cannot be converted or deactivated from here.",
      conflict: "The membership or license approval changed. Refresh and check again.",
      not_approved: "This license has no current approved and opted-in capacity.",
      over_capacity: "No seat is available in the destination license pool.",
      missing_permission: "The member’s current role does not have the required permission.",
      work_reassignment_required: "Reassign the member’s incompatible open work before continuing.",
      forbidden: "This action requires authorized platform access and two-factor verification.",
      error: "Could not verify the result. Refresh before trying again.",
    },
  },
  ar: {
    title: "تغيير ترخيص عضو حالي",
    summary: "راجع تغييرا لعضو نشط واحد. لا يؤدي ذلك إلى تغيير الأسعار أو إرسال دعوات أو تشغيل الإتاحة.",
    member: "عضو مساحة العمل",
    unnamed: "عضو بلا اسم",
    select: "اختر عضوا",
    destination: "الوصول الجديد",
    chooseDestination: "اختر إجراء",
    full: "كامل",
    lite: "محدود",
    billing: "الفوترة فقط",
    revoke: "تعطيل العضوية",
    updateTasks: "السماح للعضو بتحديث حالة المهام الموكلة إليه",
    preview: "التحقق من الأهلية",
    submit: "تأكيد التغيير",
    clear: "مراجعة تغيير آخر",
    acknowledge: "أؤكد تغيير صلاحية العضو المحدد في مساحة العمل.",
    off: "لا يمكن إسناد ترخيص محدود أو ترخيص الفوترة ما دام تشغيل التراخيص المقيدة متوقفا.",
    noMembers: "لا يظهر أعضاء نشطون مؤهلون في هذا العرض. لا تشمل القائمة المالكين والمسؤولين.",
    loadFailed: "تعذر تحميل قائمة الأعضاء. لم يتم إجراء أي تغيير.",
    bounded: "تظهر حتى 100 عضوية نشطة، وتعرض العضويات المقيدة أولا.",
    effects: {
      full: "يعيد الوصول الكامل بالدور الحالي. يلزم توفر مقعد كامل.",
      lite: "يلغي الوصول الكامل. يمكن للعضو عرض المهام الموكلة إليه ضمن صلاحياته فقط.",
      billing: "يلغي الوصول الكامل. يمكن للعضو الاطلاع فقط على ملخصات الاشتراك والفواتير الصادرة المسموح بها.",
      revoke: "يعطل العضوية ويلغي الوصول المقيد. يجب إعادة توزيع العمل المفتوح أولا.",
    },
    states: {
      ready: "العضوية مؤهلة وقت التحقق. عند التأكيد يعاد التحقق من الصلاحيات والسعة والعمل الحالي.",
      changed: "تم تغيير وصول العضو.",
      revoked: "تم تعطيل العضوية وإلغاء الوصول المقيد.",
      unavailable: "العضوية أو الاشتراك الحالي غير متاح لهذا التغيير.",
      launch_disabled: "تشغيل التراخيص المقيدة متوقف. لم يتم إجراء أي تغيير.",
      protected_member: "لا يمكن تغيير ترخيص المالكين أو المسؤولين أو تعطيلهم من هنا.",
      conflict: "تغيرت العضوية أو الموافقة. حدث الصفحة وأعد التحقق.",
      not_approved: "لا توجد سعة معتمدة ومفعلة للمراجعة لهذا الترخيص حاليا.",
      over_capacity: "لا يتوفر مقعد في الفئة المطلوبة.",
      missing_permission: "الدور الحالي للعضو لا يملك الصلاحية المطلوبة.",
      work_reassignment_required: "أعد توزيع العمل المفتوح غير الملائم قبل المتابعة.",
      forbidden: "يتطلب هذا الإجراء صلاحية إدارة المنصة والتحقق بخطوتين.",
      error: "تعذر تأكيد النتيجة. حدث الصفحة قبل إعادة المحاولة.",
    },
  },
};
