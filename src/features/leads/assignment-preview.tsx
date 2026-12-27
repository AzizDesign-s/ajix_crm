"use client";

import { startTransition, useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Modal } from "@/components/ui/overlay";
import { previewLeadOwner } from "./assignment-preview-action";
import { assignmentPoolValue, type AssignmentPoolOption } from "./assignment-pool-model";

export function LeadAssignmentPreview({
  org,
  id,
  allowRoundRobin,
  pools = [],
  poolsIncomplete = false,
}: {
  org: string;
  id: string;
  allowRoundRobin?: boolean;
  pools?: AssignmentPoolOption[];
  poolsIncomplete?: boolean;
}) {
  const t = useTranslations("leads.assignmentPreview");
  const [algorithm, setAlgorithm] = useState("least_load");
  const [capacity, setCapacity] = useState("25");
  const [pool, setPool] = useState("");
  const activePool = algorithm === "round_robin" ? pool : "";
  const [state, action, pending] = useActionState(previewLeadOwner.bind(null, org, id), { status: "idle" });
  return (
    <Modal
      title={t("title")}
      description={t("note")}
      trigger={
        <Button type="button" size="sm" variant="outline">
          {t("title")}
        </Button>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (pending) return;
          const submitter = (event.nativeEvent as SubmitEvent).submitter;
          const data = new FormData(event.currentTarget, submitter);
          startTransition(() => action(data));
        }}
        className="space-y-3"
      >
        {allowRoundRobin ? (
          <FormField label={t("strategy")} hint={algorithm === "round_robin" ? t("roundRobinNote") : undefined}>
            <Select
              name="algorithm"
              value={algorithm}
              onChange={(e) => setAlgorithm(e.target.value)}
              options={[
                { value: "least_load", label: t("leastLoad") },
                { value: "round_robin", label: t("roundRobin") },
              ]}
            />
          </FormField>
        ) : null}
        {allowRoundRobin && algorithm === "round_robin" ? (
          <FormField label={t("pool")} hint={poolsIncomplete ? t("poolsUnavailable") : t("poolHint")}>
            <Select
              name="pool"
              value={pool}
              onChange={(e) => setPool(e.target.value)}
              options={[
                { value: "", label: t("poolWorkspace") },
                ...pools.map((unit) => ({
                  value: assignmentPoolValue(unit),
                  label: t(unit.kind === "team" ? "poolTeam" : "poolDepartment", { name: unit.name }),
                })),
              ]}
            />
          </FormField>
        ) : null}
        <FormField label={t("capacity")} hint={t("capacityHint")}>
          <Input
            type="number"
            name="capacity"
            required
            min={1}
            max={500}
            value={capacity}
            onChange={(event) => setCapacity(event.target.value)}
          />
        </FormField>
        <Button type="submit" loading={pending}>
          {t("check")}
        </Button>
        {state.status === "suggested" &&
        state.confirmation?.algorithm === algorithm &&
        state.confirmation.pool === activePool &&
        state.confirmation.ceiling === Number(capacity) ? (
          <div className="space-y-2 rounded-md border border-border p-3">
            <p className="text-sm">{t("confirmNote", { name: state.name })}</p>
            <p className="text-xs text-muted">
              {t("capacity")}: {state.confirmation.ceiling}
            </p>
            <Button type="submit" name="confirm" value="yes" variant="outline" loading={pending}>
              {t("confirm")}
            </Button>
          </div>
        ) : null}
        {state.status !== "idle" ? (
          <p role="status" className="text-sm">
            {state.status === "suggested" ? (
              <>
                {t("candidate")} <bdi>{state.name}</bdi>
              </>
            ) : (
              t(state.status)
            )}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
