// Verifies that en.json and ar.json contain exactly the same keys.
import { readFileSync } from "node:fs";

const load = (l) => JSON.parse(readFileSync(new URL(`../src/messages/${l}.json`, import.meta.url), "utf8"));
const flatten = (obj, prefix = "") =>
  Object.entries(obj).flatMap(([k, v]) => {
    if (k.includes(".")) throw new Error(`Invalid translation key "${prefix}${k}": use nested objects.`);
    return v && typeof v === "object" ? flatten(v, `${prefix}${k}.`) : [`${prefix}${k}`];
  });

const en = new Set(flatten(load("en")));
const ar = new Set(flatten(load("ar")));
const missingAr = [...en].filter((k) => !ar.has(k));
const missingEn = [...ar].filter((k) => !en.has(k));
if (missingAr.length || missingEn.length) {
  console.error("Missing in ar.json:", missingAr);
  console.error("Missing in en.json:", missingEn);
  process.exit(1);
}
console.log(`i18n OK — ${en.size} keys in both locales.`);
