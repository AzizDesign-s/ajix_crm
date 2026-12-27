"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { previewRestrictedMemberChange, submitRestrictedMemberChange } from "./restricted-member-license-actions";
import { copy, type RestrictedMemberChoice } from "./restricted-member-license-model";

type Target = "full" | "lite" | "billing" | "revoke";

export function RestrictedMemberLicenseEditor({
  organization,
  subscription,
  locale,
  members,
  runtimeEnabled,
}: {
  organization: string;
  subscription: string;
  locale: string;
  members: RestrictedMemberChoice[];
  runtimeEnabled: boolean;
}) {
  const text = locale === "ar" ? copy.ar : copy.en;
  const router = useRouter();
  const [id, setId] = useState("");
  const [target, setTarget] = useState<Target | "">("");
  const [grantTasks, setGrantTasks] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [approval, setApproval] = useState<string | null>(null);
  const [status, setStatus] = useState<keyof typeof text.states | null>(null);
  const [pending, transition] = useTransition();
  const member = members.find((item) => item.id === id);
  const choices: readonly Target[] = member?.license_key === "full" ? ["lite", "billing"] : ["full", "revoke"];
  const done = status === "changed" || status === "revoked";
  const valid =
    !!member && !!target && choices.includes(target) && (runtimeEnabled || !["lite", "billing"].includes(target));
  const selectClass = "w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm";
  function resetPreview() {
    setStatus(null);
    setApproval(null);
    setConfirmed(false);
  }
  function check() {
    if (!member || !target || !valid) return;
    setConfirmed(false);
    transition(async () => {
      const result = await previewRestrictedMemberChange({
        organizationId: organization,
        subscriptionId: subscription,
        membershipId: member.id,
        expectedLicense: member.license_key,
        next: target,
        allowStatusUpdate: grantTasks,
      });
      setApproval("approval" in result ? (result.approval ?? null) : null);
      setStatus(result.status);
    });
  }
  function submit() {
    if (!member || !target || !valid || !confirmed || status !== "ready") return;
    transition(async () => {
      const result = await submitRestrictedMemberChange({
        organizationId: organization,
        subscriptionId: subscription,
        membershipId: member.id,
        expectedLicense: member.license_key,
        next: target,
        allowStatusUpdate: grantTasks,
        approval,
        confirmed: true,
      });
      setConfirmed(false);
      setApproval(null);
      setStatus(result);
      if (result === "changed" || result === "revoked") {
        setId("");
        setTarget("");
        setGrantTasks(false);
        router.refresh();
      }
    });
  }

  return (
    <Card>
      <CardHeader title={text.title} description={text.summary} />
      <CardBody className="space-y-4">
        {!runtimeEnabled ? <p className="text-sm text-muted">{text.off}</p> : null}
        {!members.length && !done ? <p className="text-sm text-muted">{text.noMembers}</p> : null}
        {members.length > 0 && !done ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1.5 text-sm font-medium">
                <span>{text.member}</span>
                <select
                  className={selectClass}
                  value={id}
                  disabled={pending}
                  onChange={(event) => {
                    setId(event.target.value);
                    setTarget("");
                    setGrantTasks(false);
                    resetPreview();
                  }}
                >
                  <option value="">{text.select}</option>
                  {members.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name || text.unnamed} · {text[item.license_key]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1.5 text-sm font-medium">
                <span>{text.destination}</span>
                <select
                  className={selectClass}
                  value={target}
                  disabled={!member || pending}
                  onChange={(event) => {
                    setTarget(event.target.value as Target | "");
                    setGrantTasks(false);
                    resetPreview();
                  }}
                >
                  <option value="">{text.chooseDestination}</option>
                  {choices.map((option) => (
                    <option
                      key={option}
                      value={option}
                      disabled={!runtimeEnabled && (option === "lite" || option === "billing")}
                    >
                      {text[option]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {members.length === 100 ? <p className="text-xs text-muted">{text.bounded}</p> : null}
            {target ? <p className="text-sm text-muted">{text.effects[target]}</p> : null}
            {target === "lite" ? (
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={grantTasks}
                  disabled={pending}
                  onChange={(event) => {
                    setGrantTasks(event.target.checked);
                    resetPreview();
                  }}
                />
                {text.updateTasks}
              </label>
            ) : null}
            <Button type="button" variant="outline" onClick={check} disabled={!valid || pending}>
              {text.preview}
            </Button>
            {status === "ready" ? (
              <div className="grid justify-items-start gap-3 rounded-lg border border-border p-3">
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    disabled={pending}
                    onChange={(event) => setConfirmed(event.target.checked)}
                  />
                  {text.acknowledge}
                </label>
                <Button
                  type="button"
                  variant={target === "revoke" ? "danger" : "primary"}
                  onClick={submit}
                  disabled={!confirmed || pending}
                >
                  {text.submit}
                </Button>
              </div>
            ) : null}
          </>
        ) : null}
        <div role="status" aria-live="polite" className="text-sm">
          {status ? text.states[status] : null}
        </div>
        {done ? (
          <Button type="button" variant="outline" onClick={resetPreview}>
            {text.clear}
          </Button>
        ) : null}
      </CardBody>
    </Card>
  );
}
