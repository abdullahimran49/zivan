# Deploying ZIVAN

How to put the shop on Vercel, first as a demo for the client (sample pieces, no client accounts
yet), then for launch. The ordered launch checklist, in plain words, is
`docs/go-live.md`. Day-to-day operations and the one-time setup of Sentry, backups and the uptime
monitor are in `docs/runbook.md`.

## Demo deployment

### 1. Vercel project

1. Import the GitHub repository in Vercel. The framework is detected as Next.js. The build command
   comes from `vercel.json` (`npm run build:vercel`: database migrations, then the build).
2. The project deploys on Vercel's free plan (Hobby) or on Pro; nothing in the code differs. Hobby
   allows daily jobs only, so the scheduled jobs run from Cloudflare instead (step 6).
   **Vercel's terms allow Hobby only for "personal or non-commercial use", and it can take a project
   down without notice.** A shop that takes orders is commercial. If that happens, or to rule it
   out, upgrade to Pro in the Vercel dashboard: no code change is needed.

### 2. Database

1. In the project, open Storage, add **Neon** from the Marketplace and connect it to Production
   and Preview. For the real shop, use a separate Neon project connected to Production only
   (see "Staying on the free plans").
2. The integration sets `DATABASE_URL` (pooled, used by the site) and `DATABASE_URL_UNPOOLED`
   (direct, used by `prisma migrate deploy` at build time). Both are needed, and nothing else
   has to be set for the database.
3. In Neon, set the compute size to **0.25 CU, minimum and maximum**. The free plan allows 100
   compute hours a month (400 hours awake at that size) and **switches the database off at the
   limit until the next month**: the dashboard and checkout stop working. Neon sends no
   warning about compute hours on the free plan, so set up the early warning. See "Staying on the free plans" below.

### 3. Environment variables

Settings → Environment Variables, for Production and Preview. Generate each secret on its own:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

| Variable | Value |
| --- | --- |
| `ORDER_LINK_SECRET` | a generated secret |
| `BETTER_AUTH_SECRET` | a generated secret |
| `CRON_SECRET` | a generated secret (every scheduled job refuses to run without it) |
| `SITE_NOINDEX` | `1`, so search engines do not list the demo |

Everything else in `.env.example` is optional. Leave `NEXT_PUBLIC_SITE_URL` and `BETTER_AUTH_URL`
unset on a `*.vercel.app` address: the site uses Vercel's production domain. Then redeploy, so
the build sees the variables.

### 4. Sample pieces and the first Owner (demo only)

**These steps are for the demo's own database. Never use them for the real shop**, which has its own
steps in `docs/go-live.md`, B7.

1. In Neon, open the **demo's** project and copy its **direct** address (pooling off).
2. In PowerShell, in the project folder, run this **exactly as written** and paste the address when it asks. Type or paste values only when asked, never into the command itself: Windows saves every command you type to a file. The address and the password stay hidden.

   ```powershell
   $env:DATABASE_URL = [Net.NetworkCredential]::new("", (Read-Host "DEMO: direct database address" -AsSecureString)).Password
   ```

3. **Stop and compare.** This shows which database you are about to change:

   ```powershell
   ([uri]$env:DATABASE_URL).Host
   ```

   It must be the same as the host name in the **demo** project's connection details in Neon. If it isn't, go back to step 1.
4. Add the sample pieces. When it asks, copy the host name from the demo's page in Neon, not from the line above, so that two separate copies have to agree:

   ```powershell
   $env:SEED_ALLOW_REMOTE = Read-Host "DEMO host name, copied from Neon"
   ```

   ```powershell
   npx prisma db seed
   ```

   It refuses if the names differ, or if the database has real pieces, any order, or a staff account but no
   demo pieces. It can be run again on a demo with no orders; for a fresh start after that, use a new database.
5. Create the first Owner:

   ```powershell
   $env:STAFF_OWNER_EMAIL = Read-Host "Owner email"
   ```

   ```powershell
   $env:STAFF_OWNER_NAME = Read-Host "Owner name"
   ```

   ```powershell
   $env:STAFF_OWNER_PASSWORD = [Net.NetworkCredential]::new("", (Read-Host "Owner password" -AsSecureString)).Password
   ```

   ```powershell
   npm run staff:owner
   ```

6. Clear the values, then close the window:

   ```powershell
   Remove-Item Env:DATABASE_URL, Env:SEED_ALLOW_REMOTE, Env:STAFF_OWNER_EMAIL, Env:STAFF_OWNER_NAME, Env:STAFF_OWNER_PASSWORD
   ```

Then sign in at `/admin` and set up the authenticator app (every staff account must).

### 5. What the demo does without the client's accounts

