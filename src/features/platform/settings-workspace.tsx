import { ChevronRight, Settings2, ShieldCheck, UserRound } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { settingsWorkspaceCopy, type SettingsWorkspaceGroup } from "./settings-workspace-model";

const icons = { platform: Settings2, people: ShieldCheck, personal: UserRound };

export function SettingsWorkspaceOverview({ locale, groups }: { locale: string; groups: SettingsWorkspaceGroup[] }) {
  const c = settingsWorkspaceCopy(locale);
  return (
    <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
      {groups.map((group) => {
        const Icon = icons[group.key];
        return (
          <Card key={group.key} className="min-w-0 border-t-2 border-t-primary/40">
            <CardHeader
              title={
                <span className="flex items-center gap-2.5">
                  <span className="grid size-8 place-items-center rounded-lg bg-primary-soft text-primary">
                    <Icon aria-hidden className="size-4" />
                  </span>
                  {group.label}
                </span>
              }
              description={c[group.key]}
            />
            <CardBody className="p-2">
              <ul>
                {group.links.map((entry) => (
                  <li key={entry.key}>
                    <Link
                      href={entry.href}
                      className="group flex min-h-12 items-center justify-between gap-3 rounded-lg px-3 py-2.5 hover:bg-surface-muted focus-visible:bg-surface-muted"
                    >
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-foreground">{entry.label}</span>
                        <span className="mt-0.5 block text-xs text-muted">{c.explain[entry.key]}</span>
                      </span>
                      <ChevronRight
                        aria-hidden
                        className="size-4 shrink-0 text-muted group-hover:text-primary rtl:rotate-180"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>
        );
      })}
    </div>
  );
}
