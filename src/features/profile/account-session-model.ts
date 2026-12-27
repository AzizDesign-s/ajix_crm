import { z } from "zod";

export const accountSessions = z.object({
  sessions: z
    .array(
      z.object({
        id: z.uuid(),
        current: z.boolean(),
        created_at: z.iso.datetime({ offset: true }).nullable(),
        last_used_at: z.iso.datetime({ offset: true }).nullable(),
        verified: z.boolean().nullable(),
        device: z.string().nullable(),
        ip: z.string().nullable(),
      }),
    )
    .min(1)
    .max(25),
});

export const signInHistory = z
  .array(
    z.object({
      at: z.iso.datetime({ offset: true }),
      device: z.string().nullable(),
      ip: z.string().nullable(),
      new_device: z.boolean(),
      current: z.boolean(),
    }),
  )
  .max(50);

const browsers = [
  ["Edge", /\bEdg(?:e|A|iOS)?\//],
  ["Opera", /\bOPR\//],
  ["Samsung Internet", /\bSamsungBrowser\//],
  ["Firefox", /\b(?:Firefox|FxiOS)\//],
  ["Chrome", /\b(?:Chrome|CriOS)\//],
  ["Safari", /\bVersion\/[\d.]+.*Safari\//],
] as const;
const systems = [
  ["iPhone", /\biPhone\b/],
  ["iPad", /\biPad\b/],
  ["Android", /\bAndroid\b/],
  ["Windows", /\bWindows NT\b/],
  ["macOS", /\bMacintosh\b/],
  ["Linux", /\bLinux\b/],
] as const;

/** Browser and system names from a user agent, which the browser reports about itself and can be wrong. */
export function describeAgent(agent: string | null | undefined) {
  if (!agent) return null;
  const find = (list: readonly (readonly [string, RegExp])[]) => list.find(([, test]) => test.test(agent))?.[0];
  return [find(browsers), find(systems)].filter(Boolean).join(" · ") || null;
}
