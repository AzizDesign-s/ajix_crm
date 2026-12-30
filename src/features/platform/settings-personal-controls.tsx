"use client";

import { useTheme } from "@/components/theme-runtime";
import { useAppearancePreference } from "@/components/appearance-preferences-runtime";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { SidebarWidthControl } from "@/components/layouts/sidebar-width-control";
import { useTranslations } from "next-intl";
import { settingsPersonalCopy } from "./settings-personal-copy";

export function AppearancePreferencesForm({
  locale,
  onTheme,
}: {
  locale: string;
  /** Where the page belongs to an account, the same choice is also kept there. */
  onTheme?: (theme: string) => Promise<unknown>;
}) {
  const c = settingsPersonalCopy(locale);
  const { theme, setTheme } = useTheme();
  const [motion, setMotion] = useAppearancePreference("motion");
  const [contrast, setContrast] = useAppearancePreference("contrast");
  const [textSize, setTextSize] = useAppearancePreference("textsize");
  const [accent, setAccent] = useAppearancePreference("accent");
  const [cards, setCards] = useAppearancePreference("cards");
  const [palette, setPalette] = useAppearancePreference("palette");
  const [guide, setGuide] = useAppearancePreference("guide");
  const t = useTranslations("displayOptions");

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader title={c.appearance} description={c.deviceOnly} />
        <CardBody className="space-y-5">
          <FormField label={c.theme} hint={onTheme ? t("themeAccount") : c.themeHint}>
            <Select
              value={theme ?? "system"}
              onChange={(event) => {
                setTheme(event.target.value);
                void onTheme?.(event.target.value).catch(() => undefined);
              }}
              options={[
                { value: "system", label: c.system },
                { value: "light", label: c.light },
                { value: "dark", label: c.dark },
              ]}
            />
          </FormField>
          <FormField label={c.accent} hint={c.accentHint}>
            <Select
              value={accent}
              onChange={(event) => setAccent(event.target.value)}
              options={[
                { value: "system", label: c.standard },
                { value: "blue", label: c.blue },
                { value: "green", label: c.green },
              ]}
            />
          </FormField>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={c.accessibility} />
        <CardBody className="space-y-5">
          <FormField label={c.textSize} hint={c.textSizeHint}>
            <Select
              value={textSize}
              onChange={(event) => setTextSize(event.target.value)}
              options={[
                { value: "system", label: c.standard },
                { value: "large", label: c.large },
                { value: "larger", label: c.larger },
              ]}
            />
          </FormField>
          <FormField label={c.motion} hint={c.motionHint}>
            <Select
              value={motion}
              onChange={(event) => setMotion(event.target.value)}
              options={[
                { value: "system", label: c.system },
                { value: "reduce", label: c.reduce },
              ]}
            />
          </FormField>
          <FormField label={c.contrast} hint={c.contrastHint}>
            <Select
              value={contrast}
              onChange={(event) => setContrast(event.target.value)}
              options={[
                { value: "system", label: c.system },
                { value: "more", label: c.more },
              ]}
            />
          </FormField>
        </CardBody>
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader title={t("title")} description={t("description")} />
        <CardBody className="grid gap-5 md:grid-cols-2">
          <FormField label={t("cards")} hint={t("cardsHint")}>
            <Select
              value={cards}
              onChange={(event) => setCards(event.target.value)}
              options={[
                { value: "system", label: t("cardsGradient") },
                { value: "soft", label: t("cardsSoft") },
                { value: "outline", label: t("cardsOutline") },
              ]}
            />
          </FormField>
          <FormField label={t("palette")} hint={t("paletteHint")}>
            <Select
              value={palette}
              onChange={(event) => setPalette(event.target.value)}
              options={[
                { value: "system", label: t("paletteGold") },
                { value: "ocean", label: t("paletteOcean") },
                { value: "emerald", label: t("paletteEmerald") },
              ]}
            />
          </FormField>
          <SidebarWidthControl />
          <FormField label={t("guide")} hint={t("guideHint")}>
            <Select
              value={guide}
              onChange={(event) => setGuide(event.target.value)}
              options={[
                { value: "system", label: t("guideShown") },
                { value: "hidden", label: t("guideHidden") },
              ]}
            />
          </FormField>
        </CardBody>
      </Card>
    </div>
  );
}
