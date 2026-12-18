// Triggers the scheduled-work endpoint once (maintenance, automation queue,
// background jobs). Useful locally or from any external scheduler.
import { loadEnv, requireEnv } from "./lib/env.mjs";

loadEnv();
requireEnv("NEXT_PUBLIC_APP_URL", "CRON_SECRET");
const url = `${process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/api/cron/maintenance`;
const res = await fetch(url, { method: "POST", headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
const body = await res.text();
console.log(`${res.status} ${res.statusText}`);
console.log(body);
process.exit(res.ok ? 0 : 1);
