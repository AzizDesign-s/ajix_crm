import { expect, test } from "@playwright/test";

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
    await page
      .getByRole("group", { name: "Theme", exact: true })
      .getByRole("button", { name: "Dark", exact: true })
      .click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page
      .getByRole("group", { name: "Language", exact: true })
      .getByRole("button", { name: "العربية", exact: true })
      .click();
    await expect(page).toHaveURL(/\/ar\/login\?next=/);
    expect(new URL(page.url()).searchParams.get("next")).toBe("/en/app");
    expect(new URL(page.url()).hash).toBe("#resume");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("html")).toHaveClass(/dark/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  });

  test("protected areas redirect to login", async ({ page }) => {
    await page.goto("/en/app/leads");
    await expect(page).toHaveURL(/\/en\/login\?next=/);
    await page.goto("/en/admin");
    await expect(page).toHaveURL(/\/en\/login\?next=/);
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
