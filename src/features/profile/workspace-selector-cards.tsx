"use client";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { setActiveOrganization, setDefaultWorkspace } from "@/features/shell/actions";
import type { SelectorChoice } from "@/lib/auth/workspace-selector-preference-model";
export function WorkspaceSelectorCards({ choices, currentId }: { choices: SelectorChoice[]; currentId?: string }) {
  const locale = useLocale(),
    t = useTranslations("workspaceSelectorPreferences"),
    router = useRouter();
  const [pending, transition] = useTransition();
  const open = (id: string) =>
    transition(async () => {
      const result = await setActiveOrganization(id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      router.push(`/${locale}/app`);
      router.refresh();
    });
  const prefer = (id: string | null) =>
    transition(async () => {
      const result = await setDefaultWorkspace(id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(t("saved"));
      router.refresh();
    });
  if (!choices.length)
    return (
      <Card>
        <CardBody>
          <p>{t("empty")}</p>
          <Link href="/" className={buttonClass("outline", "sm")}>
            {t("home")}
          </Link>
        </CardBody>
      </Card>
    );
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {choices.map((choice) => (
          <Card key={choice.id}>
            <CardBody className="space-y-4">
              <div className="flex items-center gap-3">
                <Avatar name={choice.name} src={choice.logoUrl} size="lg" />
                <div className="min-w-0">
                  <p className="truncate font-semibold">{choice.name}</p>
                  <p className="truncate text-xs text-muted">{choice.role}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-1">
                <Badge>{choice.access === "read" ? t("readOnly") : t("active")}</Badge>
                {choice.id === currentId ? <Badge>{t("current")}</Badge> : null}
                {choice.isDefault ? <Badge>{t("defaultBadge")}</Badge> : null}
                {choice.isRecent ? <Badge>{t("recent")}</Badge> : null}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={pending} onClick={() => open(choice.id)}>
                  {t("open")}
                </Button>
                <Button
                  size="sm"
                  disabled={pending}
                  variant="outline"
                  onClick={() => prefer(choice.isDefault ? null : choice.id)}
                >
                  {choice.isDefault ? t("clearDefault") : t("setDefault")}
                </Button>
              </div>
            </CardBody>
          </Card>
        ))}
      </div>
      <Link href="/app" className={buttonClass("ghost", "sm")}>
        {t("back")}
      </Link>
    </>
  );
}
