import { expect, test } from "@playwright/test";
test.use({ storageState: { cookies: [], origins: [] } });
for (const cfg of [
  { locale: "en", dir: "ltr", title: "Restricted workspace", login: "Sign in to continue" },
  { locale: "ar", dir: "rtl", title: "مساحة العمل المقيّدة", login: "سجّل الدخول للمتابعة" },
]) {
  test("signed-out restricted entry shows only the localized sign-in state: " + cfg.locale, async ({ page }) => {
    await page.goto("/" + cfg.locale + "/restricted?workspace=00000000-0000-4000-8000-000000000001");
    const main = page.getByRole("main");
    await expect(page.locator("html")).toHaveAttribute("dir", cfg.dir);
    await expect(main.getByRole("heading", { name: cfg.title, exact: true, level: 1 })).toBeVisible();
    await expect(main.getByText(cfg.login, { exact: true })).toBeVisible();
    await expect(main.locator('a[href*="/app/"],a[href*="/admin/"]')).toHaveCount(0);
    await expect(main.locator('a[href$="/login"]')).toBeVisible();
  });
}

for (const locale of ["en", "ar"]) {
  test("restricted invitation signed out never exposes a token input or signup: " + locale, async ({ page }) => {
    await page.goto("/" + locale + "/restricted/accept#rl_" + "0".repeat(64));
    await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(main.locator('input[type="password"]')).toHaveCount(0);
    await expect(main.locator('a[href*="/login?next="]')).toBeVisible();
    await expect(main.locator('a[href*="rl_"]')).toHaveCount(0);
    await expect(main.locator('a[href*="signup"],a[href*="register"]')).toHaveCount(0);
  });
}
