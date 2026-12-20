import { expect, test } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] } });

test("V2 pages require a signed-in platform session in both languages", async ({ page }) => {
  for (const [locale, area] of [
    ["en", "automation"],
    ["en", "billing/payments/reconcile"],
    ["en", "help"],
    ["ar", "security"],
    ["ar", "search"],
  ]) {
    const target = "/" + locale + "/admin/" + area;
    await page.goto(target);
    const redirected = new URL(page.url());
    expect(redirected.pathname).toBe("/" + locale + "/login");
    expect(redirected.searchParams.get("next")).toBe(target);
    await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
  }
});

test("V2 exports never return CSV to a signed-out client", async ({ request }) => {
  for (const path of ["/api/admin/billing.csv", "/api/admin/audit.csv"]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect([401, 403]).toContain(response.status());
    expect(response.headers()["content-type"] ?? "").not.toMatch(/text\/csv/i);
  }
});
