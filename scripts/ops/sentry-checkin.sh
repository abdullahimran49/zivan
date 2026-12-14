#!/usr/bin/env bash
# Sends a Sentry cron check-in, so a backup or restore test that fails, hangs or never runs raises
# an alert. Usage: sentry-checkin.sh <monitor-slug> <in_progress|ok|error> "<crontab schedule>"
# Best effort: does nothing without NEXT_PUBLIC_SENTRY_DSN, and never fails the job itself.
set -u
slug="$1"; status="$2"; schedule="$3"
dsn="${NEXT_PUBLIC_SENTRY_DSN:-}"
[ -z "$dsn" ] && exit 0
# DSN: https://<public_key>@<host>/<project_id>
key="${dsn#*://}"; key="${key%%@*}"
host="${dsn#*@}"; host="${host%%/*}"
project="${dsn##*/}"
body=$(printf '{"status":"%s","monitor_config":{"schedule":{"type":"crontab","value":"%s"},"timezone":"UTC","checkin_margin":30,"max_runtime":60,"failure_issue_threshold":1,"recovery_threshold":1}}' "$status" "$schedule")
curl -fsS -m 10 -X POST "https://${host}/api/${project}/cron/${slug}/${key}/" \
  -H "Content-Type: application/json" --data-raw "$body" >/dev/null || echo "Sentry check-in failed (ignored)"
exit 0