| Feature | Without keys |
| --- | --- |
| Shop, bag, checkout (cash on delivery), Track order, exchanges | Works |
| Staff dashboard, orders desk, reports, discounts, pages | Works |
| Product photos and videos | Sample pieces show drawn placeholders. **Uploading photos fails** until R2 is set up (`R2_*`, `NEXT_PUBLIC_MEDIA_URL`; videos also need the CORS rule in the runbook) |
| Refund receipts | Need `R2_PRIVATE_BUCKET` |
| WhatsApp (order confirmation, tracking, bag reminders, 9 pm summary) | Nothing is sent. Staff use the one-tap links, and the bag reminder box is hidden |
| Shopper sign-in by email | Says sign-in is unavailable until Resend (`RESEND_API_KEY`, `ACCOUNT_FROM_EMAIL`) or SMTP is set up. Resend without a verified domain delivers only to its own account's address; with no domain, use a Gmail app password (`SMTP_HOST=smtp.gmail.com`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`) |
| Owners' 9 pm email | Not sent without Resend |
| Error alerts | Off without `NEXT_PUBLIC_SENTRY_DSN` |
| Courier booking | Staff type tracking numbers by hand (PostEx API not built: no public docs) |

### 6. Scheduler

A small Cloudflare Worker (`scripts/scheduler`, free plan) calls the jobs under `/api/cron` on the
hour and half hour, and opens `/api/health` every 5 minutes in between to keep the shop's server warm
for the next visitor. Its times are in `scripts/scheduler/schedule.json` (UTC). Until it is deployed, no
scheduled job runs. In the Cloudflare account that holds the photo buckets:

1. Set `SITE_URL` in `scripts/scheduler/wrangler.jsonc` to the shop's own address (the final one: a
   redirect counts as a failure, so the secret is never passed on).
2. Deploy it. The first time, Cloudflare asks you to sign in:

   ```bash
   npm run scheduler:deploy
   ```

3. Give it the same `CRON_SECRET` as Vercel. It asks for the value, so the secret is never in a file:

   ```bash
   npm run scheduler:secret
   ```

4. After the next hour or half hour, open Workers → `zivan-scheduler` → Logs. A failed run names the
   job and the answer it got (401 means the two secrets differ).

### 7. Staying on the free plans

- **Neon** sleeps after 5 idle minutes. Every visit and every job wakes it, so the jobs run together
  every 30 minutes. Never add a job or an uptime check that reads the database more often. The
  estimate is about 56 compute hours at 1,000 visits a month and 89 at 3,000, out of 100. **At 60
  hours, plan the upgrade** to Neon Launch (no minimum fee, about $6 to $15 a month).
- **Early warning:** set `LIMITS_ALERT_EMAIL`, `NEON_API_KEY` and `NEON_PROJECT_ID` on Vercel. Every
  morning the `check-limits` job reads Neon's compute, transfer and size and the photo storage, and
  emails that address when a limit is on course to run out before the month ends: weekly at first,
  daily when it is urgent. It needs email to be set up (Resend or SMTP).
- **No waiting:** scheduled pieces go live on the hour or half hour, which are the only times the
  editor offers. Order messages on WhatsApp go out at once and, if WhatsApp fails, again within seconds.
- **Not checked by the job:** Vercel's own limits (4 hours of server work, 1 million requests and
  100 GB of transfer a month) have no public reading on the free plan. Vercel notifies the account when
  a limit is reached, and the Usage page shows them. The nightly backups' own R2 bucket is not counted either.
- **Storage:** Neon's free 1 GB is enforced on each branch, counting every database on it. The job
  measures the branch the shop uses; a full preview branch only stops itself. Neon's own storage emails
  add up the whole project, so they can come earlier.
- Neon also allows 5 GB of transfer a month, and each nightly backup downloads the whole database.
- Keep previews and the demo in a different Neon project from the real shop: each has its own allowance.
- **Vercel Hobby** pauses a project that passes its limits. Check Usage in the dashboard weekly.

## Launch

1. Add the client's domain in Vercel and set `NEXT_PUBLIC_SITE_URL` to it (for example `https://zivan.pk`).
   Set `SITE_URL` in `scripts/scheduler/wrangler.jsonc` to the same address and deploy the scheduler again.
   **Do this before renaming or deleting a Vercel project the scheduler still points at:** `*.vercel.app`
   names can be taken by anyone, and whoever answers there receives `CRON_SECRET`. If it was done in the
   wrong order, change `CRON_SECRET` on Vercel (and redeploy) and in the scheduler.
2. Remove `SITE_NOINDEX`, then redeploy.
3. Do the one-time setup in `docs/runbook.md`: Sentry, backups, uptime monitor, R2 buckets and CORS.
4. Add the client's keys: R2 and Resend, and the shop's WhatsApp number at `/admin/settings` (the chat
   button needs no API). Optional, later: the WhatsApp Cloud API with approved templates
   (`docs/whatsapp-templates.md`) and `SUMMARY_WHATSAPP_TO`.
5. Do not run the seed on the production database. Delete the sample pieces from the dashboard, or
   start production on its own new Neon project before the client adds real pieces.
6. Test on a real iPhone and a low-end Android phone.
