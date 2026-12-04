#!/bin/sh
set -e
# Apply database migrations on every start (idempotent)
node scripts/migrate.mjs
# Optionally create/refresh the first administrator from env
if [ -n "$ADMIN_EMAIL" ] && [ -n "$ADMIN_PASSWORD" ]; then
  node scripts/create-admin.mjs "$ADMIN_EMAIL" "$ADMIN_PASSWORD" "${ADMIN_NAME:-Administrator}"
fi
exec "$@"
