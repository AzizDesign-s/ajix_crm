import { expect, test } from "@playwright/test";

// Use only a disposable, MFA-confirmed QA admin storage state held outside the repository.
// Set E2E_BASE_URL to local AJIX, E2E_SUPER_ADMIN_STATE to that file, and E2E_QA_ORG_ID to the seeded workspace.
const authState = process.env.E2E_SUPER_ADMIN_STATE;
const orgId = process.env.E2E_QA_ORG_ID;
const qaUrl = process.env.E2E_BASE_URL ?? "";
const loopback = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/?$/.test(qaUrl);
const configured = Boolean(authState && orgId && /^[a-f\d-]{36}$/i.test(orgId) && loopback);
const org = "[QA] Cedar Demo Workspace";

test.use({ storageState: configured ? authState : undefined, trace: "off", screenshot: "off", video: "off" });

test.describe("seeded Super Admin reads", () => {
  test.skip(!configured, "Opt in with localhost, the QA fixture ID and a disposable Super Admin storage state.");

  const pages = [
    ["", "Platform overview", org],
    ["/organizations", "Organizations", org],
    ["/analytics?months=3", "Analytics", org],
    ["/packages", "Packages & Pricing", "[QA] Acceptance Starter"],
    ["/subscriptions", "Subscriptions", org],
    ["/modules", "Modules", "[QA] Acceptance Preview"],
    ["/billing", "Billing & Invoices", org],
    ["/support?q=QA-CEDAR-001", "Customer Support", "QA-CEDAR-001"],
    ["/integrations?tab=jobs", "Integrations", "qa_acceptance_noop"],
    ["/announcements", "Announcements", "[QA] Sample maintenance draft"],
    ["/settings?tab=business", "Platform Settings", "New invoice draft terms"],
  ] as const;

  for (const [path, name, marker] of pages) {
    test(name, async ({ page }) => {
      await page.goto("/en/admin" + path);
      const main = page.getByRole("main");
      await expect(main.getByRole("heading", { name, exact: true, level: 1 })).toBeVisible();
      await expect(main.getByText(marker, { exact: false }).first()).toBeVisible();
    });
  }

  test("workspace Audit stays scoped", async ({ page }) => {
    const query = new URLSearchParams({ organization_id: orgId ?? "", q: "organization.provisioned" });
    await page.goto("/en/admin/audit?" + query.toString());
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { name: "Audit & Security", level: 1 })).toBeVisible();
    await expect(main.getByText("organization.provisioned", { exact: true })).toBeVisible();
    await expect(main.getByRole("link", { name: "Remove organization filter" })).toBeVisible();
  });
});
