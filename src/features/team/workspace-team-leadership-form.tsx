"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/controls";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { setWorkspaceTeamLeader } from "./workspace-team-leadership-action";

import type { Leadership } from "./workspace-team-leadership";

export function WorkspaceTeamLeadershipForm({ id, data }: { id: string; data: Leadership }) {
  const t = useTranslations("workspaceTeamLeadership");
  const { run, pending } = useAction();
  const [choice, setChoice] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const candidates = data.candidates.slice(0, 50).filter((c) => c.id !== data.leader_id);
  const options = [
    ...(data.current ? [{ value: "remove", label: t("remove") }] : []),
    ...candidates.map(({ id, name }) => ({ value: id, label: name ?? t("unnamed", { id: id.slice(0, 8) }) })),
  ];
  const eligible = options.some((o) => o.value === choice);
  return (
    <div className="space-y-4">
      <div className="flex min-w-0 items-center gap-3 rounded-xl bg-surface-muted p-4">
        {data.current ? (
          <span aria-hidden>
            <Avatar name={data.leader_name} size="lg" />
          </span>
        ) : null}
        <dl className="min-w-0">
          <dt className="text-xs text-muted">{t("current")}</dt>
          <dd className="mt-0.5 text-base font-semibold break-words">
            <bdi>{data.current ? (data.leader_name ?? t("unavailableName")) : t("none")}</bdi>
          </dd>
        </dl>
      </div>
      {!options.length ? (
        <p className="text-sm text-muted">{t("noCandidates")}</p>
      ) : (
        <>
          <FormField label={t("choose")}>
            <Select
              value={choice}
              placeholder={t("select")}
              options={options}
              onChange={(e) => {
                setChoice(e.target.value);
                setConfirmed(false);
              }}
              disabled={pending}
            />
          </FormField>
          {data.candidates.length > 50 ? <p className="text-xs text-muted">{t("limited")}</p> : null}
          <Checkbox
            label={t("confirm")}
            checked={confirmed}
            disabled={!eligible || pending}
            onCheckedChange={(v) => setConfirmed(v === true)}
          />
          <Button
            disabled={!eligible || !confirmed}
            loading={pending}
            onClick={() =>
              void run(
                () => setWorkspaceTeamLeader({ team: id, leader: choice === "remove" ? null : choice, confirmed }),
                {
                  refresh: true,
                  onSuccess: () => {
                    setChoice("");
                    setConfirmed(false);
                  },
                },
              )
            }
          >
            {t("save")}
          </Button>
        </>
      )}
    </div>
  );
}
