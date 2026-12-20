"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { applyOnboardingPreset } from "./organization-onboarding-task-action";
import {
  onboardingPresetKeys,
  onboardingPresets,
  parseOnboardingPreset,
  type OnboardingPresetKey,
} from "./organization-onboarding-presets";

export function OrganizationOnboardingPresets({ org, locale }: { org: string; locale: string }) {
  const lang = locale === "ar" ? "ar" : "en";
  const [key, setKey] = useState<OnboardingPresetKey>("workspace_ready");
  const [state, action, pending] = useActionState(applyOnboardingPreset.bind(null, org, lang), "");
  const c =
    lang === "ar"
      ? {
          title: "إضافة مهام من قالب",
          select: "القالب",
          confirm: "أؤكد إضافة المهام الموضحة وتعيينها لي.",
          apply: "إضافة المهام",
          saved: "أُضيفت المهام.",
          already: "أُضيف هذا القالب سابقًا إلى مساحة العمل.",
          workspace: "القوالب متاحة لمساحات العمل النشطة فقط.",
          capacity: "إضافة القالب ستتجاوز حد 100 مهمة.",
          error: "تعذّرت إضافة القالب. تحقق من صلاحياتك والتحقق بخطوتين.",
          hint: "يضيف كل قالب مهام مفتوحة مرة واحدة فقط، دون تغيير المهام أو الاعتمادات الحالية.",
        }
      : {
          title: "Add tasks from a template",
          select: "Template",
          confirm: "Add the tasks shown and assign them to me.",
          apply: "Add tasks",
          saved: "Tasks added.",
          already: "This template has already been applied to the workspace.",
          workspace: "Templates are available only for active workspaces.",
          capacity: "This template would exceed the 100-task limit.",
          error: "Could not apply the template. Check your access and two-step verification.",
          hint: "Each template adds open tasks once without changing existing tasks or sign-offs.",
        };
  return (
    <details className="space-y-3 py-4">
      <summary className="cursor-pointer font-semibold">{c.title}</summary>
      <p className="mt-3 text-sm text-muted">{c.hint}</p>
      <form action={action} className="space-y-3">
        <label className="block text-sm">
          {c.select}
          <select
            name="preset"
            value={key}
            onChange={(e) => {
              const next = parseOnboardingPreset(e.target.value);
              if (next) setKey(next);
            }}
            className="mt-1 block w-full max-w-sm rounded-md border border-border bg-background px-3 py-2"
            disabled={pending}
          >
            {onboardingPresetKeys.map((id) => (
              <option key={id} value={id}>
                {onboardingPresets[id][lang].title}
              </option>
            ))}
          </select>
        </label>
        <ol className="list-decimal space-y-1 ps-5 text-sm">
          {onboardingPresets[key][lang].tasks.map((label) => (
            <li key={label}>{label}</li>
          ))}
        </ol>
        <label key={key} className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="confirm" required disabled={pending} />
          {c.confirm}
        </label>
        <Button type="submit" loading={pending}>
          {c.apply}
        </Button>
        <p role="status" className="text-sm">
          {state === "saved" ||
          state === "already" ||
          state === "workspace" ||
          state === "capacity" ||
          state === "error"
            ? c[state]
            : null}
        </p>
      </form>
    </details>
  );
}
