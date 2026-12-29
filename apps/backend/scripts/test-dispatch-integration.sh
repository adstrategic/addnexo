#!/usr/bin/env bash
# Runs the dispatch-order integration suites against a disposable Postgres in docker
# (localhost:55432). The container is removed when the script exits, pass or fail.
set -euo pipefail

NAME=erp-dispatch-test-db
cd "$(dirname "$0")/.."

docker rm -f "$NAME" >/dev/null 2>&1 || true
docker run -d --name "$NAME" \
  -e POSTGRES_USER=test -e POSTGRES_PASSWORD=test -e POSTGRES_DB=erp_test \
  -p 55432:5432 postgres:16-alpine >/dev/null
trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true' EXIT

# The image restarts once while initialising: wait for a real query to succeed twice.
for _ in $(seq 1 60); do
  if docker exec "$NAME" psql -U test -d erp_test -c "select 1" >/dev/null 2>&1; then
    sleep 2
    docker exec "$NAME" psql -U test -d erp_test -c "select 1" >/dev/null 2>&1 && break
  fi
  sleep 1
done

export DATABASE_URL="postgresql://test:test@localhost:55432/erp_test"
export NODE_ENV=development

(cd ../../packages/db && npx prisma migrate deploy)

node --import tsx --experimental-test-module-mocks --test --test-concurrency=1 \
  src/api/dispatch-order/dispatch-order.flow.integration.ts \
  src/api/dispatch-order/dispatch-order.concurrency.integration.ts \
  src/api/dispatch-order/dispatch-order.sorting.integration.ts \
  src/api/list-sort.integration.ts \
  src/api/organization-timezone.integration.ts
