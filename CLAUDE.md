@AGENTS.md

# ZIVAN storefront, admin and API

Custom jewelry store for ZIVAN (Pakistan). Two lines: **Silver Jewelry** and **Fashion Jewelry**.
The approved plan is "ZIVAN — Website, Dashboard & Backend Plan v2"
(https://claude.ai/artifact/G6awTVEicDnKrJpqgi8ixm). Build only what is in its scope table;
anything else is a change request.

## Stack

- Next.js 16 App Router with Cache Components (`cacheComponents: true`), TypeScript, Tailwind CSS v4
- PostgreSQL on Neon (via Vercel Marketplace) + Prisma
- Hosting: Vercel Pro. Photos: Cloudflare R2, resized to WebP at upload (do not rely on Vercel image optimisation for product photos)
- Jobs: Vercel Cron + Inngest. Messaging: WhatsApp Cloud API, Resend. Errors: Sentry

Read the matching guide in `node_modules/next/dist/docs/` before using a Next.js API.

## Rules

- **Brand name is spelled ZIVAN.** Never type the brand name in a font as a logo: use the logo assets in `public/brand/`.
- **Design tokens only.** Colours, fonts, radii and spacing come from `src/app/globals.css` (`@theme`). No raw hex values in components, no default component-library styling left unstyled.
- **ZIVAN Gold (`gold`) is never used for text or button labels** (contrast under 3:1 on white). Use it for rules, icons and active states.
- **Money is integer paisa** (`priceMinor: Int`). Format with `formatPKR()` from `src/lib/money.ts`. Never use floats for money.
- Orders keep a frozen copy of prices and names. Changing a product or the silver rate never changes past orders.
- Stock changes happen inside a database transaction.
- Mobile first: build at 375 px, then scale. Every UI change is screenshotted at 375 px and 1440 px before it is called done.
- Accessibility: WCAG 2.2 AA, alt text on every image, visible focus, keyboard navigation, honour `prefers-reduced-motion`.
- Motion: fades and reveals 300–500 ms, no bouncing.
- No secrets in code. Env vars go in `.env.local` (git-ignored) and are documented in `.env.example`.
- Every database change goes through a Prisma migration.
- Type check, lint and tests pass before a commit.

## Commands

- `npm run dev` — local dev server
- `npm run build` — production build
- `npm run lint` — ESLint
- `npm run typecheck` — type check (runs `next typegen` first: `PageProps`/`LayoutProps` are generated into `.next/types`)
- `npm test` — unit tests (Vitest, `src/**/*.test.ts`)
- `npm run test:integration` — stock, hold and order tests against the local Postgres (`src/**/*.integration.test.ts`; refuses Neon, cleans up after itself)
- `npm run test:e2e` — end-to-end and accessibility tests (Playwright + axe) at 375 px and 1440 px; builds first. Full-page screenshots are attached to `playwright-report/`
- CI (`.github/workflows/ci.yml`) runs all of the above on every pull request and push to `main`. Work on a branch, one pull request per feature
- `npx prisma validate` / `npx prisma migrate dev` — database schema
- Local database: `npx prisma dev` (instance `zivan`); copy the URLs it prints into `.env.local` with `DATABASE_POOL_MAX=1` (see `.env.example`). Then `npx prisma migrate dev` and `npx prisma db seed` (demo catalog, repeatable, refuses Neon unless `SEED_ALLOW_REMOTE=1`)
- The storefront reads the catalog only through `src/lib/catalog.ts` (cached, tag `catalog`). Any admin write to catalog data must call `updateTag(CATALOG_TAG)`
- Vercel build command: `npm run build:vercel` (applies migrations, then builds)
- Staff dashboard at `/admin` (Better Auth, `src/lib/auth.ts`): email + password, then TOTP 2FA, which every account must set up. No sign-up; the first Owner comes from `npm run staff:owner` (reads `STAFF_OWNER_*`, also resets a locked-out Owner). Every staff page and server action starts with `requireStaff(permission)` from `src/lib/staff/session.ts`; role rules live in `src/lib/staff/roles.ts`. Admin writes run in one transaction with `audit()`
- Orders desk at `/admin/orders`: the workflow (statuses, who may do each step, queues, ORDER_RULES) is pure in `src/lib/admin/order-flow.ts`; `src/lib/admin/orders.ts` moves orders (row lock, status check, history and audit in one transaction; cancel and return put stock back and need `updateTag(CATALOG_TAG)`). Packers pack and book but never see phone numbers. `/api/cron/orders` (hourly) cancels unconfirmed orders after 48 h once a call was logged. Packing slips at `/admin/print/slips`
- Sales dashboard at `/admin/sales` (`sales.view`: Owner, Manager). Periods are Pakistan days, parsed strictly in `src/lib/admin/report-period.ts`; queries in `src/lib/admin/reports.ts` (parameterised `$queryRaw` only). CSV downloads at `/admin/sales/export/<report>` answer 401/403/404/400 rather than redirecting, and go through `toCsv` in `src/lib/admin/csv.ts` (formula-injection safe). Cost and margin only with `catalog.cost`
- Visit log (visitors, conversion, "Most viewed"): the shop's pages send events with `track()` (`src/components/analytics/track.ts`) to `POST /api/events`, which checks same-origin, size, type and rate (`src/lib/analytics/events.ts`, `limiter.ts`) and honours GPC/DNT. Stores a random `zv_vid` cookie id, never an IP, user agent or query string. `order_placed` is recorded only on the server. Events are deleted after 400 days (`/api/cron/prune-events`). Never send personal data in an event
- Owners' 9 pm summary email: `/api/cron/daily-summary` (16:00 UTC) through Resend (`RESEND_API_KEY`, `SUMMARY_FROM_EMAIL`; sends nothing without them). Counts and piece names only, never customer details. Every cron route checks `isCronRequest` from `src/lib/cron-auth.ts`
- Product photos: shrunk in the browser, then `src/lib/media/photos.ts` makes WebP at 480/960/1600 px and stores them in R2 (`.uploads/` in development, served by `/media`). Render them with `photoUrl`/`photoSrcSet` from `src/lib/media/url.ts`
- Exchanges and refunds: customers find their order at `/track` (order number + mobile, one generic error, limited per address and per order number in `src/lib/track.ts`) and ask from `/order/<token>/exchange` within 7 days of delivery; staff record WhatsApp requests on the order page. Rules (window, credit, O8 delivery fee, O9 settlement) are pure in `src/lib/exchanges/rules.ts`; `src/lib/exchanges/exchanges.ts` moves requests (row lock, status check, audit, stock in one transaction). Desk at `/admin/exchanges` (`orders.manage`). Pieces go back in stock only when received and marked sellable. Refund receipts are private (`src/lib/media/private-files.ts`, R2 bucket `R2_PRIVATE_BUCKET`, `.private-uploads/` locally) and served only by `/admin/exchanges/<id>/proof`
- Content pages (`/shipping`, `/returns`, `/size-guide`, `/care`, `/faq`, `/about`, `/contact`, `/privacy`, `/terms`, `/journal`) use `ContentPage` from `src/components/content/content-page.tsx` and quote live fees and the exchange window (`getStoreSettings`, `EXCHANGE_RULES`), never hard-coded numbers. The copy is a draft for the client's adviser (S8). The shop's WhatsApp number and email come from shop info (`getStoreSettings().shop`, through `contactFrom()` in `src/lib/contact.ts`), falling back to `CONTACT_WHATSAPP` and `CONTACT_EMAIL` until it is saved; pages fall back to Track order when they are unset
- Search: ranking is pure in `src/lib/search.ts` (normalise, plurals, Urdu-English `SYNONYMS`, spelling correction against the catalog's own words, prefix match while typing; every word must match). It runs over a cached in-memory index of live pieces (`searchProducts`, `suggestProducts`, `getPopularSearches` in `catalog.ts`), so no search service or extension is needed. Results as you type come from `GET /api/search` (capped query, per-address limit, public product fields only); the full page is `/search?q=` (noindex). Add new Urdu spellings to `SYNONYMS` with a test
- Wishlist: product ids in the shopper's browser (`zivan-wishlist`, rules pure in `src/lib/wishlist.ts`, store in `src/components/wishlist/wishlist-store.ts`); every heart is `WishlistButton`. `/wishlist` fetches fresh details from `POST /api/wishlist` (strict body, per-address limit, no-store), live pieces only, and lets the shopper clear pieces no longer for sale. Syncing to an account (`WishlistItem` table) comes with customer accounts
- Gifting hub at `/gifts`, edits at `/gifts/<edit>`: the edits are a fixed list in `src/lib/gifts.ts`. Occasions and recipients are collections with the same slug (curated by the shop); price bands are worked out from live prices. `/new` is the `new-in` collection, `/sets` every live set. `src/proxy.ts` answers unknown `/gifts/...` paths with a real 404 before rendering (with Cache Components a page's own `notFound()` streams after a 200); keep Proxy to cheap checks with no database
- Collections: hand-picked lists or saved rules (line, category, price band, in stock), rules pure in `src/lib/collections.ts` and shared by the shop and the dashboard. Desk at `/admin/collections` (`catalog.collections`: Owner, Manager); writes in `src/lib/admin/collections.ts` (row lock, audit, one transaction). Public page `/collections/<slug>`; featured ones fill the header menu per line through `GET /api/menu` (`getMenuCollections`, fetched when a menu first opens; never read catalog data in the shop layout, or every catalog edit re-renders every page). New in, Bestsellers and the gift-edit collections (`SYSTEM_COLLECTIONS`) keep their address and cannot be deleted; New in and Bestsellers stay hand-picked because badges read their links. `src/proxy.ts` redirects `/collections/new-in` and gift collections to their own pages. Listings read `?price=` (the menu's price links)
- Home page editor at `/admin/homepage` (`content.edit`: Owner, Manager): announcement bar, hero (words, buttons, photo) and featured collection rows. Content rules are pure in `src/lib/homepage.ts` (strict schema, links must stay on the shop, stored values read back with `parseHome`); writes in `src/lib/admin/homepage.ts` (one advisory lock, draft version check, audit, one transaction). Staff save a draft (Setting `home.draft`), preview it at `/preview/home` (staff only, noindex), then publish it (`home.published`, `updateTag(HOME_TAG)`); publishing names the previewed version, so a newer save is never published unseen. The shop reads it with `getHomeContent()`; the announcement bar reads it inside the layout's Suspense hole after `connection()`, never in the layout shell. Hero photos go through `storeHomePhoto` (`home/` keys); files no version uses are removed after save, publish or discard. Admin forms that can be refused submit with `onSubmit` + `startTransition`, not `action=`, so React does not reset what was typed
- Pages and journal at `/admin/pages` (`content.edit`): the seven text pages (about, shipping, returns, care, faq, privacy, terms) and journal posts are blocks (heading, paragraph, list, question, small print, photo), rules pure in `src/lib/content/blocks.ts` (strict schema; text allows only `**bold**`, `` `code` ``, `[links](/path | https:// | mailto:)` and placeholders like `{delivery_fee}` filled from live settings; never HTML). Built-in text lives in `src/lib/content/default-pages.ts` and shows until a version is published; size guide and contact stay in code. Writes in `src/lib/admin/pages.ts` (per-page advisory lock, draft version check, audit). Shop reads through `src/lib/page-content.ts` (tag `pages`); render with `BlocksView`/`BlocksPage`. Previews at `/preview/page/<slug>` (staff only, noindex). Photos via `storePagePhoto` (`pages/` keys), freed after save, publish, discard or delete
