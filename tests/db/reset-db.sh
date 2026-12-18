#!/usr/bin/env bash
# Recreates a local test database: Supabase stub + all migrations (+ optional seed).
# Usage: DATABASE_URL=postgres://postgres@localhost:54329 tests/db/reset-db.sh ajix_test [--seed]
set -euo pipefail
BASE_URL="${DATABASE_URL:?DATABASE_URL is required}"
DB="${1:-ajix_test}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
psql "$BASE_URL/postgres" -v ON_ERROR_STOP=1 -q -c "drop database if exists $DB" -c "create database $DB"
psql "$BASE_URL/$DB" -v ON_ERROR_STOP=1 -q -f "$ROOT/tests/db/supabase-stub.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do
  psql "$BASE_URL/$DB" -v ON_ERROR_STOP=1 -q -f "$f" > /dev/null
done
if [[ "${2:-}" == "--seed" ]]; then
  psql "$BASE_URL/$DB" -v ON_ERROR_STOP=1 -q -c "insert into auth.users (email) select unnest(array['admin@ajix.dev','owner@falcon.dev','manager@falcon.dev','sara@falcon.dev','rahul@falcon.dev','owner@oasis.dev','omar@oasis.dev','owner@nimbus.dev'])"
  PGOPTIONS="-c ajix.allow_dev_seed=on" psql "$BASE_URL/$DB" -v ON_ERROR_STOP=1 -q -f "$ROOT/supabase/seed.sql"
fi
echo "Database $DB ready."
