"use client";

import { useTheme } from "@/components/theme-runtime";
import { useAppearancePreference } from "@/components/appearance-preferences-runtime";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { settingsPersonalCopy } from "./settings-personal-copy";

export function AppearancePreferencesForm({ locale }: { locale: string }) {
  const c = settingsPersonalCopy(locale);
  const { theme, setTheme } = useTheme();
  const [motion, setMotion] = useAppearancePreference("motion");
  const [contrast, setContrast] = useAppearancePreference("contrast");
  const [textSize, setTextSize] = useAppearancePreference("textsize");
  const [accent, setAccent] = useAppearancePreference("accent");

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader title={c.appearance} description={c.deviceOnly} />
        <CardBody className="space-y-5">
          <FormField label={c.theme} hint={c.themeHint}>
            <Select
              value={theme ?? "system"}
              onChange={(event) => setTheme(event.target.value)}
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
    </div>
  );
}
