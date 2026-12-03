import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";

/** Better Auth's endpoints for staff sign-in, 2FA and sessions. */
export const { GET, POST } = toNextJsHandler(auth);
