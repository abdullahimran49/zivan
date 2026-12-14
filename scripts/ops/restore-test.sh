#!/usr/bin/env bash
# Monthly restore test (run by .github/workflows/restore-test.yml; see docs/runbook.md).
# Downloads the newest backup, decrypts it, restores it into an empty database and checks it:
# the tables are there, the catalog and staff are not empty, and the backup is recent.
#
# Needs: BACKUP_AGE_IDENTITY (the private key, AGE-SECRET-KEY-...), RESTORE_DATABASE_URL (an empty
# database to restore into), R2_BACKUP_ENDPOINT, R2_BACKUP_BUCKET, AWS_ACCESS_KEY_ID,
# AWS_SECRET_ACCESS_KEY. Optional: BACKUP_MAX_AGE_HOURS (default 48).
set -euo pipefail
for v in BACKUP_AGE_IDENTITY RESTORE_DATABASE_URL R2_BACKUP_ENDPOINT R2_BACKUP_BUCKET AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY; do
  [ -n "${!v:-}" ] || { echo "Missing $v"; exit 1; }
done
export AWS_DEFAULT_REGION=auto AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
here=$(cd "$(dirname "$0")" && pwd)

work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
latest=$(aws s3 ls "s3://${R2_BACKUP_BUCKET}/db/" --recursive --endpoint-url "$R2_BACKUP_ENDPOINT" | awk '{print $4}' | grep '\.dump\.age$' | sort | tail -n 1)
[ -n "$latest" ] || { echo "No backups found in ${R2_BACKUP_BUCKET}/db/"; exit 1; }
echo "Newest backup: ${latest}"

# The file name carries the time it was taken (zivan-YYYY-MM-DDTHHMMZ): it must be recent.
taken=$(basename "$latest" | sed -E 's/^zivan-([0-9-]+)T([0-9]{2})([0-9]{2})Z.*/\1 \2:\3/')
age_hours=$(( ( $(date -u +%s) - $(date -u -d "$taken" +%s 2>/dev/null || date -u -j -f "%Y-%m-%d %H:%M" "$taken" +%s) ) / 3600 ))
echo "Taken ${age_hours} hours ago"
[ "$age_hours" -le "${BACKUP_MAX_AGE_HOURS:-48}" ] || { echo "The newest backup is too old: backups have stopped"; exit 1; }

aws s3 cp "s3://${R2_BACKUP_BUCKET}/${latest}" "$work/zivan.dump.age" --endpoint-url "$R2_BACKUP_ENDPOINT" --only-show-errors
printf '%s\n' "$BACKUP_AGE_IDENTITY" > "$work/key.txt"
age --decrypt --identity "$work/key.txt" --output "$work/zivan.dump" "$work/zivan.dump.age"
rm "$work/key.txt" "$work/zivan.dump.age"

pg_restore --no-owner --no-privileges --dbname="$RESTORE_DATABASE_URL" "$work/zivan.dump" || echo "pg_restore reported problems (checked below)"
psql "$RESTORE_DATABASE_URL" -v ON_ERROR_STOP=1 -f "$here/check-restore.sql"
echo "Restore test passed"
