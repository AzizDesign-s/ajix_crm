import type { SectionNavEntry } from "./section-nav-model";

const record = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const matches = (path: string, pathname: string) =>
  path === pathname || (path.includes("*") && new RegExp("^" + path.replace("*", record) + "$", "i").test(pathname));

/** The trail and the tabs for one address. Unknown addresses get neither. */
export function sectionNavFor(sections: readonly SectionNavEntry[], pathname: string) {
  for (const section of sections) {
    const page = section.pages.find(({ path }) => matches(path, pathname));
    if (!page && section.area !== pathname) continue;
    const tabs = [
      { key: section.area, label: section.label, href: section.area },
      ...section.pages.filter(({ tab }) => tab).map(({ path, label }) => ({ key: path, label, href: path })),
    ];
    return {
      trail: page ? [{ label: section.label, href: section.area }, { label: page.label }] : [],
      tabs: tabs.length > 1 && tabs.some(({ key }) => key === pathname) ? tabs : [],
    };
  }
  return { trail: [], tabs: [] };
}
