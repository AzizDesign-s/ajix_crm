import type { Metadata, Viewport } from "next";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Providers } from "@/components/providers";
import { rtlLocales, type Locale } from "@/config/site";
import { routing } from "@/i18n/routing";
import "@/styles/globals.css";
import "@/styles/appearance-preferences.css";

export const metadata: Metadata = {
  title: { default: "AJIX CRM", template: "%s · AJIX CRM" },
  description: "AJIX CRM — modular customer relationship management by AJIX Technologies.",
  applicationName: "AJIX CRM",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3f6fb" },
    { media: "(prefers-color-scheme: dark)", color: "#090f1b" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const messages = await getMessages();
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const dir = rtlLocales.includes(locale as Locale) ? "rtl" : "ltr";

  return (
    <html
      lang={locale}
      dir={dir}
      data-ajix-locale={locale}
      translate="no"
      className="notranslate"
      suppressHydrationWarning
    >
      <head>
        <script id="ajix-appearance-boot" src="/api/appearance-boot" async blocking="render" nonce={nonce} />
      </head>
      <body className="min-h-dvh antialiased">
        <NextIntlClientProvider locale={locale} messages={messages} timeZone="Asia/Dubai">
          <Providers dir={dir}>{children}</Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
