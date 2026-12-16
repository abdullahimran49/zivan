import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins/two-factor";
import { db } from "./db";
import { siteUrl } from "./seo";

/**
 * Staff sign-in: email + password, then a code from an authenticator app (TOTP) or a backup code.
 * Nobody can sign up: the Owner adds staff (src/lib/staff/accounts.ts), and the first Owner is
 * created with `npm run staff:owner`. Shoppers never use this.
 */
export const STAFF_PASSWORD_MIN = 12;

const secret = process.env.BETTER_AUTH_SECRET;
if (process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build" && (!secret || secret.length < 32)) {
  throw new Error("BETTER_AUTH_SECRET must be set to at least 32 random characters.");
}

export const auth = betterAuth({
  appName: "ZIVAN",
  // Falls back to the shop's address, which on Vercel is the production domain when nothing is set.
  baseURL: process.env.BETTER_AUTH_URL ?? siteUrl(),
  // A preview deployment answers on its own address; let staff sign in there too.
  trustedOrigins: [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL].filter(Boolean).map((host) => `https://${host}`),
  secret,
  basePath: "/api/auth",
  database: prismaAdapter(db, { provider: "postgresql" }),
  telemetry: { enabled: false },

  user: {
    modelName: "staffUser",
    additionalFields: {
      role: { type: "string", required: true, input: false },
      isActive: { type: "boolean", required: false, defaultValue: true, input: false },
    },
    // Staff change names and emails through the Owner, not the auth API.
    changeEmail: { enabled: false },
    deleteUser: { enabled: false },
  },
  session: {
    modelName: "staffSession",
    expiresIn: 60 * 60 * 12, // a working day
    updateAge: 60 * 60, // slide the expiry at most hourly
    freshAge: 60 * 15, // sensitive changes need a sign-in from the last 15 minutes
  },
  account: { modelName: "staffAccount" },
  verification: { modelName: "staffVerification" },

  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: STAFF_PASSWORD_MIN,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
  },

  rateLimit: {
    enabled: true,
    storage: "database",
    modelName: "staffRateLimit",
    window: 60,
    max: 60,
    customRules: {
      "/sign-in/email": { window: 60, max: 10 },
      "/two-factor/verify-totp": { window: 60, max: 10 },
      "/two-factor/verify-backup-code": { window: 60, max: 5 },
      "/change-password": { window: 60, max: 5 },
    },
  },

  databaseHooks: {
    session: {
      create: {
        // A deactivated account cannot start a session, whatever its password.
        before: async (session) => {
          const staff = await db.staffUser.findUnique({ where: { id: session.userId }, select: { isActive: true } });
          return staff?.isActive ? undefined : false;
        },
      },
    },
  },

  // Cookies are Secure whenever the base URL is https (every deployed site).
  advanced: { cookiePrefix: "zivan-staff" },

  plugins: [
    twoFactor({
      issuer: "ZIVAN",
      twoFactorTable: "staffTwoFactor",
      schema: { twoFactor: { modelName: "staffTwoFactor" } },
      trustDeviceMaxAge: 60 * 60 * 24 * 30,
    }),
    nextCookies(), // must stay last: lets server actions set the session cookie
  ],
});

export type StaffSessionData = typeof auth.$Infer.Session;
