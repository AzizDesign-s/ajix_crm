import { z } from "zod";

export const profileCustomScalarKind = z.enum([
  "text",
  "textarea",
  "number",
  "currency",
  "date",
  "boolean",
  "select",
  "email",
  "phone",
  "url",
]);
export type ProfileCustomScalarKind = z.infer<typeof profileCustomScalarKind>;
export const profileCustomRevision = z.iso.datetime({ offset: true });
