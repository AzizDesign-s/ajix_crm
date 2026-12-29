"use client";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { Link } from "@/i18n/navigation";
import { setActiveOrganization, setDefaultWorkspace } from "@/features/shell/actions";
import { cn } from "@/lib/utils";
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
        <EmptyState
          title={t("empty")}
          action={
            <Link href="/" className={buttonClass("outline")}>
              {t("home")}
            </Link>
          }
        />
      </Card>
    );
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {choices.map((choice) => (
          <Card key={choice.id} className={cn("grid", choice.id === currentId && "ring-2 ring-action")}>
            <CardBody className="grid content-between gap-5">
              <div className="flex items-center gap-3">
                <Avatar name={choice.name} src={choice.logoUrl} size="lg" />
                <div className="min-w-0">
                  <h2 className="font-semibold wrap-anywhere">{choice.name}</h2>
                  <p className="truncate text-xs text-muted">{choice.role}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Badge tone={choice.access === "read" ? "amber" : "green"}>
                  {choice.access === "read" ? t("readOnly") : t("active")}
                </Badge>
                {choice.id === currentId ? <Badge tone="blue">{t("current")}</Badge> : null}
                {choice.isDefault ? <Badge>{t("defaultBadge")}</Badge> : null}
                {choice.isRecent ? <Badge>{t("recent")}</Badge> : null}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button disabled={pending} onClick={() => open(choice.id)}>
                  {t("open")}
                </Button>
                <Button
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
      {currentId ? (
        <div>
          <Link href="/app" className={buttonClass("ghost")}>
            {t("back")}
          </Link>
        </div>
      ) : null}
    </>
  );
}
