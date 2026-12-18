import { z } from "zod";

export const settingsSchema = z.object({
  default_read: z.boolean(),
  default_preview: z.boolean(),
  personal_read: z.boolean().nullable(),
  personal_preview: z.boolean().nullable(),
});
export type PlatformNotificationSettings = z.infer<typeof settingsSchema>;

export const inputSchema = z.discriminatedUnion("scope", [
  z.object({ scope: z.literal("personal"), read: z.boolean().nullable(), preview: z.boolean().nullable() }),
  z.object({ scope: z.literal("default"), read: z.boolean(), preview: z.boolean() }),
]);

export const inboxRowsSchema = z.array(
  z.object({
    id: z.string(),
    title: z.string(),
    body: z.string().nullable(),
    link: z.string().nullable(),
    created_at: z.string(),
    read_at: z.string().nullable(),
  }),
);
