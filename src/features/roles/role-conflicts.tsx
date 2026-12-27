"use client";

import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import type { RoleConflict } from "./role-conflicts-model";

export function RoleConflicts({
  conflicts,
  labels,
  onFix,
}: {
  conflicts: RoleConflict[];
  labels: ReadonlyMap<string, string>;
  onFix?: (fix: NonNullable<RoleConflict["fix"]>) => void;
}) {
  const t = useTranslations("roleConflicts");
  const label = (key: string | undefined) => (key ? (labels.get(key) ?? key) : "");
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody>
        {conflicts.length ? (
          <ul className="divide-y divide-border" aria-live="polite">
            {conflicts.map((conflict) => (
              <li
                key={conflict.kind + conflict.subject}
                className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={conflict.blocking ? "red" : "amber"}>
                      {t(conflict.blocking ? "blocking" : "noEffect")}
                    </Badge>
                    <span className="font-medium break-words">{label(conflict.subject)}</span>
                  </div>
                  <p className="text-muted">{t(`kinds.${conflict.kind}`, { related: label(conflict.related) })}</p>
                </div>
                {conflict.fix && onFix ? (
                  <Button size="sm" variant="outline" type="button" onClick={() => onFix(conflict.fix!)}>
                    {t(conflict.fix.type === "grant" ? "fixGrant" : "fixRule")}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">{t("none")}</p>
        )}
      </CardBody>
    </Card>
  );
}
