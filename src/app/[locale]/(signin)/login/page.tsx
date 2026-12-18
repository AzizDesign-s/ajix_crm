import { getTranslations } from "next-intl/server";
import { version } from "../../../../../package.json";
import { AuthPreferences } from "@/components/layouts/auth-preferences";
import { AuthProductPanel } from "@/components/layouts/auth-product-panel";
import { AuthSplitFrame } from "@/components/layouts/auth-split-frame";
import { BrandMark } from "@/components/layouts/brand-lockup";
import { Alert } from "@/components/ui/feedback";
import { isSupabaseConfigured } from "@/config/env";
import { siteConfig } from "@/config/site";
import { LoginForm } from "@/features/auth/components";
import { first, type SearchParams } from "@/lib/list-params";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("signIn") };
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const next = first((await searchParams).next);
  const t = await getTranslations("auth");
  const highlights = (["pipeline", "quotes", "access"] as const).map((key) => ({
    title: t(`signInPanel.${key}.title`),
    description: t(`signInPanel.${key}.description`),
  }));

  return (
    <AuthSplitFrame
      controls={<AuthPreferences variant="segmented" />}
      footer={
        <>
          {t("signInPanel.footer")} · {siteConfig.company}
        </>
      }
      panel={
        <AuthProductPanel
          brand={
            <>
              <BrandMark className="size-8" />
              <span>{siteConfig.name}</span>
            </>
          }
          badge={t("signInPanel.version", { version })}
          title={t("signInPanel.title")}
          description={t("signInPanel.description")}
          highlights={highlights}
          pauseLabel={t("signInPanel.pause")}
          resumeLabel={t("signInPanel.resume")}
        />
      }
    >
      {isSupabaseConfigured() ? (
        <LoginForm next={next} admin={next?.startsWith("/admin")} />
      ) : (
        <Alert tone="warning" title={t("notConfiguredTitle")}>
          {t("notConfiguredBody")}
        </Alert>
      )}
    </AuthSplitFrame>
  );
}
