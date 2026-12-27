import test from "node:test";
import assert from "node:assert/strict";
import { validateDisposableDatabaseTarget } from "../lib/test-db-target.mjs";
test("disposable reset permits exact local test targets", () => {
  assert.equal(
    validateDisposableDatabaseTarget("postgres://localhost:5432/", "ajix_test"),
    "postgres://localhost:5432",
  );
  assert.ok(validateDisposableDatabaseTarget("postgresql://127.0.0.1:55439", "test_org_foundation_qa"));
});
test("disposable reset refuses remote, database-specific, query, and unsafe names", () => {
  for (const [url, name] of [
    ["postgres://prod.example:5432", "ajix_test"],
    ["postgres://127.0.0.1:5432/production", "ajix_test"],
    ["postgres://127.0.0.1:5432?host=prod.example", "ajix_test"],
    ["postgres://127.0.0.1:5432", "postgres"],
    ["postgres://127.0.0.1:5432", "ajix_test; DROP DATABASE production"],
  ])
    assert.equal(validateDisposableDatabaseTarget(url, name), null);
});
