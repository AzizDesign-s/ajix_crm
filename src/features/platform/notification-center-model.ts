import { z } from "zod";

export const platformNotificationLocale = z.enum(["en", "ar"]);
export const platformTemplateRows = z.array(
  z.object({
    template_key: z.enum(["invitation", "quotation"]),
    locale: platformNotificationLocale,
    subject: z.string().nullable(),
    body: z.string(),
  }),
);

const previewVars = {
  name: "Demo User",
  organization: "Demo Organization",
  inviter: "AJIX Support",
  link: "[sample link]",
  expires: "2030-01-01",
  number: "DEMO-001",
  message: "Example message",
  sender: "AJIX Demo",
};
export function platformTemplatePreview(input: string) {
  return input.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (token, key: string) =>
    Object.hasOwn(previewVars, key) ? previewVars[key as keyof typeof previewVars] : token,
  );
}
