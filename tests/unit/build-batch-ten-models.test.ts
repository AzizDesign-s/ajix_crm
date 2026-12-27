import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { enterableStages, stageAccessSchema } from "@/features/deals/stage-access-model";
import { dealStageMessageKey } from "@/features/deals/stage-requirement-feedback-model";
import { defaultQuotationDesign, designInput, quotationDesign } from "@/features/quotations/document-settings-model";
import { relatedSettings, settingsSearchEntries } from "@/features/settings/settings-sections";
import { pageActionsFor, workspacePageActions } from "@/features/shell/page-actions-model";
import { notificationDestination, workspaceNotificationCategory } from "@/features/shell/workspace-notification-model";
import { workspaceHelpGuides } from "@/features/support/workspace-help-guides";
import { helpTopicGroups, workspaceHelpTopics } from "@/features/support/workspace-help-topics-model";
import { renderPdf, type PdfDocumentData } from "@/lib/pdf/document";
import type { WorkspaceContext } from "@/lib/permissions";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";

const modules = [
  "leads contacts companies deals pipelines products quotations activities calendar marketing automation team roles",
  "settings reports integrations customization dashboard communication",
]
  .join(" ")
  .split(" ");
const ctx = (superuser: boolean, permissions: Record<string, string> = {}, accessLevel = "write") =>
  ({
    role: { is_superuser: superuser },
    permissions,
    modules,
    accessLevel,
    fieldPermissions: [],
  }) as unknown as WorkspaceContext;
const text = (messages: unknown, path: string) =>
  path.split(".").reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], messages);

describe("batch ten header", () => {
  it("offers only permitted actions for the open area", () => {
    const full = workspacePageActions(ctx(true));
    const reader = workspacePageActions(ctx(false, { "leads.read": "own" }));
    expect(reader.filter(({ area }) => area === "/app/leads").map(({ key }) => key)).toEqual([
      "leadBoard",
      "duplicateLeads",
    ]);
    expect(workspacePageActions(ctx(true, {}, "read")).some(({ key }) => key === "newLead")).toBe(false);
    expect(workspacePageActions(ctx(true, {}, "none"))).toEqual([]);
    const shown = full.map(({ area, key, href }) => ({ area, href, label: key }));
    const labels = (path: string) => pageActionsFor(shown, path).map(({ label }) => label);
    expect(labels("/app/leads")).toContain("importLeads");
    expect(labels("/app/leads/import")).not.toContain("importLeads");
    expect(labels("/app/leadership")).toEqual([]);
    for (const { key } of full)
      for (const messages of [en, ar]) expect(text(messages, "pageActions." + key), key).toBeTruthy();
  });
  it("opens report reminders and nothing that merely looks like one", () => {
    const reader = ctx(false, { "reports.read": "all" });
    const link = "/app/reports?report=customer_value&range=30";
    expect(notificationDestination(link, reader)).toEqual({ href: link });
    expect(notificationDestination(link, ctx(false))).toBeNull();
    for (const bad of [link + "&x=1", "/app/reports?report=a&range=31", "https://x.test" + link])
      expect(notificationDestination(bad, reader)).toBeNull();
    expect(workspaceNotificationCategory("report.reminder")).toBe("reports");
    for (const messages of [en, ar]) expect(messages.workspaceNotifications.reports).toBeTruthy();
  });
});

