# ZIVAN go-live checklist

Do the steps in order. Each one says what to do, how to check it worked, and how to go back.
Everything here needs your own sign-in, so nothing is done for you. More detail: `docs/deploy.md`
and `docs/runbook.md`.

**Keep safe:** never paste a password, key or database address into chat, GitHub or a file in the
project. Keep them in a password manager.

**The plan:** update the demo first and let the client try it (Part A). Then build the real shop as a
second, separate project with its own empty database (Parts B and C). The two share the code but no
data, so nothing you do in the real shop's dashboard can touch the demo.

**A merge goes live.** Once a Vercel project is connected to GitHub, every merge into `main` puts a
new version on that site by itself, database changes included. That is true for the demo and for the
real shop. So merge only when GitHub's checks are green, and not in the middle of a busy sale.

---

## Part A: Update the demo

The demo still runs old code, with the search and bag bugs that are now fixed.

### A1. Put the latest version on the demo (Vercel)

1. Open the demo's project in Vercel, then **Settings → Git**. It should say it is connected to `abdullahimran49/zivan` with `main` as the production branch. If not, connect it.
2. Open **Settings → Environment Variables**. Check that `CRON_SECRET`, `ORDER_LINK_SECRET`, `BETTER_AUTH_SECRET` and `SITE_NOINDEX` (set to `1`) are there. **Don't change the first three if they exist.**
3. Open **Deployments**, choose **Create Deployment** and pick `main`.

- **Check:** the deployment says *Ready* and shows the latest commit from `main`. On the demo, search for `earrings`, open a piece, add it to the bag and open the bag.
- **Go back:** **Instant Rollback** on the project's page. The free plan can only go back to the version just before, so check the site before you deploy again. **After a rollback, new versions stop going live by themselves.** When the fix is ready, open it in **Deployments** and choose **Promote** to switch that back on.
- **To freeze the demo** (for example, while the client is testing it): **Settings → Git → Disconnect**. Merges no longer change it. Connect it again to update it.

### A2. Set the database size (Neon)

1. Open the demo's project in Neon, then its compute settings.
2. Set the size to **0.25** for both minimum and maximum.

- **Check:** the project page shows 0.25 CU. The site still opens.
- **Go back:** set the old numbers again.

### A3. Start the timer for the demo (Cloudflare)

Until this is done, no timed job runs: scheduled pieces don't go live and expired bags don't release their stock on quiet days.

1. In a terminal, in the project folder on the latest `main`, run this. It opens Cloudflare and asks you to sign in. Use the account that holds the photos.

   ```powershell
   npm run scheduler:deploy
   ```

2. Then run this, and paste the **same** `CRON_SECRET` as on Vercel when it asks. If you can't see the old value on Vercel, make a new one, save it in both places, and redeploy the demo.

   ```powershell
   npm run scheduler:secret
   ```

- **Check:** wait until the next hour or half hour. In Cloudflare open **Workers → zivan-scheduler → Logs**. The run should have no error. `401` means the two secrets are different.
- **Go back:** in Cloudflare, delete the `zivan-scheduler` Worker. The shop keeps working; only the timed jobs stop.

### A4. Let the client try it

Ask them to open it on their own phone, place a cash-on-delivery order, and find it at **Track order**. Then confirm and cancel that order in the dashboard.

---

## Part B: Prepare the real shop

### B1. Business steps to start early

- [ ] **FBR income tax registration.** Couriers may not serve sellers who aren't registered, so this can hold up the launch.
- [ ] **Courier account** for cash on delivery.
- [ ] **The domain** (for example a `.pk` from PKNIC, about Rs 4,200 for two years), in the client's name.
- [ ] **The client's approval** of the shipping, returns, privacy and terms pages.
- [ ] **Tell the client in writing** that the shop starts on Vercel's free plan, which is meant for non-commercial sites. Vercel could pause it without notice; the fix is Vercel Pro at $20 a month. Keep a card ready.
- [ ] **Decide on the public GitHub repository.** Anyone can read the code today. Private is safer.

### B2. Move the domain to Cloudflare (Cloudflare and the domain seller)

1. In Cloudflare, add the domain on the **Free** plan. It gives you two nameservers.
2. At the domain seller, replace the nameservers with those two.

- **Check:** Cloudflare shows the domain as **Active**. This can take up to a day.
- **Go back:** put the old nameservers back at the domain seller.

