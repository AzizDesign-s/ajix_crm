import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
const en = JSON.parse(
  readFileSync(new URL("../../src/messages/en.json", import.meta.url), "utf8"),
) as typeof import("../../src/messages/en.json");
const ar = JSON.parse(
  readFileSync(new URL("../../src/messages/ar.json", import.meta.url), "utf8"),
) as typeof import("../../src/messages/ar.json");

test.describe("public pages", () => {
  test("login renders in English", async ({ page }) => {
    await page.goto("/en/login");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    await expect(page.getByLabel(/email/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /sign in/i })).toBeVisible();
  });

  test("login renders right-to-left in Arabic", async ({ page }) => {
    await page.goto("/ar/login");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    const toggle = page.getByRole("button", { name: "إظهار كلمة المرور", exact: true });
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "إخفاء كلمة المرور", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("auth preferences preserve the destination and switch theme", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/en/login?next=%2Fen%2Fapp#resume");
    const password = page.locator('input[name="password"]');
    await expect(password).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: "Show password" }).click();
    await expect(password).toHaveAttribute("type", "text");
    await page.getByRole("button", { name: "Hide password" }).click();
    await expect(password).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: "Theme: Light", exact: true }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(page.getByRole("button", { name: "Theme: Dark", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Language: English (EN)", exact: true }).click();
    await expect(page).toHaveURL(/\/ar\/login\?next=/);
    expect(new URL(page.url()).searchParams.get("next")).toBe("/en/app");
    expect(new URL(page.url()).hash).toBe("#resume");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("html")).toHaveClass(/dark/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  });

  test("public quotation response rejects a malformed fragment without sending it", async ({ page }) => {
    let posts = 0;
    page.on("request", (request) => {
      if (request.method() === "POST" && new URL(request.url()).pathname === "/api/quotation-response") posts++;
    });
    await page.goto("/en/quotation-response#invalid");
    await expect(page.getByText("Respond to a quotation", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Open response link" }).click();
    await expect(
      page.getByText("The response link is unavailable or this action could not be completed."),
    ).toBeVisible();
    expect(posts).toBe(0);
    await expect(page.getByRole("button", { name: "Accept quotation" })).toHaveCount(0);
    await page.goto("/ar/quotation-response");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("main")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  });
  test("protected areas redirect to login", async ({ page }) => {
    await page.goto("/en/app/leads");
    await expect(page).toHaveURL(/\/en\/login\?next=/);
    await page.goto("/en/admin");
    await expect(page).toHaveURL(/\/en\/login\?next=/);
  });

  test("new workspace routes and private media require an authorized session", async ({ request }) => {
    for (const locale of ["en", "ar"]) {
      for (const route of [
        "my-day",
        "approvals",
        "help",
        "billing",
        "profile",
        "security",
        "performance",
        "reports/forecast",
        "reports/aging",
        "reports/builder",
        "leads/aging",
        "branches",
        "products/price-lists",
        "setup",
        "setup?mode=guided",
        "documents",
        "settings/data",
        "team/00000000-0000-4000-8000-000000000001",
        "activities/00000000-0000-4000-8000-000000000001/checklist",
        "activities/00000000-0000-4000-8000-000000000001",
        "team/bulk-invitations",
        "team/hierarchy",
        "team/hierarchy?view=chart",
        "team/leadership/00000000-0000-4000-8000-000000000001",
        "roles/compare",
        "help/updates",
      ]) {
        const response = await request.get(`/${locale}/app/${route}`, { maxRedirects: 0 });
        expect([307, 308]).toContain(response.status());
        expect(response.headers().location).toContain(`/${locale}/login`);
      }
    }
    const photo = await request.get("/api/profile/photo");
    expect(photo.status()).toBe(404);
    const privatePreview = await request.get("/api/documents/11111111-1111-4111-8111-111111111111/preview");
    expect(privatePreview.status()).toBe(404);
    expect(privatePreview.headers()["cache-control"]).toContain("no-store");
    const invoice = await request.get("/api/invoices/11111111-1111-4111-8111-111111111111/pdf?scope=workspace");
    expect(invoice.status()).toBe(401);
  });

  test("security headers are present", async ({ request }) => {
    const res = await request.get("/en/login");
    expect(res.headers()["x-frame-options"]).toBe("DENY");
    expect(res.headers()["content-security-policy"]).toContain("default-src 'self'");
  });

  test("cron endpoint rejects unauthenticated calls", async ({ request }) => {
    const res = await request.post("/api/cron/maintenance");
    expect([401, 503]).toContain(res.status());
  });
});

test.describe("signed-in workspace", () => {
  test.skip(
    !process.env.E2E_EMAIL || !process.env.E2E_PASSWORD,
    "Set E2E_EMAIL and E2E_PASSWORD (a seeded workspace user) to run.",
  );

  test("sign in and open leads", async ({ page }) => {
    await page.goto("/en/login");
    await page.getByLabel(/email/i).fill(process.env.E2E_EMAIL!);
    await page.getByLabel(/password/i).fill(process.env.E2E_PASSWORD!);
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page).toHaveURL(/\/en\/app/);
    for (const locale of ["en", "ar"]) {
      await page.goto("/" + locale + "/app/leads");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByRole("main")).toHaveAttribute("data-optimus-content", "module");
      await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
      await expect(page.locator("header [data-status]")).toHaveCount(0);
      await expect(page.locator("header [data-shell-search]")).toBeVisible();
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
        .toBeLessThanOrEqual(1);
    }
  });
});

test.describe("authorized organization owner read-only experience", () => {
  test.skip(
    !process.env.E2E_OWNER_EMAIL || !process.env.E2E_OWNER_PASSWORD,
    "Use only a seeded, isolated owner fixture with role and module coverage.",
  );
  test("owner can open new workspace views in both locales without page overflow", async ({ page }) => {
    await page.goto("/en/login");
    await page.getByLabel(/email/i).fill(process.env.E2E_OWNER_EMAIL!);
    await page.getByLabel(/password/i).fill(process.env.E2E_OWNER_PASSWORD!);
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page).toHaveURL(/\/en\/app/);
    for (const locale of ["en", "ar"]) {
      for (const route of [
        "",
        "leads",
        "contacts",
        "companies",
        "deals",
        "products",
        "quotations",
        "activities",
        "calendar",
        "my-day",
        "approvals",
        "help",
        "billing",
        "profile",
        "security",
        "performance",
        "reports/forecast",
        "reports/aging",
        "reports/builder",
        "leads/aging",
        "branches",
        "products/price-lists",
        "setup",
        "setup?mode=guided",
        "documents",
        "settings/data",
      ]) {
        const destination = `/${locale}/app${route ? "/" + route : ""}`;
        await page.goto(destination);
        expect(new URL(page.url()).pathname).toBe(destination.split("?")[0]);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(page.locator("[data-feedback=error]")).toHaveCount(0);
        const copy = locale === "ar" ? ar : en;
        for (const failure of [
          copy.errors.errorTitle,
          copy.dashboard.loadError,
          copy.leads.listLoadError,
          copy.workspaceSetup.unavailable,
          copy.workspaceDocuments.loadError,
          copy.workspaceForecast.unavailable,
          copy.workspaceInvoices.loadError,
          copy.workspacePriceLists.unavailable,
          copy.pipelineStageTiming.unavailable,
          copy.workspaceLeadAge.unavailable,
        ]) {
          await expect(page.getByText(failure, { exact: true })).toHaveCount(0);
        }
        await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
        await expect
          .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
          .toBeLessThanOrEqual(1);
      }
    }
  });
});
