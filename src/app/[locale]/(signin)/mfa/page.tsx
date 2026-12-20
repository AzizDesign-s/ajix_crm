import { getTranslations } from "next-intl/server";
import { AuthAccessFrame } from "@/components/layouts/auth-access-frame";
import { publicEnv } from "@/config/env";
import { MfaForm } from "@/features/auth/mfa-form";
import { go } from "@/lib/auth/redirect";
import { getAccessSummary } from "@/lib/auth/session";
import { first, type SearchParams } from "@/lib/list-params";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("mfaVerifyTitle") };
}

export default async function MfaPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const summary = await getAccessSummary();
  if (!summary) return go("/login");
  const nextRaw = first((await searchParams).next) ?? "/";
  const next = nextRaw.startsWith("/") && !nextRaw.startsWith("//") ? nextRaw : "/";
  return (
    <AuthAccessFrame panelPalette="amber" panelCopy="mfaPanel">
      <MfaForm
        supabaseUrl={publicEnv.NEXT_PUBLIC_SUPABASE_URL!}
        supabaseKey={publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!}
        next={next}
      />
    </AuthAccessFrame>
  );
}
