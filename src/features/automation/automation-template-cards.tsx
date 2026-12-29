import { ArrowRight, CheckCircle2, CheckSquare, Flame, TimerReset, type LucideIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { automationTemplates, type AutomationTemplate } from "./automation-templates";

const icons: Record<AutomationTemplate, LucideIcon> = {
  leadFollowUp: CheckSquare,
  highValueLead: Flame,
  overdueTask: TimerReset,
};

/** Ready-made starting points. Each opens in the builder, switched off. */
export async function AutomationTemplateCards({ active }: { active?: AutomationTemplate | null }) {
  const t = await getTranslations("automation");
  return (
    <nav aria-label={t("templates")}>
      <h2 className="mb-3 text-base font-semibold">{t("templates")}</h2>
      <ul className="grid gap-3 sm:grid-cols-3">
        {(Object.keys(automationTemplates) as AutomationTemplate[]).map((key, index) => {
          const Icon = icons[key];
          const current = key === active;
          return (
            <li key={key}>
              <Link
                href={"/app/automation/new?template=" + key}
                aria-current={current ? "page" : undefined}
                data-kpi={index + 1}
                className={cn(
                  "stat-card group flex h-full items-start gap-3 rounded-xl border border-border bg-surface p-4 shadow-xs",
                  current && "border-action ring-1 ring-action",
                )}
              >
                <span aria-hidden className="kpi-chip grid size-9 shrink-0 place-items-center rounded-lg text-subtle">
                  <Icon className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{t(`templateNames.${key}`)}</span>
                  <span className="mt-0.5 block text-13 text-muted">{t(`templateHints.${key}`)}</span>
                </span>
                {current ? (
                  <CheckCircle2 aria-hidden className="size-4 shrink-0 text-primary" />
                ) : (
                  <ArrowRight
                    aria-hidden
                    className="size-4 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none rtl:rotate-180 rtl:group-hover:-translate-x-0.5"
                  />
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
