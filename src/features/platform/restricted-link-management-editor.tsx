"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { previewRestrictedNewIdentity } from "./restricted-new-identity-action";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { CardBody } from "@/components/ui/card";
import {
  checkRestrictedLinkIssue,
  issueRestrictedMemberLink,
  revokeRestrictedMemberLink,
} from "./restricted-link-management-actions";
import {
  restrictedLinkCopy,
  type RestrictedLinkView,
  type RestrictedLinkAudience,
} from "./restricted-link-management-model";

export function RestrictedLinkManagementEditor({
  organization,
  subscription,
  locale,
  runtimeEnabled,
  data,
  audience = "platform",
}: {
  organization: string;
  subscription: string;
  locale: string;
  runtimeEnabled: boolean;
  data: RestrictedLinkView;
  audience?: RestrictedLinkAudience;
}) {
  const t = restrictedLinkCopy(locale, audience);
  const enrollment = useTranslations("restrictedNewIdentity");
  const [enrollmentNotice, setEnrollmentNotice] = useState<
    Awaited<ReturnType<typeof previewRestrictedNewIdentity>>["workspaceCheck"] | null
  >(null);
  const [kind, setKind] = useState<"lite" | "billing">("lite");
  const [role, setRole] = useState("");
  const [email, setEmail] = useState("");
  const [allowTasks, setAllowTasks] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [pending, start] = useTransition();
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof checkRestrictedLinkIssue>> | null>(null);
  const [oneTime, setOneTime] = useState<{ link: string; expires: string } | null>(null);
  const [notice, setNotice] = useState("");
  const [revoking, setRevoking] = useState<string | null>(null);
  const router = useRouter();
  const args = { organization, subscription, version: data.version, role, license: kind, allowTasks };
  const approval = preview?.status === "ready" && "approval" in preview ? preview.approval : null;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
  const number = new Intl.NumberFormat(locale);
  function reset() {
    setEnrollmentNotice(null);
    setPreview(null);
    setConfirmed(false);
    setNotice("");
  }
  function runPreview() {
    setConfirmed(false);
    setNotice("");
    start(async () => {
      try {
        setPreview(await checkRestrictedLinkIssue(args, audience));
      } catch {
        setNotice(t.issues.unavailable);
      }
    });
  }
  function issue() {
    if (!runtimeEnabled || !confirmed || !approval) return;
    start(async () => {
      try {
        const result = await issueRestrictedMemberLink(
          { ...args, approval, email: email.trim(), confirmed: true },
          audience,
        );
        setConfirmed(false);
        setPreview(null);
        if (result.status === "issued") {
          const path = locale === "ar" ? "/ar/restricted/accept" : "/en/restricted/accept";
          setOneTime({ link: window.location.origin + path + "#" + result.token, expires: result.expires_at });
          setEmail("");
          setNotice("");
        } else setNotice(t.issues[result.status]);
      } catch {
        setNotice(t.issues.unavailable);
      }
    });
  }

  function revoke(id: string) {
    start(async () => {
      try {
        const result = await revokeRestrictedMemberLink({ organization, id, confirmed: true }, audience);
        setNotice(result === "revoked" ? t.states.revoked : t.issues[result]);
        if (result === "revoked") router.refresh();
      } catch {
        setNotice(t.issues.unavailable);
      } finally {
        setRevoking(null);
      }
    });
  }

  return (
    <CardBody className="space-y-4">
      {!runtimeEnabled ? <p className="text-sm text-muted">{t.off}</p> : null}
      <section className="space-y-2 rounded-lg border border-border p-3" aria-label={enrollment("heading")}>
        <h3 className="text-sm font-semibold">{enrollment("heading")}</h3>
        <p className="text-sm text-muted">{enrollment("reason")}</p>
        <p className="text-sm text-muted">{runtimeEnabled ? enrollment("alternative") : enrollment("off")}</p>
        {audience === "platform" && runtimeEnabled && role ? (
          <Button
            size="sm"
            variant="outline"
            type="button"
            disabled={pending}
            onClick={() => {
              setEnrollmentNotice(null);
              start(async () => {
                try {
                  const result = await previewRestrictedNewIdentity(args);
                  setEnrollmentNotice(result.workspaceCheck);
                } catch {
                  setEnrollmentNotice("unavailable");
                }
              });
            }}
          >
            {enrollment("preview")}
          </Button>
        ) : null}
        {enrollmentNotice ? (
          <p role="status" className="text-sm">
            {enrollment(
              enrollmentNotice === "ready" ? "eligible" : enrollmentNotice === "invalid" ? "invalid" : "notEligible",
            )}
          </p>
        ) : null}
      </section>
      {runtimeEnabled && !oneTime ? (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            runPreview();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="space-y-1 text-sm">
              <span>{t.role}</span>
              <Select
                value={role}
                disabled={pending}
                required
                placeholder={t.choose}
                options={data.roles.map((r) => ({ value: r.id, label: r.name }))}
                onChange={(event) => {
                  setRole(event.target.value);
                  reset();
                }}
              />
            </label>
            <label className="space-y-1 text-sm">
              <span>
                {t.lite} / {t.billing}
              </span>
              <Select
                value={kind}
                disabled={pending}
                options={[
                  { value: "lite", label: t.lite },
                  { value: "billing", label: t.billing },
                ]}
                onChange={(event) => {
                  setKind(event.target.value as "lite" | "billing");
                  setAllowTasks(false);
                  reset();
                }}
              />
            </label>
            <label className="space-y-1 text-sm">
              <span>{t.email}</span>
              <Input
                type="email"
                dir="ltr"
                value={email}
                maxLength={254}
                autoComplete="off"
                required
                disabled={pending}
                onChange={(event) => {
                  setEmail(event.target.value);
                  reset();
                }}
              />
            </label>
          </div>
          {kind === "lite" ? (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={allowTasks}
                disabled={pending}
                onChange={(event) => {
                  setAllowTasks(event.target.checked);
                  reset();
                }}
              />
              {t.taskUpdates}
            </label>
          ) : null}
          <Button variant="outline" type="submit" disabled={!role || !email.trim() || pending}>
            {t.review}
          </Button>
          {preview && "capacity" in preview && preview.capacity !== undefined ? (
            <div className="flex flex-wrap gap-2 text-sm">
              <Badge>
                {t.capacity}: {number.format(preview.capacity)}
              </Badge>
              <Badge>
                {t.used}: {number.format(preview.active ?? 0)}
              </Badge>
              <Badge>
                {t.reserved}: {number.format(preview.reserved ?? 0)}
              </Badge>
            </div>
          ) : null}
          {preview ? (
            <p role="status" className="text-sm">
              {preview.status === "ready" ? t.ready : t.issues[preview.status]}
            </p>
          ) : null}
          {approval ? (
            <div className="grid justify-items-start gap-3 rounded-lg border border-border p-3">
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={confirmed}
                  disabled={pending}
                  onChange={(event) => setConfirmed(event.target.checked)}
                />
                {t.approve}
              </label>
              <Button type="button" disabled={!confirmed || pending} onClick={issue}>
                {t.issue}
              </Button>
            </div>
          ) : null}
        </form>
      ) : null}
      {oneTime ? (
        <div className="space-y-3 rounded-lg border border-border p-3">
          <p className="text-sm font-medium">{t.oneTime}</p>
          <label className="space-y-1 text-sm">
            <span>
              {t.expires}: {date.format(new Date(oneTime.expires))} UTC
            </span>
            <Input readOnly dir="ltr" autoComplete="off" spellCheck={false} value={oneTime.link} />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(oneTime.link);
                  setNotice(t.copied);
                } catch {
                  setNotice(t.copyFailed);
                }
              }}
            >
              {t.copy}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setOneTime(null);
                setNotice("");
                router.refresh();
              }}
            >
              {t.dismiss}
            </Button>
          </div>
        </div>
      ) : null}
      {data.links.length ? (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {data.links.map((link) => (
            <li key={link.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
              <span className="font-medium" dir="ltr">
                {link.recipient_hint}
              </span>
              <span>
                {t[link.license_key]} · {link.role_name}
              </span>
              <Badge>{t.states[link.state]}</Badge>
              <span className="text-xs text-muted">
                {t.expires}: {date.format(new Date(link.expires_at))} UTC
              </span>
              {!oneTime && (link.state === "pending" || link.state === "stale") ? (
                revoking === link.id ? (
                  <div className="ms-auto flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={pending}
                      onClick={() => setRevoking(null)}
                    >
                      {t.cancel}
                    </Button>
                    <Button type="button" variant="danger" size="sm" disabled={pending} onClick={() => revoke(link.id)}>
                      {t.confirmRevoke}
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    className="ms-auto"
                    variant="outline"
                    size="sm"
                    disabled={pending}
                    onClick={() => setRevoking(link.id)}
                  >
                    {t.revoke}
                  </Button>
                )
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{t.none}</p>
      )}
      <div role="status" aria-live="polite" className="text-sm">
        {notice}
      </div>
    </CardBody>
  );
}
