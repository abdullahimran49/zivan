#!/usr/bin/env bash
# Nightly database backup (run by .github/workflows/backup.yml; see docs/runbook.md).
# Dumps the database, checks the dump can be read, encrypts it to the client's age public key and
# uploads it to the private R2 backup bucket. The bucket's lifecycle rule deletes copies after
# 30 days, so this job never needs permission to delete anything.
#
# Needs: BACKUP_DATABASE_URL (direct, not pooled), BACKUP_AGE_RECIPIENT (age1...), R2_BACKUP_ENDPOINT,
# R2_BACKUP_BUCKET, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY. Tools: pg_dump/pg_restore of the
# database's major version, age, aws.
set -euo pipefail
for v in BACKUP_DATABASE_URL BACKUP_AGE_RECIPIENT R2_BACKUP_ENDPOINT R2_BACKUP_BUCKET AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY; do
  [ -n "${!v:-}" ] || { echo "Missing $v"; exit 1; }
done
export AWS_DEFAULT_REGION=auto AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required

work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
stamp=$(date -u +%Y-%m-%dT%H%MZ)
key="db/$(date -u +%Y/%m)/zivan-${stamp}.dump.age"

pg_dump --format=custom --compress=9 --no-owner --no-privileges --file="$work/zivan.dump" "$BACKUP_DATABASE_URL"
# A dump that pg_restore cannot list is useless: fail now, not on the day it is needed.
tables=$(pg_restore --list "$work/zivan.dump" | grep -c " TABLE DATA " || true)
[ "$tables" -gt 0 ] || { echo "The dump has no table data"; exit 1; }

age --recipient "$BACKUP_AGE_RECIPIENT" --output "$work/zivan.dump.age" "$work/zivan.dump"
rm "$work/zivan.dump"
aws s3 cp "$work/zivan.dump.age" "s3://${R2_BACKUP_BUCKET}/${key}" --endpoint-url "$R2_BACKUP_ENDPOINT" --only-show-errors
size=$(wc -c < "$work/zivan.dump.age")
echo "Backed up ${tables} tables to ${key} (${size} bytes, encrypted)"
