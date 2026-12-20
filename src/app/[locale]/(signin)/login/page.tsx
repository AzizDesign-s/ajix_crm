import { AuthAccessFrame } from "@/components/layouts/auth-access-frame";
import { getTranslations } from "next-intl/server";
import { Alert } from "@/components/ui/feedback";
import { isSupabaseConfigured } from "@/config/env";
import { LoginForm } from "@/features/auth/components";
import { first, type SearchParams } from "@/lib/list-params";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("signIn") };
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const next = first((await searchParams).next);
  const t = await getTranslations("auth");
  return (
    <AuthAccessFrame>
      {isSupabaseConfigured() ? (
        <LoginForm next={next} admin={next?.startsWith("/admin")} />
      ) : (
        <Alert tone="warning" title={t("notConfiguredTitle")}>
          {t("notConfiguredBody")}
        </Alert>
      )}
    </AuthAccessFrame>
  );
}