describe("batch ten help and settings", () => {
  it("has a written answer and guide in both languages for every topic", () => {
    const person = ctx(true);
    expect(helpTopicGroups).toEqual(["faq", "integrations", "troubleshooting"]);
    for (const messages of [en, ar]) {
      for (const group of helpTopicGroups)
        for (const { id } of workspaceHelpTopics(person, group))
          for (const part of ["q", "a"])
            expect(text(messages, `helpTopics.${group}.${id}.${part}`), id + part).toBeTruthy();
      for (const { id } of workspaceHelpGuides(person))
        expect(text(messages, `workspaceHelp.guides.${id}.body`), id).toBeTruthy();
    }
    expect(workspaceHelpGuides(ctx(false, { "automation.manage": "all" })).map(({ id }) => id)).toContain("automation");
  });
  it("hides administrator topics and related pages a person cannot open", () => {
    const seller = ctx(false, { "deals.read": "own" });
    expect(workspaceHelpTopics(seller, "integrations")).toEqual([]);
    expect(workspaceHelpTopics(seller, "troubleshooting").map(({ id }) => id)).toEqual(["dealStage", "saveConflict"]);
    expect(relatedSettings(seller)).toEqual(["/app/security", "/app/notifications"]);
    for (const href of relatedSettings(ctx(true)))
      for (const messages of [en, ar])
        expect(text(messages, `relatedSettings.${href.slice(5)}.title`), href).toBeTruthy();
    for (const { labelKey } of settingsSearchEntries(ctx(true)))
      for (const messages of [en, ar]) expect(text(messages, "settings." + labelKey), labelKey).toBeTruthy();
  });
});

describe("batch ten stages and quotations", () => {
  it("removes closed stages from choices and explains a refusal", () => {
    expect(enterableStages([{ id: "a" }, { id: "b" }], ["b"])).toEqual([{ id: "a" }]);
    expect(dealStageMessageKey("Your role cannot move deals into this stage.")).toBe("roleNotAllowed");
    expect(stageAccessSchema.safeParse({ closed: [], limits: null, roles: null }).success).toBe(true);
    expect(stageAccessSchema.safeParse({ closed: ["x"], limits: null, roles: null }).success).toBe(false);
  });
  it("falls back to the standard design when stored settings are damaged", () => {
    const design = { ...defaultQuotationDesign, accent: "green", footer: "Thank you" } as const;
    expect(quotationDesign(design)).toEqual(design);
    for (const bad of [null, "x", { ...design, accent: "red" }, { ...design, html: "<b>" }])
      expect(quotationDesign(bad)).toEqual(defaultQuotationDesign);
    expect(designInput.safeParse({ ...design, footer: "a\u0007" }).success).toBe(false);
  });
  it.each(["en", "ar"] as const)(
    "renders a designed quotation in %s",
    async (locale) => {
      const data: PdfDocumentData = {
        locale,
        treatment: "quotation",
        accent: "#14532d",
        hideDiscount: true,
        signature: { title: "Customer acceptance", fields: ["Name", "Signature", "Date"] },
        title: locale === "ar" ? "عرض سعر" : "Quotation",
        number: "QT-26-001",
        issuer: { name: "Falcon", lines: [] },
        recipient: { label: "Company", name: "شركة", lines: [] },
        meta: [],
        headers: { item: "Item", qty: "Qty", unitPrice: "Price", discount: "Discount", tax: "Tax", total: "Total" },
        lines: Array.from({ length: 30 }, (_, i) => ({
          name: "Line " + i,
          quantity: "1",
          unit: "pc",
          unitPrice: "10",
          discount: "5%",
          tax: "5%",
          total: "10",
        })),
        totals: [{ label: "Total", value: "300", strong: true }],
        sections: [],
        footer: "Falcon · شكرًا",
      };
      const pdf = await renderPdf(data);
      expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
      expect(pdf.length).toBeGreaterThan(5000);
    },
    20_000,
  );
  it("uses only permission names that exist in the database", () => {
    const seed = readdirSync("supabase/migrations")
      .map((file) => readFileSync("supabase/migrations/" + file, "utf8"))
      .filter((sql) => sql.includes("insert into public.permissions"))
      .join("\n");
    for (const file of [
      "src/features/shell/page-actions-model.ts",
      "src/features/support/workspace-help-guides.ts",
      "src/features/support/workspace-help-topics-model.ts",
    ])
      for (const [, key] of readFileSync(file, "utf8").matchAll(/(?:read|write|permission): "([a-z_]+\.[a-z_]+)"/g))
        expect(seed, key).toContain(`'${key}'`);
  });
});
