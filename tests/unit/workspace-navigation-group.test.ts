import { expect, test } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { isNavigationGroupExpanded, WorkspaceNavigationGroup } from "@/components/layouts/workspace-navigation-group";

test("groups begin expanded and can be deliberately closed on the current route", () => {
  expect(isNavigationGroupExpanded(null, true, "/app/leads", false)).toBe(true);
  expect(isNavigationGroupExpanded({ closed: true, pathname: "/app/leads" }, true, "/app/leads", false)).toBe(false);
});

test("route changes reopen the active group but not an unrelated closed group", () => {
  const state = { closed: true, pathname: "/app/leads" };
  expect(isNavigationGroupExpanded(state, true, "/app/deals", false)).toBe(true);
  expect(isNavigationGroupExpanded(state, false, "/app/calendar", false)).toBe(false);
});

test("icon-only rail always preserves the permitted links", () => {
  expect(isNavigationGroupExpanded({ closed: true, pathname: "/app/leads" }, false, "/app/leads", true)).toBe(true);
});

test("expanded disclosure renders a native keyboard-operable button with a matching controlled container", () => {
  const html = renderToStaticMarkup(
    createElement(
      WorkspaceNavigationGroup,
      {
        label: "Sales",
        pathname: "/app/leads",
        active: true,
        rail: false,
      },
      createElement("a", { href: "/app/leads" }, "Leads"),
    ),
  );
  expect(html).toContain('<button type="button" aria-expanded="true"');
  const controls = html.match(/aria-controls="([^"]+)"/)?.[1];
  expect(controls).toBeTruthy();
  expect(html).toContain(`id="${controls}"`);
  expect(html).toContain('href="/app/leads"');
});

test("rail has no disclosure button and retains accessible links", () => {
  const html = renderToStaticMarkup(
    createElement(
      WorkspaceNavigationGroup,
      {
        label: "Sales",
        pathname: "/app/leads",
        active: true,
        rail: true,
      },
      createElement("a", { href: "/app/leads" }, "Leads"),
    ),
  );
  expect(html).not.toContain("<button");
  expect(html).toContain('href="/app/leads"');
});
