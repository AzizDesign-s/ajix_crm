import Image from "next/image";
import { getTranslations } from "next-intl/server";
import type { ComponentProps, ReactNode } from "react";
import { AuthFalcon, type AuthPanelCopy } from "./auth-falcon";
import { AuthPreferences } from "./auth-preferences";
import { AuthProductPanel } from "./auth-product-panel";
import { AuthSplitFrame } from "./auth-split-frame";
import { PoweredByBrand } from "./powered-by-brand";

export async function AuthAccessFrame({
  children,
  panelPalette,
  panelCopy = "signInPanel",
}: {
  children: ReactNode;
  panelPalette?: ComponentProps<typeof AuthProductPanel>["palette"];
  panelCopy?: AuthPanelCopy;
}) {
  const t = await getTranslations("auth");

  const highlightKeys =
    panelCopy === "signInPanel" ? (["pipeline", "quotes", "access"] as const) : (["first", "second", "third"] as const);
  const highlights = highlightKeys.map((key) => ({
    title: t(`${panelCopy}.${key}.title`),
    description: t(`${panelCopy}.${key}.description`),
  }));

  const wordmark = <Image src="/ajix-wordmark.svg" alt="AJIX CRM" width={154} height={17} unoptimized />;

  return (
    <AuthSplitFrame
      controls={<AuthPreferences variant="toggle" />}
      footer={<PoweredByBrand />}
      mobileBrand={wordmark}
      panel={
        <AuthProductPanel
          palette={panelPalette}
          companion={<AuthFalcon copy={panelCopy} />}
          brand={wordmark}
          badge={t(`${panelCopy}.portalBadge`)}
          eyebrow={t(`${panelCopy}.heroEyebrow`)}
          title={t(`${panelCopy}.heroTitle`)}
          accent={t(`${panelCopy}.heroAccent`)}
          description={t(`${panelCopy}.description`)}
          highlights={highlights}
          pauseLabel={t("signInPanel.pause")}
          resumeLabel={t("signInPanel.resume")}
        />
      }
    >
      {children}
    </AuthSplitFrame>
  );
}
