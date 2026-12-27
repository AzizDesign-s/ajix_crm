#!/usr/bin/env bash
# Recreates a local test database: Supabase stub + all migrations (+ optional seed).
# Usage: DATABASE_URL=postgres://postgres@localhost:54329 tests/db/reset-db.sh ajix_test [--seed]
set -euo pipefail
BASE_URL="${DATABASE_URL:?DATABASE_URL is required}"
DB="${1:-ajix_test}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
# Refuse a remote URL, an application database name, or SQL metacharacters before DROP DATABASE.
node "$ROOT/scripts/validate-test-db-target.mjs" "$BASE_URL" "$DB"
BASE_URL="${BASE_URL%/}"
psql "$BASE_URL/postgres" -v ON_ERROR_STOP=1 -q -c "drop database if exists $DB" -c "create database $DB"
psql "$BASE_URL/$DB" -v ON_ERROR_STOP=1 -q -f "$ROOT/tests/db/supabase-stub.sql"
(cd "$ROOT"; DATABASE_URL="$BASE_URL/$DB" APP_ENV=development node scripts/db-migrate.mjs > /dev/null)
if [[ "${2:-}" == "--seed" ]]; then
  psql "$BASE_URL/$DB" -v ON_ERROR_STOP=1 -q -c "insert into auth.users (email,email_confirmed_at) select e,now() from unnest(array['admin@ajix.dev','owner@falcon.dev','manager@falcon.dev','sara@falcon.dev','rahul@falcon.dev','owner@oasis.dev','omar@oasis.dev','owner@nimbus.dev']) e"
  PGOPTIONS="-c ajix.allow_dev_seed=on" psql "$BASE_URL/$DB" -v ON_ERROR_STOP=1 -q -f "$ROOT/supabase/seed.sql"
fi
echo "Database $DB ready."
