import { getTranslations } from "next-intl/server";

export type RecordSection = "overview" | "activities" | "timeline" | "details" | "attachments";

/** Jump links to the parts of a long record page. */
export async function RecordSectionLinks({ show }: { show: readonly RecordSection[] }) {
  const t = await getTranslations("recordSections");
  return (
    <nav
      data-record-strip=""
      aria-label={t("label")}
      className="mb-4 flex gap-1 overflow-x-auto border-b border-border"
    >
      {show.map((section) => (
        <a
          key={section}
          href={`#record-${section}`}
          className="-mb-px border-b-2 border-transparent px-3 py-2 text-sm whitespace-nowrap text-muted hover:border-primary hover:text-foreground focus-visible:text-foreground"
        >
          {t(section)}
        </a>
      ))}
    </nav>
  );
}
