"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { CardBody } from "@/components/ui/card";
import { updateRestrictedCapacityInquiry } from "./restricted-capacity-inquiry-actions";
import { capacityInquiryCopy, type RestrictedCapacityInquiryView } from "./restricted-capacity-inquiry-model";

type Outcome = "cancel" | "reviewed" | "declined";
export function RestrictedCapacityInquiryControls({
  organization,
  locale,
  mode,
  canManage,
  data,
}: {
  organization: string;
  locale: string;
  mode: "workspace" | "platform";
  canManage: boolean;
  data: RestrictedCapacityInquiryView;
}) {
  const c = capacityInquiryCopy(locale);
  const router = useRouter();
  const [license, setLicense] = useState<"lite" | "billing">("lite");
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState<{ request: string; intent: Outcome } | null>(null);
  const allowed: readonly Outcome[] = mode === "workspace" ? ["cancel"] : ["reviewed", "declined"];
  const run = (payload: object) => {
    setNotice("");
    start(async () => {
      try {
        const result = await updateRestrictedCapacityInquiry({
          organization,
          subscription: data.subscription_id,
          ...payload,
        });
        setNotice(c.results[result]);
        setConfirm(null);
        router.refresh();
      } catch {
        setNotice(c.results.unavailable);
      }
    });
  };

  return (
    <CardBody className="space-y-4">
      {mode === "workspace" && canManage && data.version ? (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            const quantity = license === "billing" ? 1 : Number(new FormData(event.currentTarget).get("quantity"));
            run({ intent: "submit", version: data.version, license, quantity });
          }}
        >
          <label className="min-w-40 flex-1 space-y-1 text-sm">
            <span>{c.type}</span>
            <Select
              value={license}
              disabled={pending}
              onChange={(event) => setLicense(event.target.value as "lite" | "billing")}
              options={[
                { value: "lite", label: c.lite },
                { value: "billing", label: c.billing },
              ]}
            />
          </label>
          <label className="min-w-24 flex-1 space-y-1 text-sm">
            <span>{c.total}</span>
            <Input
              key={license}
              name="quantity"
              type="number"
              min={1}
              max={license === "billing" ? 1 : 100000}
              defaultValue={1}
              readOnly={license === "billing"}
              required
              dir="ltr"
            />
          </label>
          <Button type="submit" disabled={pending}>
            {c.request}
          </Button>
        </form>
      ) : null}
      {data.rows.length ? (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {data.rows.map((row) => (
            <li key={row.id} className="space-y-2 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">
                  {c[row.license_key]} · {new Intl.NumberFormat(locale).format(row.requested_total)}
                </span>
                <Badge>{c.states[row.status]}</Badge>
                {!row.current_version ? <Badge>{c.oldVersion}</Badge> : null}
                <time className="text-xs text-muted" dateTime={row.requested_at}>
                  {new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(
                    new Date(row.requested_at),
                  )}
                </time>
              </div>
              {canManage && row.status === "pending" && (row.current_version || mode === "workspace") ? (
                <div className="flex flex-wrap gap-2">
                  {confirm?.request === row.id ? (
                    <>
                      <Button variant="outline" size="sm" disabled={pending} onClick={() => setConfirm(null)}>
                        {c.back}
                      </Button>
                      <Button size="sm" disabled={pending} onClick={() => run(confirm)}>
                        {c.confirm}: {c[confirm.intent]}
                      </Button>
                    </>
                  ) : (
                    allowed.map((intent) => (
                      <Button
                        key={intent}
                        size="sm"
                        variant="outline"
                        disabled={pending}
                        onClick={() => setConfirm({ request: row.id, intent })}
                      >
                        {c[intent]}
                      </Button>
                    ))
                  )}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{c.noItems}</p>
      )}
      <div role="status" aria-live="polite" className="text-sm">
        {notice}
      </div>
    </CardBody>
  );
}
