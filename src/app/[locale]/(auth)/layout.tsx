import { ArrowUpRight, BriefcaseBusiness, FileText, UsersRound } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/layouts/brand-lockup";
import { AuthPreferences } from "@/components/layouts/auth-preferences";

const features = [
  { key: "leads", icon: UsersRound },
  { key: "deals", icon: BriefcaseBusiness },
  { key: "quotations", icon: FileText },
] as const;

export default async function AuthLayout({ children }: { children: ReactNode }) {
  const [locale, t, tn] = await Promise.all([getLocale(), getTranslations("auth"), getTranslations("nav")]);
  return (
    <div className="crm-auth min-h-dvh">
      <aside className="crm-auth-panel relative hidden min-h-dvh overflow-hidden lg:flex lg:flex-col">
        <div className="crm-auth-grid pointer-events-none absolute inset-0" aria-hidden />
        <div className="relative flex flex-1 flex-col px-[clamp(2.75rem,5.6vw,7rem)] py-12">
          <div className="flex items-center gap-3">
            <BrandMark />
            <div>
              <p className="text-sm font-semibold tracking-tight text-white">AJIX CRM</p>
              <p className="mt-0.5 text-xs text-white/65">AJIX Technologies</p>
            </div>
          </div>
          <div className="my-auto max-w-xl py-14">
            <p className="crm-auth-kicker mb-5 flex items-center gap-2 text-xs font-semibold text-[var(--accent-on-navy)]">
              <span className="size-1.5 rounded-full bg-[var(--brand-highlight)]" aria-hidden />
              {locale === "ar" ? "مساحة عمل للمبيعات" : "SALES WORKSPACE"}
            </p>
            <p className="max-w-lg text-[clamp(2.4rem,4.1vw,4.5rem)] leading-[1.08] font-semibold text-balance text-white">
              {locale === "ar" ? "من أول تواصل إلى إتمام الصفقة." : "From first contact to closed deal."}
            </p>
            <p className="mt-5 max-w-md text-base leading-relaxed text-white/70">{t("tagline")}</p>
            <ul className="crm-auth-flow mt-10 max-w-lg overflow-hidden rounded-2xl border border-white/15">
              {features.map(({ key, icon: Icon }, index) => (
                <li
                  key={key}
                  className="flex min-w-0 items-center gap-3 border-b border-white/10 px-4 py-3.5 last:border-0"
                >
                  <span className="tabular w-6 text-xs text-white/55">{String(index + 1).padStart(2, "0")}</span>
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white/10 text-[var(--accent-on-navy)]">
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1 text-sm font-medium text-white">{tn(key)}</span>
                  <ArrowUpRight className="size-4 shrink-0 text-white/50 rtl:-scale-x-100" aria-hidden />
                </li>
              ))}
            </ul>
          </div>
          <p className="text-xs text-white/60">© AJIX Technologies</p>
        </div>
      </aside>
      <main className="relative flex min-h-dvh flex-col px-5 sm:px-10">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 py-5 sm:py-7">
          <div className="flex items-center gap-2.5 lg:invisible">
            <BrandMark className="size-9" />
            <span className="text-sm font-semibold tracking-tight">AJIX CRM</span>
          </div>
          <AuthPreferences />
        </div>
        <div className="mx-auto flex w-full max-w-[27rem] flex-1 flex-col justify-center pb-16">
          <div className="crm-auth-form rounded-2xl px-1 py-4 sm:px-8 sm:py-9">{children}</div>
          <p className="mt-7 text-center text-xs text-muted">{t("securedBy")}</p>
        </div>
      </main>
    </div>
  );
}
