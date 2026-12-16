# Deploying ZIVAN

How to put the shop on Vercel, first as a demo for the client (sample pieces, no client accounts
yet), then for launch. Day-to-day operations and the one-time setup of Sentry, backups and the
uptime monitor are in `docs/runbook.md`.

## Demo deployment

### 1. Vercel project

1. Import the GitHub repository in Vercel. The framework is detected as Next.js. The build command
   comes from `vercel.json` (`npm run build:vercel`: database migrations, then the build).
2. The team must be on **Vercel Pro**. `vercel.json` has jobs that run every 5, 10 and 30 minutes.
   Hobby allows daily jobs only, and Vercel refuses the deployment.

### 2. Database

1. In the project, open Storage, add **Neon** from the Marketplace and connect it to Production
   and Preview. Turn on preview branches.
2. The integration sets `DATABASE_URL` (pooled, used by the site) and `DATABASE_URL_UNPOOLED`
   (direct, used by `prisma migrate deploy` at build time). Both are needed, and nothing else
   has to be set for the database.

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

### 4. Sample pieces and the first Owner

From a computer with the repository checked out, using the **direct** connection string
(Neon → Connection details, pooling off). Keep it in a shell variable, never in a file you commit:

```bash
DATABASE_URL="<neon direct url>" SEED_ALLOW_REMOTE=1 npx prisma db seed
```

```bash
DATABASE_URL="<neon direct url>" STAFF_OWNER_EMAIL="..." STAFF_OWNER_NAME="..." STAFF_OWNER_PASSWORD="..." npm run staff:owner
```

The seed is repeatable. It refuses a Neon database unless `SEED_ALLOW_REMOTE=1` is set. Then sign
in at `/admin` and set up the authenticator app (every staff account must).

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

## Launch

1. Add the client's domain in Vercel and set `NEXT_PUBLIC_SITE_URL` to it (for example `https://zivan.pk`).
2. Remove `SITE_NOINDEX`, then redeploy.
3. Do the one-time setup in `docs/runbook.md`: Sentry, backups, uptime monitor, R2 buckets and CORS.
4. Add the client's keys: R2, Resend, the WhatsApp Cloud API with approved templates
   (`docs/whatsapp-templates.md`), and `SUMMARY_WHATSAPP_TO`.
5. Do not run the seed on the production database. Delete the sample pieces from the dashboard, or
   start production on a fresh Neon branch before the client adds real pieces.
6. Test on a real iPhone and a low-end Android phone.
