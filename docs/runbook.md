# ZIVAN runbook

What runs the shop, how to set it up once, and what to do when something goes wrong. Written for
the shop's owner and whoever looks after the site. Every account belongs to the client, with the
developer added as an admin.

## What runs where

| What | Where | Watched by |
| --- | --- | --- |
| Shop, dashboard, API | Vercel (Pro) | Uptime monitor; Sentry error alerts |
| Database | Neon Postgres | `/api/health`; Neon's own status page |
| Product photos, refund receipts | Cloudflare R2 (`R2_BUCKET`, `R2_PRIVATE_BUCKET`) | |
| Scheduled jobs (6) | Vercel Cron, listed in `vercel.json` | Sentry cron monitors (one per job) |
| Nightly database backup | GitHub Actions, `.github/workflows/backup.yml` | Sentry monitor `database-backup`; GitHub emails on failure |
| Monthly restore test | GitHub Actions, `.github/workflows/restore-test.yml` | Sentry monitor `backup-restore-test` |
| Emails | Resend | Daily summary arrives at 9 pm |
| WhatsApp messages | Meta WhatsApp Cloud API, retried every 10 minutes | Orders list shows unsent messages |

The scheduled jobs are all safe to run twice. Each checks the state of what it changes, and the
daily summary email is sent with an idempotency key.

## One-time setup

### 1. Sentry (error alerts and job monitors)

1. Create a Sentry organisation in the client's name and a **Next.js** project called `zivan`.
2. In Vercel, add the following under Settings → Environment Variables (Production and Preview):
   - `NEXT_PUBLIC_SENTRY_DSN` (Project Settings → Client Keys)
   - `SENTRY_ORG` and `SENTRY_PROJECT`
   - `SENTRY_AUTH_TOKEN` (an organisation token with the `project:releases` scope). It is only needed for readable stack traces: source maps are uploaded at build time and never served.
3. In GitHub, add the same DSN as the repository variable `SENTRY_DSN` (Settings → Secrets and variables → Actions → Variables).
4. Alerts: send new issues and cron monitor failures to the owner's and the developer's email.
   The job monitors create themselves on their first check-in. Each job reports at the start and
   the end of every run, so Sentry alerts when a job fails, runs over 5 minutes, or does not run
   at all. Jobs that run every 5 or 10 minutes alert after two misses in a row.

What Sentry receives: errors only. There is no performance tracing and no session replay.
Shoppers' phone numbers, email addresses, order links, query strings, cookies and form data are
removed before anything leaves the site (`src/lib/monitoring/scrub.ts`). The browser part loads
only once the page is idle, so it never slows a shopper's phone.

### 2. Backups (nightly, kept 30 days, encrypted)

