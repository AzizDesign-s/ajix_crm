"use client";

import { Breadcrumb, LinkTabs } from "@/components/ui/page-header";
import { usePathname } from "@/i18n/navigation";
import type { SectionNavEntry } from "./section-nav-model";
import { sectionNavFor } from "./section-nav-path";

/** Where the reader is inside a module, and the module's other pages they may open. */
export function WorkspaceSectionNav({ sections }: { sections: readonly SectionNavEntry[] }) {
  const pathname = usePathname();
  const { trail, tabs } = sectionNavFor(sections, pathname);
  if (!trail.length && !tabs.length) return null;
  return (
    <div className="print:hidden">
      <Breadcrumb items={trail} />
      {tabs.length ? <LinkTabs active={pathname} tabs={tabs} /> : null}
    </div>
  );
}
