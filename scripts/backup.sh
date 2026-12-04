#!/bin/sh
# Usage: DATABASE_URL=... ./scripts/backup.sh [output-dir]
# Creates a compressed, restorable dump (includes original uploaded files, stored in the DB).
set -e
OUT=${1:-backups}
mkdir -p "$OUT"
FILE="$OUT/portal-$(date +%Y%m%d-%H%M%S).dump"
pg_dump --format=custom --no-owner --dbname="$DATABASE_URL" --file="$FILE"
echo "Backup written to $FILE"
# Restore with:  pg_restore --clean --if-exists --no-owner --dbname="$DATABASE_URL" "$FILE"
