import { z } from "zod";

export const directoryFields = ["employee_code", "work_phone"] as const;
const code = z
  .string()
  .trim()
  .max(64)
  .refine(
    (value) =>
      !Array.from(value).some((c) => {
        const number = c.charCodeAt(0);
        return number < 32 || number === 127;
      }),
  );
const phone = z
  .string()
  .trim()
  .refine((value) => !value || (/^\+?[0-9 ()-]{7,20}$/.test(value) && /[0-9]/.test(value)));
export const employeeDirectoryDetailsInput = z
  .object({
    employee: z.uuid(),
    revision: z
      .string()
      .regex(/^(0|[1-9]\d{0,9})$/)
      .transform(Number)
      .pipe(z.number().int().max(2147483647)),
    employee_code: code.optional(),
    work_phone: phone.optional(),
  })
  .strict()
  .refine((value) => value.employee_code !== undefined || value.work_phone !== undefined);
export const employeeDirectoryDetailsSnapshot = z
  .object({
    details: z.object({
      employee_code: code.nullable().optional(),
      work_phone: phone.nullable().optional(),
    }),
    revision: z.number().int().min(0).max(2147483647),
    editable_fields: z.array(z.enum(directoryFields)).max(2),
  })
  .refine(({ details, editable_fields }) => editable_fields.every((field) => Object.hasOwn(details, field)));
