"use client";

import { useTranslations } from "next-intl";
import { Breadcrumb, LinkTabs } from "@/components/ui/page-header";
import dashboardShell from "@/components/layouts/dashboard-shell.module.css";
import { usePathname } from "@/i18n/navigation";
import type { SectionNavEntry } from "./section-nav-model";
import { sectionNavFor } from "./section-nav-path";

/** Where the reader is inside a module, and the module's other pages they may open. */
export function WorkspaceSectionNav({ sections }: { sections: readonly SectionNavEntry[] }) {
  const pathname = usePathname();
  const t = useTranslations("sectionNav");
  const { trail, tabs } = sectionNavFor(sections, pathname);
  if (!trail.length && !tabs.length) return null;
  // The tabs already say where the reader is, so the trail is for the pages that have no tab.
  return (
    <div className={dashboardShell.sectionNav}>
      {tabs.length ? (
        <LinkTabs label={t("sections")} active={pathname} tabs={tabs} className="mb-0 border-b-0" />
      ) : (
        <Breadcrumb items={trail} className="mb-0 py-3" />
      )}
    </div>
  );
}
