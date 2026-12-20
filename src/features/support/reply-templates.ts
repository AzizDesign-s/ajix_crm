export function supportReplyTemplates(locale: string) {
  return locale === "ar"
    ? {
        label: "إضافة رد جاهز",
        hint: "يُضاف النص إلى المسودة فقط. راجعه قبل الإرسال.",
        items: [
          { id: "received", label: "تأكيد الاستلام", body: "شكرًا لتواصلك معنا. استلمنا طلبك وسنراجعه." },
          {
            id: "details",
            label: "طلب تفاصيل إضافية",
            body: "هل يمكنك توضيح الخطوات التي أدت إلى المشكلة وما الذي ظهر لك؟ يُرجى عدم مشاركة كلمات المرور أو رموز التحقق.",
          },
          {
            id: "follow-up",
            label: "متابعة المشكلة",
            body: "هل ما زالت المشكلة تظهر لديك؟ إذا تكررت، يُرجى إخبارنا بالخطوة التي واجهتك عندها.",
          },
        ],
      }
    : {
        label: "Insert a reply template",
        hint: "Adds text to the draft only. Review it before sending.",
        items: [
          {
            id: "received",
            label: "Acknowledge receipt",
            body: "Thanks for contacting us. We’ve received your request and will review it.",
          },
          {
            id: "details",
            label: "Ask for more details",
            body: "Could you tell us which steps led to the issue and what you saw? Please don’t share passwords or verification codes.",
          },
          {
            id: "follow-up",
            label: "Follow up on the issue",
            body: "Are you still seeing the issue? If it happens again, please let us know which step you were on.",
          },
        ],
      };
}

export function appendSupportReply(draft: string, body: string): string {
  if (!body.trim()) return draft;
  const combined = draft.trimEnd() + (draft.trim() ? "\n\n" : "") + body;
  return combined.length > 10000 ? draft : combined;
}
