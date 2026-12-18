import "server-only";
import { z } from "zod";

const serverSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20).optional(),
  RESEND_API_KEY: z.string().startsWith("re_").optional(),
  EMAIL_FROM: z.string().min(3).optional(),
  META_APP_SECRET: z.string().min(8).optional(),
  META_WEBHOOK_VERIFY_TOKEN: z.string().min(8).optional(),
  META_GRAPH_API_VERSION: z
    .string()
    .regex(/^v\d+\.\d+$/)
    .default("v21.0"),
  CRON_SECRET: z.string().min(16).optional(),
  INTEGRATION_ENCRYPTION_KEY: z
    .string()
    .regex(/^[A-Za-z0-9+/]{43}=$/, "Must be 32 random bytes encoded as base64")
    .optional(),
  APP_ENV: z.enum(["development", "staging", "production"]).default("development"),
});

function blankToUndefined(value: string | undefined) {
  return value === undefined || value.trim() === "" ? undefined : value;
}

export const serverEnv = serverSchema.parse({
  SUPABASE_SERVICE_ROLE_KEY: blankToUndefined(process.env.SUPABASE_SERVICE_ROLE_KEY),
  RESEND_API_KEY: blankToUndefined(process.env.RESEND_API_KEY),
  EMAIL_FROM: blankToUndefined(process.env.EMAIL_FROM),
  META_APP_SECRET: blankToUndefined(process.env.META_APP_SECRET),
  META_WEBHOOK_VERIFY_TOKEN: blankToUndefined(process.env.META_WEBHOOK_VERIFY_TOKEN),
  META_GRAPH_API_VERSION: blankToUndefined(process.env.META_GRAPH_API_VERSION),
  CRON_SECRET: blankToUndefined(process.env.CRON_SECRET),
  INTEGRATION_ENCRYPTION_KEY: blankToUndefined(process.env.INTEGRATION_ENCRYPTION_KEY),
  APP_ENV: blankToUndefined(process.env.APP_ENV),
});

export const integrations = {
  email: Boolean(serverEnv.RESEND_API_KEY && serverEnv.EMAIL_FROM),
  meta: Boolean(serverEnv.META_APP_SECRET && serverEnv.META_WEBHOOK_VERIFY_TOKEN),
  serviceRole: Boolean(serverEnv.SUPABASE_SERVICE_ROLE_KEY),
  encryption: Boolean(serverEnv.INTEGRATION_ENCRYPTION_KEY),
  cron: Boolean(serverEnv.CRON_SECRET),
};