1. **Encryption key.** On a trusted computer, install [age](https://age-encryption.org) and run `age-keygen -o zivan-backup-key.txt`.
   - The public key (`age1…`) goes in the GitHub variable `BACKUP_AGE_RECIPIENT`.
   - The whole private key line (`AGE-SECRET-KEY-…`) goes in the GitHub secret `BACKUP_AGE_IDENTITY`. The monthly restore test uses it.
   - Keep the key file in the owner's password manager as well. Without it the backups cannot be opened.
2. **Bucket.** In Cloudflare R2, create a private bucket, for example `zivan-backups`.
   - Add a lifecycle rule to that bucket that deletes objects after **30 days**.
   - Create two API tokens scoped to that bucket only: one with *Object Read & Write* for the backup, one with *Object Read* for the restore test.
3. **Database access.** In Neon, create a read-only role for backups and copy its **direct** connection string (not the pooled one).
4. **GitHub settings** (Settings → Secrets and variables → Actions):

   | Secrets | Variables |
   | --- | --- |
   | `BACKUP_DATABASE_URL` (the Neon read-only direct URL) | `BACKUP_AGE_RECIPIENT` |
   | `BACKUP_AGE_IDENTITY` | `R2_BACKUP_ENDPOINT` (`https://<account id>.r2.cloudflarestorage.com`) |
   | `R2_BACKUP_ACCESS_KEY_ID`, `R2_BACKUP_SECRET_ACCESS_KEY` | `R2_BACKUP_BUCKET` |
   | `R2_RESTORE_ACCESS_KEY_ID`, `R2_RESTORE_SECRET_ACCESS_KEY` | `BACKUP_PG_MAJOR` (Neon's Postgres major version, default `17`) |
   | | `SENTRY_DSN` |

5. Run **Database backup**, then **Backup restore test**, by hand from the Actions tab. Both must pass.

Notes:
- Both workflows are skipped until the `R2_BACKUP_BUCKET` variable is set, so nothing fails before setup.
- The backup job cannot delete anything. Old copies go only by the bucket's lifecycle rule.
- GitHub pauses scheduled workflows in a repository with no activity for 60 days. The Sentry `database-backup` monitor alerts when that happens. Re-enable the workflow in the Actions tab.

### 3. Photo bucket: allow video uploads

Product videos go from the staff member's browser straight to the photo bucket (`R2_BUCKET`), not
through the site, because a request to the site cannot carry more than 4.5 MB. In Cloudflare, open
R2 → the photo bucket → Settings → CORS policy, and add:

```json
[{ "AllowedOrigins": ["https://<domain>"], "AllowedMethods": ["PUT"], "AllowedHeaders": ["content-type"], "MaxAgeSeconds": 3600 }]
```

Without it, photos still work but adding a video says the upload did not finish.

### 4. Uptime monitor

Use any uptime service on the client's account (for example Better Stack or UptimeRobot), with
the shortest interval the plan allows, ideally every minute:

- `https://<domain>/`
- `https://<domain>/checkout`
- `https://<domain>/api/health`: answers 200 only when the site can reach its database, and 503 when it cannot.

Send alerts to the owner's phone and the developer's email.

### 5. Vercel and Neon

- The build command comes from `vercel.json` (`npm run build:vercel`): it applies database migrations, then builds.
- Install Neon through the Vercel Marketplace with **preview branches** turned on. Every preview deployment then gets its own copy of the database, so migrations run on a copy before they reach production.
- Production needs every variable in `.env.example` that is not marked optional. `CRON_SECRET` is required: without it, every scheduled job refuses to run.

## When the site is down

1. **Check the uptime monitor** to see which page fails.
   - `/api/health` answering 503 means the database cannot be reached: go to step 2.
   - Every page failing means the deployment itself: go to step 3.
2. **Database.** Check [Neon's status page](https://neonstatus.com) and the project's dashboard. If the database was changed by mistake, see *Restoring the database* below.
3. **Deployment.** In Vercel → Deployments, find the last deployment that worked and use **Instant Rollback**. This takes seconds and does not touch the database. Then look at the failed deployment's build log, and at Sentry for the error.
4. **One feature broken** (for example, checkout errors). Sentry shows the error with the page and the time. When a shopper sends the reference code their error page showed, search Sentry for `digest:<code>`.
5. **Let shoppers know.** While it is being fixed, post on the shop's WhatsApp and Instagram. Orders already placed are safe in the database.

## Restoring the database

**First choice: Neon point-in-time restore.** Use it for mistakes found quickly (within Neon's history window, which depends on the plan).
In Neon, restore the production branch to a moment just before the mistake. Neon keeps the
current state as a backup branch, so the restore itself can be undone.

**From a nightly backup.** Use it for older mistakes, or when Neon itself is lost:

```bash
# 1. Download the backup you want (newest first).
aws s3 ls s3://zivan-backups/db/ --recursive --endpoint-url "$R2_BACKUP_ENDPOINT"
aws s3 cp s3://zivan-backups/db/2026/12/zivan-2026-12-14T2100Z.dump.age . --endpoint-url "$R2_BACKUP_ENDPOINT"
# 2. Decrypt it with the private key from the password manager.
age --decrypt --identity zivan-backup-key.txt --output zivan.dump zivan-2026-12-14T2100Z.dump.age
# 3. Restore into a NEW empty Neon branch or database (never over production directly).
pg_restore --no-owner --no-privileges --dbname "$NEW_DATABASE_URL" zivan.dump
# 4. Check it.
psql "$NEW_DATABASE_URL" -f scripts/ops/check-restore.sql
```

Then point Vercel's `DATABASE_URL` at the restored database and redeploy. Alternatively, copy back
only the rows that were lost. Orders placed after the backup was taken are not in it: compare with
the WhatsApp messages and courier bookings from that time.

## Deploying safely

- Work happens on a branch with one pull request per change. CI must pass first: type check, lint, unit, integration and end-to-end tests.
- Database migrations only **add** (new tables, new columns that are optional or have defaults) in the release that ships them. Removing or renaming something happens in a later release, once nothing uses it. That way an Instant Rollback always works with the database as it is.
- After a deployment, open the home page, a product, the bag and checkout. Watch Sentry for new issues for the next hour.

## Monthly checklist

- The restore test passed. If it failed, Sentry and GitHub raise the alert. Fix it the same week.
- No unresolved Sentry issues older than a week.
- Every scheduled-job monitor in Sentry is green.
- Neon, Vercel, R2 and Resend usage is within plan. Check each billing page.
- Staff list: everyone who has left is deactivated, and every account has 2FA.
