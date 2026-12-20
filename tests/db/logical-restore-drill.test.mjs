import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import assert from "node:assert/strict";
import { assertFixture, planDrill } from "../../scripts/drill-logical-restore.mjs";

const marker = "AJIX_SYNTHETIC_LOGICAL_DRILL_V1";
const base = {
  AJIX_BACKUP_DRILL_CONFIRM: marker,
  AJIX_DRILL_PORT: "54329",
  AJIX_DRILL_USER: "ajix_test",
  AJIX_DRILL_SOURCE: "ajix_drill_source_test",
  AJIX_DRILL_TARGET: "ajix_drill_target_test",
};

test("drill locks the destination to loopback and ignores arbitrary endpoints", () => {
  assert.equal(planDrill({ ...base, DATABASE_URL: "postgres://external/other", PGHOST: "remote" }).host, "127.0.0.1");
  for (const patch of [
    { AJIX_BACKUP_DRILL_CONFIRM: "" },
    { AJIX_DRILL_TARGET: "production" },
    { AJIX_DRILL_TARGET: base.AJIX_DRILL_SOURCE },
    { AJIX_DRILL_PORT: "remote:5432" },
    { AJIX_DRILL_PORT: "65536" },
    { AJIX_DRILL_USER: "name host=external" },
  ]) {
    assert.throws(() => planDrill({ ...base, ...patch }));
  }
});

test("fixture evidence requires exactly the marker and known row, not arbitrary live data", () => {
  const fixture = [
    { id: 1, label: marker },
    { id: 2, label: "Synthetic contact" },
  ];
  assert.doesNotThrow(() => assertFixture(fixture));
  assert.throws(() => assertFixture([]));
  assert.throws(() => assertFixture([{ ...fixture[0], label: "Other" }, fixture[1]]));
  assert.throws(() => assertFixture([...fixture, { id: 3, label: "Extra" }]));
});

test("CLI refuses an unconfirmed drill without printing secrets", () => {
  const result = spawnSync(
    process.execPath,
    [fileURLToPath(new URL("../../scripts/drill-logical-restore.mjs", import.meta.url))],
    {
      env: { ...process.env, AJIX_BACKUP_DRILL_CONFIRM: "", AJIX_DRILL_PASSWORD: "secret-test-marker" },
      encoding: "utf8",
    },
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /drill failed/);
  assert.doesNotMatch(result.stdout + result.stderr, /secret-test-marker/);
});
