// Validates environment configuration without printing secret values.
import { arg, isProduction, loadEnv } from "./lib/env.mjs";

loadEnv();
const strict = arg("production") === "true" || isProduction();
const errors = [];
const warnings = [];
const has = (n) => Boolean(process.env[n]?.trim());

const required = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_APP_URL"];
for (const n of required) if (!has(n)) errors.push(`${n} is required`);
if (has("NEXT_PUBLIC_SUPABASE_URL") && !/^https?:\/\/.+/.test(process.env.NEXT_PUBLIC_SUPABASE_URL))
  errors.push("NEXT_PUBLIC_SUPABASE_URL must be a URL");
if (has("NEXT_PUBLIC_APP_URL") && /\/$/.test(process.env.NEXT_PUBLIC_APP_URL))
  warnings.push("NEXT_PUBLIC_APP_URL should not end with a slash");

for (const [name, why] of [
  ["SUPABASE_SERVICE_ROLE_KEY", "web forms, Meta webhooks, cron jobs, rate limiting and super-admin bootstrap"],
  ["CRON_SECRET", "scheduled maintenance (/api/cron/maintenance)"],
  ["RESEND_API_KEY", "sending email (invitations, quotations, automation)"],
  ["EMAIL_FROM", "sending email"],
  ["INTEGRATION_ENCRYPTION_KEY", "storing Meta page tokens"],
  ["META_APP_SECRET", "Meta Lead Ads webhooks"],
  ["META_WEBHOOK_VERIFY_TOKEN", "Meta Lead Ads webhooks"],
]) {
  if (!has(name))
    (strict && ["SUPABASE_SERVICE_ROLE_KEY", "CRON_SECRET"].includes(name) ? errors : warnings).push(
      `${name} not set — needed for ${why}`,
    );
}
for (const n of Object.keys(process.env)) {
  if (n.startsWith("NEXT_PUBLIC_") && /SERVICE_ROLE|SECRET|PRIVATE|RESEND|ENCRYPTION/.test(n))
    errors.push(`${n} must never be exposed with the NEXT_PUBLIC_ prefix`);
}
if (has("INTEGRATION_ENCRYPTION_KEY") && !/^[A-Za-z0-9+/]{43}=$/.test(process.env.INTEGRATION_ENCRYPTION_KEY))
  errors.push(
    "INTEGRATION_ENCRYPTION_KEY must be 32 random bytes in base64 (node -e \"console.log(require('crypto').randomBytes(32).toString('base64'))\")",
  );
if (has("CRON_SECRET") && process.env.CRON_SECRET.length < 16)
  errors.push("CRON_SECRET must be at least 16 characters");
if (has("RESEND_API_KEY") && !process.env.RESEND_API_KEY.startsWith("re_"))
  errors.push("RESEND_API_KEY should start with re_");
if (strict && process.env.NEXT_PUBLIC_APP_URL?.startsWith("http://"))
  errors.push("NEXT_PUBLIC_APP_URL must use https in production");

for (const w of warnings) console.warn(`  ! ${w}`);
for (const e of errors) console.error(`  ✗ ${e}`);
if (errors.length) {
  console.error(`\nEnvironment check failed (${errors.length} error${errors.length > 1 ? "s" : ""}).`);
  process.exit(1);
}
console.log(
  `\nEnvironment OK${warnings.length ? ` with ${warnings.length} warning(s) — optional integrations will show "not configured" in the app` : ""}.`,
);