### B3. Photo storage (Cloudflare R2)

1. Create two buckets: one for photos, and one private bucket for refund receipts.
2. Connect `media.<your domain>` to the photo bucket (**Settings → Custom domains**). Leave the private bucket with no public address.
3. Add the CORS rule from `docs/runbook.md`, section 3, to the photo bucket. Product videos need it.
4. Create an API token with *Object Read & Write* for these two buckets only.

- **Check:** upload any small picture to the photo bucket and open `https://media.<your domain>/<its name>` in a browser. Then delete it.
- **Go back:** remove the custom domain. Nothing uses it yet.

### B4. Email

Customers need it to sign in. You need it for the free-limit warnings.

1. Create a **Resend** account, add the domain, and add the records it shows to Cloudflare.
2. Create an API key.

- **Check:** Resend shows the domain as **Verified**.
- **Go back:** delete the key. Checkout still works; only sign-in emails and warnings stop.

### B5. The real database (Neon)

1. Create a **new project** in **Singapore**, separate from the demo. The region can't be changed later.
2. Set the compute size to **0.25** for both minimum and maximum.
3. In the organisation's settings, create an API key **for this project only**, and note the project ID.

- **Check:** the project shows Singapore and 0.25 CU.
- **Go back:** delete the project. It is still empty.

### B6. The real site (Vercel)

1. Create a **new project** from the same GitHub repository. Connect the new Neon database to it for **Production** only.
2. Add these variables for Production. Make a **new** value for each secret; don't copy the demo's.

   | Name | Value |
   | --- | --- |
   | `ORDER_LINK_SECRET`, `BETTER_AUTH_SECRET`, `CRON_SECRET` | three different generated secrets |
   | `NEXT_PUBLIC_SITE_URL` | `https://<your domain>` |
   | `NEXT_PUBLIC_MEDIA_URL` | `https://media.<your domain>` |
   | `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | from B3 |
   | `R2_BUCKET`, `R2_PRIVATE_BUCKET` | the two bucket names |
   | `RESEND_API_KEY` | from B4 |
   | `ACCOUNT_FROM_EMAIL`, `SUMMARY_FROM_EMAIL` | for example `ZIVAN <hello@<your domain>>` |
   | `LIMITS_ALERT_EMAIL` | your own email: it gets the free-limit warnings |
   | `NEON_API_KEY`, `NEON_PROJECT_ID` | from B5 |
   | `SITE_NOINDEX` | `1` for now, so Google doesn't list it early |

   To make a secret, run this once for each:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```

3. In **Settings → Build and Deployment → Ignored Build Step**, choose **Only build production**. Test versions of unfinished work then don't use up the free plan.
4. Deploy. **Every time you change a variable, redeploy**, or the site keeps the old one.

- **Check:** the deployment says *Ready*, and the shop opens with no pieces in it.
- **Go back:** fix the variable and redeploy. No customer can see this site yet.

### B7. The owner's sign-in

1. In Neon, open the **real** shop's project and copy its **direct** address (pooling off).
2. In PowerShell, in the project folder, run this **exactly as written** and paste the address when it asks. Type or paste values only when asked, never into the command itself: Windows saves every command you type to a file. The address and the password stay hidden.

   ```powershell
   $env:DATABASE_URL = [Net.NetworkCredential]::new("", (Read-Host "REAL shop: direct database address" -AsSecureString)).Password
   ```

3. **Stop and compare.** This shows which database you are about to change:

   ```powershell
   ([uri]$env:DATABASE_URL).Host
   ```

   It must be the same as the host name in the **real** project's connection details in Neon, and different from the demo's. If it isn't, go back to step 1.
