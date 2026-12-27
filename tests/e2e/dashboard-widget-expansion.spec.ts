import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
const en = JSON.parse(
  readFileSync(new URL("../../src/messages/en.json", import.meta.url), "utf8"),
) as typeof import("../../src/messages/en.json");
const ar = JSON.parse(
  readFileSync(new URL("../../src/messages/ar.json", import.meta.url), "utf8"),
) as typeof import("../../src/messages/ar.json");

test.describe("dashboard widget expansion", () => {
  test.skip(
    !process.env.E2E_OWNER_EMAIL || !process.env.E2E_OWNER_PASSWORD,
    "Use only a seeded, isolated owner fixture with role and module coverage.",
  );
  test("expand a visible widget, return by keyboard, preserve layout in both locales", async ({ page }) => {
    await page.goto("/en/login");
    await page.getByLabel(/email/i).fill(process.env.E2E_OWNER_EMAIL!);
    await page.getByLabel(/password/i).fill(process.env.E2E_OWNER_PASSWORD!);
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page).toHaveURL(/\/en\/app/);

    for (const [locale, copy] of [
      ["en", en],
      ["ar", ar],
    ] as const) {
      await page.goto(`/${locale}/app`);
      const choose = page.getByLabel(copy.dashboardFocus.choose, { exact: true });
      const expand = page.getByRole("button", { name: copy.dashboardFocus.expand, exact: true });
      const back = page.getByRole("button", { name: copy.dashboardFocus.back, exact: true });
      await expect(choose).toBeVisible();
      await expect(expand).toBeDisabled();
      const options = await choose
        .locator("option")
        .evaluateAll((items) =>
          items.map((item) => ({ value: (item as HTMLOptionElement).value, label: item.textContent ?? "" })),
        );
      const first = options.find((item) => item.value !== "");
      expect(first).toBeDefined();
      const savedBefore = await page.evaluate(() =>
        Object.keys(localStorage)
          .filter((key) => key.startsWith("ajix-workspace-dashboard:"))
          .map((key) => [key, localStorage.getItem(key)]),
      );
      await choose.selectOption(first!.value);
      await expand.focus();
      await page.keyboard.press("Enter");
      await expect(back).toBeFocused();
      await expect(
        page.getByRole("region", { name: copy.dashboardFocus.expanded.replace("{widget}", first!.label), exact: true }),
      ).toBeVisible();
      await expect(choose).toHaveCount(0);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
        .toBeLessThanOrEqual(1);
      await page.keyboard.press("Enter");
      await expect(expand).toBeFocused();
      await expect(choose).toHaveValue(first!.value);
      expect(
        await page.evaluate(() =>
          Object.keys(localStorage)
            .filter((key) => key.startsWith("ajix-workspace-dashboard:"))
            .map((key) => [key, localStorage.getItem(key)]),
        ),
      ).toEqual(savedBefore);
      await expand.click();
      await expect(back).toBeVisible();
      await page.reload();
      await expect(choose).toBeVisible();
      await expect(back).toHaveCount(0);
    }
  });

  test("named account dashboard layouts load only on explicit open in both locales", async ({ page }) => {
    await page.goto("/en/login");
    await page.getByLabel(/email/i).fill(process.env.E2E_OWNER_EMAIL!);
    await page.getByLabel(/password/i).fill(process.env.E2E_OWNER_PASSWORD!);
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page).toHaveURL(/\/en\/app/);
    for (const [locale, copy] of [
      ["en", en],
      ["ar", ar],
    ] as const) {
      await page.goto(`/${locale}/app`);
      const customize = page.getByRole("button", { name: copy.dashboard.customizeWidgets, exact: true });
      await customize.click();
      const account = copy.workspaceNamedAccountDashboards;
      await expect(page.getByText(account.description, { exact: true })).toHaveCount(0);
      await page.getByRole("button", { name: account.menu, exact: true }).click();
      await expect(page.getByText(account.description, { exact: true })).toBeVisible();
      await expect(page.getByText(account.loading, { exact: true })).toHaveCount(0);
      await expect(page.getByText(account.unavailable, { exact: true })).toHaveCount(0);
      // Read-only fixture acceptance: no actual Save/Delete or account preference mutation.
      const close = page.getByRole("button", { name: account.hide, exact: true });
      await expect(close).toBeVisible();
      await close.click();
      await expect(page.getByText(account.description, { exact: true })).toHaveCount(0);
      await page.getByRole("button", { name: copy.dashboardPreviewEdit.cancel, exact: true }).click();
      await expect(customize).toBeVisible();
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
        .toBeLessThanOrEqual(1);
    }
  });
});
