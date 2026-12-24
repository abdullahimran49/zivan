import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { E2E_WHATSAPP_SECRET, E2E_WHATSAPP_VERIFY_TOKEN } from "./e2e/whatsapp-keys";

// E2E_PORT runs the suite beside another server already on 3100 (another checkout's tests).
const PORT = Number(process.env.E2E_PORT) || 3100;

/** A private (10.x) address that changes every time the config loads. */
const testAddress = () => `10.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}.${1 + Math.floor(Math.random() * 254)}`;

// The shop's number (made up), so the WhatsApp buttons show. The shopping assistant answers from a
// fixed script, so its tests need no model or key.
const pageEnv = { CONTACT_WHATSAPP: "0300 0000000", ASSISTANT_PROVIDER: "script" };

/** The settings that end up in prerendered pages, as a hash (never the values). */
const buildKey = (() => {
  const env: Record<string, string | undefined> = { ...process.env, ...pageEnv };
  const shapes = /^(NEXT_PUBLIC_|CONTACT_|ASSISTANT_|VERCEL|SITE_NOINDEX$|DATABASE_URL$)/;
  const values = Object.keys(env).filter((name) => shapes.test(name)).sort().map((name) => [name, env[name]]);
  return createHash("sha256").update(JSON.stringify(values)).digest("hex");
})();

/**
 * Whether the production build in .next is newer than everything it is built from, so a local
 * re-run that only changed tests can skip the 2-3 minute build. Any change to the site's code,
 * styles, public files, schema, config, packages or env files means a fresh build, and so does one made
 * with other settings (or by hand): prerendered pages would not match the server. E2E_REBUILD=1 forces one. CI always builds in its own step.
 */
function buildIsCurrent(): boolean {
  if (process.env.E2E_REBUILD === "1") return false;
  const buildId = ".next/BUILD_ID";
  const stamp = ".next/e2e-build-key"; // written after the build by e2e/stamp-build.mjs
  if (!existsSync(buildId) || !existsSync(stamp) || readFileSync(stamp, "utf8") !== buildKey || statSync(stamp).mtimeMs < statSync(buildId).mtimeMs) return false;
  const builtAt = statSync(buildId).mtimeMs;
  const newer = (path: string): boolean => {
    if (!existsSync(path)) return false;
    const st = statSync(path);
    if (!st.isDirectory()) return st.mtimeMs > builtAt;
    return readdirSync(path).some((name) => newer(join(path, name)));
  };
  const inputs = ["src", "public", "prisma/schema.prisma", "next.config.ts", "tsconfig.json", "package.json", "package-lock.json", "postcss.config.mjs", ".env", ".env.local", ".env.production", ".env.production.local"];
  return !inputs.some(newer);
}

const localServer = buildIsCurrent() ? `npm run start -- -p ${PORT}` : `npm run build && node e2e/stamp-build.mjs && npm run start -- -p ${PORT}`;
if (!process.env.CI && process.env.TEST_WORKER_INDEX === undefined) console.log(localServer.startsWith("npm run build") ? "[e2e] Building the site first." : "[e2e] The build is current: skipping it (E2E_REBUILD=1 to force).");

/**
 * End-to-end tests run against a production build at the two sizes every UI change is checked at:
 * 375 px (phone) and 1440 px (desktop). In CI the build step runs before this; locally it builds
 * first unless the build is already current (see buildIsCurrent).
 */
export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Saving forms (an order, a piece) redirects after a database transaction; with every test running
  // at once, that can take longer than the 5 s default. Locally `prisma dev` serves one connection at a
  // time to both projects, so a heavy page can queue for 10 s or more: wait longer there.
  expect: { timeout: process.env.CI ? 10_000 : 30_000 },
  timeout: process.env.CI ? 30_000 : 90_000,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  // Each size shops from its own address, fresh each run, as real shoppers do: limits counted per
  // address (orders, sign-in) then hold for one size without catching the other or an earlier run.
  projects: [
    { name: "mobile", use: { ...devices["Pixel 7"], viewport: { width: 375, height: 812 }, extraHTTPHeaders: { "x-forwarded-for": testAddress() } } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, extraHTTPHeaders: { "x-forwarded-for": testAddress() } } },
    // Safari's engine (WebKit) at the same two sizes: iPhone Safari and desktop Safari are launch
    // targets. The staff dashboard is tested in Chrome only (its test accounts are made per Chrome project).
    { name: "mobile-safari", testIgnore: /staff\.spec\.ts/, use: { ...devices["iPhone 13"], viewport: { width: 375, height: 812 }, extraHTTPHeaders: { "x-forwarded-for": testAddress() } } },
    { name: "desktop-safari", testIgnore: /staff\.spec\.ts/, use: { ...devices["Desktop Safari"], viewport: { width: 1440, height: 900 }, extraHTTPHeaders: { "x-forwarded-for": testAddress() } } },
  ],
  webServer: {
    command: process.env.CI ? `npm run start -- -p ${PORT}` : localServer,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 240_000,
    // Staff sign-in checks requests come from its own address.
    // Sign-in emails are written to this folder, where the tests read the code (see e2e/mail.ts).
    // WhatsApp messages likewise go to a folder, and the tests sign their own webhook deliveries.
    env: {
      BETTER_AUTH_URL: `http://localhost:${PORT}`,
      MAIL_OUTBOX_DIR: ".e2e-mail",
      WHATSAPP_OUTBOX_DIR: ".e2e-whatsapp",
      WHATSAPP_APP_SECRET: E2E_WHATSAPP_SECRET,
      WHATSAPP_VERIFY_TOKEN: E2E_WHATSAPP_VERIFY_TOKEN,
      ...pageEnv,
      E2E_BUILD_KEY: buildKey,
    },
  },
});
