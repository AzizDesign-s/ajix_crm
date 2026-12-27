import { z } from "zod";
/** Optional notice types a person may turn off. Security, support, storage and subscription notices always arrive. */
export const mutableCategories = [
  "quotations",
  "tasks",
  "leads",
  "automation",
  "mentions",
  "assignments",
  "meetings",
  "deals",
  "invitations",
  "announcements",
] as const;
export const mutedCategories = z.array(z.enum(mutableCategories)).max(mutableCategories.length);
export type MutableCategory = (typeof mutableCategories)[number];
