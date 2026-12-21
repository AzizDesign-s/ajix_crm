import {
  Bell,
  ChevronRight,
  Globe2,
  KeyRound,
  Palette,
  Receipt,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
  UsersRound,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { SectionHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import {
  settingsWorkspaceCopy,
  type SettingsWorkspaceGroup,
  type SettingsWorkspaceId,
} from "./settings-workspace-model";

const icons = { platform: Settings2, people: ShieldCheck, personal: UserRound };
const entryIcons: Partial<Record<SettingsWorkspaceId, typeof UserRound>> = {
  profile: UserRound,
  appearance: Palette,
  notifications: Bell,
  general: Settings2,
  branding: Palette,
  regional: Globe2,
  business: Receipt,
  advanced: SlidersHorizontal,
  users: UsersRound,
  roles: KeyRound,
  security: ShieldCheck,
};

export function SettingsWorkspaceOverview({ locale, groups }: { locale: string; groups: SettingsWorkspaceGroup[] }) {
  const c = settingsWorkspaceCopy(locale);
  return (
    <div className="grid min-w-0 gap-6 sm:gap-8">
      {groups.map((group) => {
        const Icon = icons[group.key];
        return (
          <Card key={group.key} className="min-w-0 p-4 sm:p-6">
            <section id={"settings-" + group.key} aria-label={group.label} className="scroll-mt-24">
              <SectionHeader
                className="mb-4"
                title={
                  <span className="inline-flex items-center gap-2">
                    <Icon aria-hidden className="size-4 text-primary" />
                    {group.label}
                  </span>
                }
                description={c[group.key]}
              />
              <ul className="grid min-w-0 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {group.links.map((entry) => {
                  const EntryIcon = entryIcons[entry.key] ?? Settings2;
                  return (
                    <li key={entry.key} className="min-w-0">
                      <Link
                        href={entry.href}
                        className="group flex h-full min-h-[4.75rem] items-start gap-3 rounded-lg border border-border bg-surface-muted/40 p-3 transition-colors hover:border-primary/40 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-ring sm:p-4"
                      >
                        <span className="grid size-8 shrink-0 place-items-center rounded-md bg-primary-soft text-primary-soft-foreground">
                          <EntryIcon aria-hidden className="size-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm leading-snug font-semibold break-words text-foreground">
                            {entry.label}
                          </span>
                          <span className="mt-1 block text-xs leading-relaxed break-words text-muted">
                            {c.explain[entry.key]}
                          </span>
                        </span>
                        <ChevronRight
                          aria-hidden
                          className="mt-1 size-4 shrink-0 text-muted group-hover:text-primary rtl:rotate-180"
                        />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          </Card>
        );
      })}
    </div>
  );
}
