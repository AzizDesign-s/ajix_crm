"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import s from "./login-form.module.css";
import { getInvitationPreview } from "./actions";
import { AcceptInviteForm, InviteLinkUnavailable } from "./components";
import { fragmentInviteToken } from "./invite-fragment";

export function InvitationLinkForm({ signedInEmail }: { signedInEmail: string | null }) {
  const t = useTranslations("auth");
  const [result, setResult] = useState<{
    token: string;
    invitation: NonNullable<Awaited<ReturnType<typeof getInvitationPreview>>>;
  } | null>();
  useEffect(() => {
    let active = true;
    const token = fragmentInviteToken(window.location.hash);
    void (async () => {
      const invitation = token ? await getInvitationPreview(token).catch(() => null) : null;
      if (active)
        setResult(
          token && invitation?.status === "pending" && invitation.kind === "organization"
            ? { token, invitation }
            : null,
        );
    })();
    return () => {
      active = false;
    };
  }, []);
  if (result === undefined)
    return (
      <>
        <p className={s.eyebrow}>{t("invitePanel.portalBadge")}</p>
        <h1 className={s.title}>{t("acceptInvite")}</h1>
        <p role="status" className={s.subtitle}>
          {t("invitePanel.checking")}
        </p>
      </>
    );
  if (!result) return <InviteLinkUnavailable />;
  return (
    <AcceptInviteForm token={result.token} invitation={result.invitation} signedInEmail={signedInEmail} useFragment />
  );
}
