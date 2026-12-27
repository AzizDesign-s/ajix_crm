"use client";

import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardBody } from "@/components/ui/card";
import { useTheme } from "@/components/theme-runtime";
import { navigateToDocumentLocale } from "@/i18n/document-locale";
import { appearanceDiffers, type AccountAppearance } from "./account-appearance-model";

/** Account defaults are portable; applying them to a shared browser is explicit. */
export function AccountAppearanceControls({ saved }: { saved: AccountAppearance }) {
  const t = useTranslations("accountAppearance");
  const themes = useTranslations("profile.themes");
  const locale = useLocale();
  const { theme, setTheme } = useTheme();
  const differs = theme !== undefined && appearanceDiffers(saved, locale, theme);
  const language = (value: string) => (value === "ar" ? t("arabic") : t("english"));
  return (
    <Card>
      <CardHeader title={t("title")} />
      <CardBody className="space-y-3">
        <p className="text-sm text-muted">{t("description")}</p>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-muted">{t("saved")}</dt>
            <dd>
              {language(saved.locale)} · {themes(saved.theme)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">{t("browser")}</dt>
            <dd>
              {language(locale)} · {theme ? themes(theme) : t("loading")}
            </dd>
          </div>
        </dl>
        <Button
          variant="outline"
          size="sm"
          disabled={!differs}
          onClick={() => {
            setTheme(saved.theme);
            if (saved.locale !== locale) navigateToDocumentLocale(saved.locale, "replace");
          }}
        >
          {t("apply")}
        </Button>
        {theme && !differs ? (
          <p role="status" className="text-xs text-muted">
            {t("matches")}
          </p>
        ) : null}
      </CardBody>
    </Card>
  );
}
