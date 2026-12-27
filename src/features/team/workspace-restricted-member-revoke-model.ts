export type RestrictedMemberRevokeStatus =
  "ready" | "revoked" | "work_reassignment_required" | "protected_member" | "conflict" | "unavailable";

export const restrictedRevokeCopy = {
  en: {
    title: "Remove workspace access",
    description:
      "Remove only this workspace membership and release its assigned restricted seat. Contracted license quantities and other workspaces remain unchanged.",
    ready: "Access removal is available. Existing membership history will be retained.",
    work_reassignment_required:
      "Resolve assigned active work, catalog, campaigns, intake or leadership responsibilities before removing access.",
    protected_member: "This membership is protected and cannot be removed here.",
    conflict: "The membership or its work changed. Refresh and review before trying again.",
    unavailable: "Access removal is unavailable with the current permissions or membership state.",
    revoked: "Workspace access removed.",
    confirm:
      "I confirm removal of this workspace access. Any later Full reactivation requires the usual seat limit. This does not sign out the employee from other workspaces.",
    button: "Remove access",
    review: "Review current assignments",
  },
  ar: {
    title: "إزالة الوصول إلى مساحة العمل",
    description:
      "إزالة عضوية مساحة العمل هذه فقط وتحرير المقعد المقيّد المخصص لها. لا تتغير كميات التراخيص المتعاقد عليها أو مساحات العمل الأخرى.",
    ready: "إزالة الوصول متاحة. سيتم الاحتفاظ بسجل العضوية.",
    work_reassignment_required:
      "حل الأعمال النشطة والكتالوج والحملات والاستقبال أو مسؤوليات القيادة المعيّنة قبل إزالة الوصول.",
    protected_member: "هذه العضوية محمية ولا يمكن إزالتها من هنا.",
    conflict: "تغيّرت العضوية أو الأعمال المعيّنة. حدّث الصفحة وراجعها قبل المحاولة مجددًا.",
    unavailable: "إزالة الوصول غير متاحة بالصلاحيات الحالية أو حالة العضوية الحالية.",
    revoked: "تمت إزالة الوصول إلى مساحة العمل.",
    confirm:
      "أؤكد إزالة الوصول إلى مساحة العمل هذه. أي إعادة تفعيل كاملة لاحقًا تخضع لحد المقاعد المعتاد. لا يؤدي هذا إلى تسجيل خروج الموظف من مساحات العمل الأخرى.",
    button: "إزالة الوصول",
    review: "مراجعة المهام المعيّنة الحالية",
  },
} as const;

export function restrictedRevokeState(raw: unknown): RestrictedMemberRevokeStatus {
  return raw === "ready" ||
    raw === "revoked" ||
    raw === "work_reassignment_required" ||
    raw === "protected_member" ||
    raw === "conflict"
    ? raw
    : "unavailable";
}