4. Choose a password of at least 12 characters. Leave out the shop's name and any part of the email address, and don't reuse one from another site: those may be refused.
5. Run these one at a time. The last one shows the database's name again before it saves.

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
   Remove-Item Env:DATABASE_URL, Env:STAFF_OWNER_EMAIL, Env:STAFF_OWNER_NAME, Env:STAFF_OWNER_PASSWORD
   ```

- **Check:** sign in at `/admin` and set up the authenticator app. It asks for it the first time.
- **Go back:** run the same commands again. It resets the password and the app.

**Never run the seed command on this database.** It adds the demo pieces and invented reviews. The command also refuses a database with a staff account but no demo pieces, which is what this one is now.

### B8. Backups (GitHub, Cloudflare and Neon)

They have never run. **Don't take a real order until both checks pass.**

1. Follow `docs/runbook.md`, section 2: make the key, a private backup bucket that deletes after 30 days, a read-only database login, and the GitHub settings.
2. Save the key file in the password manager. Without it, the backups can't be opened.

- **Check:** in GitHub, open **Actions**. Run **Database backup**, then **Backup restore test**. Both must be green.
- **Go back:** delete the GitHub variable `R2_BACKUP_BUCKET`. The backups switch off again.

---

## Part C: Open the shop

### C1. Fill it in (dashboard)

- [ ] **Settings:** the shop's own WhatsApp number, email, Instagram, delivery fees and cash-on-delivery rules.
- [ ] **Pieces:** real photos, prices, stock and sizes.
- [ ] **Home page:** the hero photo, the announcement bar and the featured rows.

- **Check:** open the shop on a phone and tap the WhatsApp button. It should open a chat with the owner's number. It needs no WhatsApp Business API.
- **Go back:** change the number in Settings. It updates on the shop straight away.

### C2. Connect the domain (Vercel and Cloudflare)

1. In the **real** Vercel project, add the domain under **Settings → Domains**. It shows the records to add.
2. Add them in Cloudflare with the cloud icon **grey** ("DNS only").

- **Check:** `https://<your domain>` opens the shop with a padlock.
- **Go back:** remove the records in Cloudflare.

### C3. Point the timer at the real shop (Cloudflare)

There is one timer, so from now on it serves the real shop and no longer the demo.

1. In `scripts/scheduler/wrangler.jsonc`, set `SITE_URL` to `https://<your domain>`. Use the exact address the shop ends up on, with or without `www`.
2. Run both commands from A3 again. This time paste the **real** shop's `CRON_SECRET`.

- **Check:** the next hour or half hour's run has no error in **Workers → zivan-scheduler → Logs**. Schedule a test piece for the next half hour; it should go live on time.
- **Go back:** put the old address back and run both commands with the demo's secret.

**Don't rename or delete the demo's Vercel project before this step.** Anyone could take its old address and would then receive the secret. If that happened, change `CRON_SECRET` on Vercel, redeploy, and run `npm run scheduler:secret` again.

### C4. Test like a customer

- [ ] Place a real order on a phone, find it at **Track order**, then confirm, pack and cancel it. The stock should come back.
- [ ] Sign in as a customer. The email should arrive within a minute.
- [ ] Open the shop on Jazz, Zong, Telenor, Ufone and a home connection.
- [ ] Try it on an iPhone and on a cheap Android phone.

### C5. Open to everyone

1. In Vercel, delete `SITE_NOINDEX` and redeploy.
2. Add a free **UptimeRobot** check on `https://<your domain>/api/health` every 5 minutes, sending alerts to your phone. Don't check other pages that often: it would use up the free database.

- **Check:** `https://<your domain>/robots.txt` no longer says `Disallow: /` on its own.
- **Go back:** set `SITE_NOINDEX` to `1` and redeploy.

---

## Part D: After opening

**Every week**, look at:

| Where | Act when |
| --- | --- |
| Vercel → Usage | anything passes 70% of its limit |
| Neon → compute hours | it passes 60 of 100 in a month |
| GitHub → Actions | a backup is red or missing |
| Cloudflare → zivan-scheduler → Logs | runs keep failing |

The shop also emails `LIMITS_ALERT_EMAIL` when Neon or photo storage is running out. It can't see Vercel's limits, so check those yourself.

**If something goes wrong**

| What you see | What to do |
| --- | --- |
| Vercel says the project is paused | Upgrade to **Vercel Pro**. No code changes |
| Pages open, but checkout or the dashboard fails | Open Neon. If the month's hours ran out, upgrade the project to **Launch** (no fixed fee; an estimated $6–15 a month). It comes back by itself |
| A new version broke something | Vercel → **Instant Rollback** to the version before. When the fix is ready, **Promote** it in Deployments: until then, new versions don't go live |
| Data was deleted or changed by mistake | Neon's free plan can go back **6 hours**, so act the same day. After that, use a nightly backup (`docs/runbook.md`) |
| Timed jobs stopped | Check the scheduler's log. `401` means the secrets differ: run `npm run scheduler:secret` again |
