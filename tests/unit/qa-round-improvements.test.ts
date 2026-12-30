import { describe, expect, it } from "vitest";
import { guideStep, type GuideFact } from "@/features/guide/guide-model";
import { leadMatchTerms } from "@/features/leads/lead-match-model";
import { subscriptionKeyDate } from "@/features/platform/customer-state";
import { groupNotices, notificationText } from "@/features/shell/notification-title";
import { canActOnRecord } from "@/lib/permissions";
import { convertLeadSchema } from "@/lib/validation/schemas";

describe("notification wording", () => {
  it("shows the CRM's own sentences in the reader's language, both ways", () => {
    expect(notificationText("An activity was assigned to you: Call Omar", "ar")).toBe("تم إسناد نشاط إليك: Call Omar");
    expect(notificationText("تم إسناد نشاط إليك: Call Omar", "en")).toBe("An activity was assigned to you: Call Omar");
    expect(notificationText("Quotation QT-2026-00012: approved", "ar")).toBe("عرض السعر QT-2026-00012: تمت الموافقة");
    expect(notificationText("Invoice INV-7 is due on 2026-12-31", "ar")).toBe("موعد سداد الفاتورة INV-7 هو 2026-12-31");
  });

  it("leaves what a person wrote alone", () => {
    for (const text of ["Call the client today", "Approval", "$& {0}"])
      for (const locale of ["en", "ar"]) expect(notificationText(text, locale)).toBe(text);
    expect(notificationText("New lead: $1 & {0}", "ar")).toBe("عميل محتمل جديد: $1 & {0}");
    expect(notificationText(null, "ar")).toBeNull();
  });

  it("puts repeats behind the newest of their kind and loses none", () => {
    const rows = ["a", "b", "a", "a", "c", "b"].map((type, id) => ({ type, id }));
    const groups = groupNotices(rows);
    expect(groups.map((group) => [group.row.id, group.more.map((row) => row.id)])).toEqual([
      [0, [2, 3]],
      [1, []],
      [4, []],
      [5, []],
    ]);
  });
});

describe("falcon step", () => {
  const due: GuideFact = { kind: "due", count: 2, href: "/app/my-day" };
  it("offers the next task on My Day and never the page that is already open", () => {
    expect(guideStep(due, "/app/leads")).toEqual({ href: "/app/my-day", next: false });
    expect(guideStep(due, "/app/my-day")).toBeNull();
    const next = { text: "Call Omar", href: "/app/activities/1" };
    expect(guideStep({ ...due, next }, "/app/my-day")).toEqual({ href: "/app/activities/1", next: true });
  });
});

describe("new lead and conversion", () => {
  it("looks for duplicates only once the phone or email is complete enough", () => {
    expect(leadMatchTerms("om", "+971 5")).toBeNull();
    expect(leadMatchTerms("omar@test.ae", "050")).toEqual({ email: "omar@test.ae", phone: null });
    expect(leadMatchTerms("", "+971 50 123 4567")).toEqual({ email: null, phone: "+971 50 123 4567" });
  });

  it("does not create a deal without a value and an expected date", () => {
    const base = { contact_mode: "new", company_mode: "none" };
    const fields = (extra: object) => {
      const result = convertLeadSchema.safeParse({ ...base, ...extra });
      return result.success ? [] : result.error.issues.map((issue) => issue.path[0]);
    };
    expect(fields({ create_deal: false })).toEqual([]);
    expect(fields({ create_deal: true, deal_value: "0" })).toEqual(["deal_value", "expected_close_date"]);
    expect(fields({ create_deal: true, deal_value: "1500", expected_close_date: "2027-01-15" })).toEqual([]);
  });
});

describe("the date a subscription ended", () => {
  const day = (sub: object) => subscriptionKeyDate({ status: "expired", ...sub }, "en")?.value;
  it("is the planned date, or the day staff ended it when that came first", () => {
    const trial_ends_at = "2027-01-13T08:00:00Z";
    expect(day({ trial_ends_at, updated_at: "2027-01-20T08:00:00Z" })).toBe("13 Jan 2027");
    expect(day({ trial_ends_at, updated_at: "2026-12-30T08:00:00Z" })).toBe("30 Dec 2026");
  });
});

describe("the shared product catalogue", () => {
  const person = (scope: "own" | "team" | "all") => ({
    permissions: { "products.read": "all" as const, "products.update": scope },
    role: { id: "r", key: "standard_user", name: "Employee", is_superuser: false, rank: 1 },
    userId: "me",
  });
  it("offers a change only to people who may make it", () => {
    const edits = (scope: "own" | "team" | "all", owner: string | null) =>
      canActOnRecord(person(scope), "products.update", owner, true);
    expect([edits("own", null), edits("team", null), edits("all", null)]).toEqual([false, false, true]);
    expect([edits("own", "me"), edits("own", "colleague")]).toEqual([true, false]);
  });
});
