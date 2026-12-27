import test from "node:test";
import assert from "node:assert/strict";
import { migrationPlan } from "../lib/migration-plan.mjs";
const files = ["001_foundation.sql", "09000_function_grants.sql", "10120_license_foundation.sql"];
test("fresh database applies historical files exactly once", () => {
  assert.deepEqual(migrationPlan(files, new Set(), { ledgerExists: false, applicationExists: false }).pending, files);
});
test("never repeats historical broad function grants", () => {
  const p = migrationPlan(files, new Set(files.slice(0, 2)), { ledgerExists: true, applicationExists: true });
  assert.deepEqual(p.pending, [files[2]]);
  assert.equal(p.blocker, null);
});
test("historical ledger gap refuses application", () => {
  const p = migrationPlan(files, new Set([files[0], files[2]]), { ledgerExists: true, applicationExists: true });
  assert.deepEqual(p.earlierPending, [files[1]]);
  assert.match(p.blocker, /gaps/);
});
test("existing untracked schema and unknown files are blocked", () => {
  assert.match(
    migrationPlan(files, new Set(), { ledgerExists: false, applicationExists: true }).blocker,
    /no recorded baseline/,
  );
  assert.match(
    migrationPlan(files, new Set(["future_migration.sql"]), { ledgerExists: true, applicationExists: true }).blocker,
    /missing/,
  );
});
