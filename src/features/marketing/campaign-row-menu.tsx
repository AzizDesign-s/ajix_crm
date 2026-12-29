"use client";

import { CalendarDays, CircleDollarSign, Ellipsis, Flag, PencilLine, UserCog } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu } from "@/components/ui/overlay";
import { useRouter } from "@/i18n/navigation";

const icons = {
  manage: UserCog,
  metadataEdit: PencilLine,
  statusEdit: Flag,
  dateEdit: CalendarDays,
  spend: CircleDollarSign,
};
export type CampaignPanel = keyof typeof icons;

/** Everything that can be changed on one campaign. Each choice opens its side panel. */
export function CampaignRowMenu({
  label,
  items,
}: {
  label: string;
  items: { panel: CampaignPanel; label: string; href: string }[];
}) {
  const router = useRouter();
  return (
    <DropdownMenu
      trigger={
        <Button type="button" size="icon-sm" variant="ghost" aria-label={label} title={label}>
          <Ellipsis />
        </Button>
      }
      items={items.map(({ panel, label: text, href }) => {
        const Icon = icons[panel];
        return { label: text, icon: <Icon aria-hidden />, onSelect: () => router.push(href, { scroll: false }) };
      })}
    />
  );
}
