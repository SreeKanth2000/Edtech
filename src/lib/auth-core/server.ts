import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { nextCookies } from "better-auth/next-js";
import { captcha, phoneNumber } from "better-auth/plugins";
import { getDb, type Db } from "@/db";
import * as schema from "@/db/schema";
import { sendEmail } from "@/lib/email";
import { sendOtpSms } from "@/lib/sms";
import { brand } from "@/config/brand";
import { hashPassword, verifyPassword } from "./password";
import { createPeopleRows } from "./people";

function build(db: Db) {
  const googleId = process.env.GOOGLE_CLIENT_ID;
  const googleSecret = process.env.GOOGLE_CLIENT_SECRET;
  const turnstileSecret = process.env.TURNSTILE_SECRET_KEY;

  return betterAuth({
    appName: brand.name,
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL: process.env.BETTER_AUTH_URL || process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
    // Production and staging accept only their own site; development any localhost port.
    trustedOrigins: process.env.NODE_ENV === "development" ? ["http://localhost:*"] : [],
    // Better Auth's per-IP limiter (on in production; strict on sign-in and sign-up).
    // AUTH_RATE_LIMIT=off exists only for load tests from one machine on staging:
    // set it for the test, then delete it (docs/SCALING.md).
    rateLimit: { enabled: process.env.NODE_ENV === "production" && process.env.AUTH_RATE_LIMIT !== "off" },
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: { user: schema.user, session: schema.session, account: schema.account, verification: schema.verification },
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      password: { hash: hashPassword, verify: verifyPassword },
      // Same behaviour as before: a reset link by email, valid for one hour.
      resetPasswordTokenExpiresIn: 60 * 60,
      sendResetPassword: async ({ user, url }) => {
        await sendEmail({
          to: user.email,
          subject: `Reset your ${brand.name} password`,
          text: `Choose a new password here (the link works for one hour):\n\n${url}\n\nIf you didn't ask for this, ignore this email.`,
        });
      },
      revokeSessionsOnPasswordReset: true,
    },
    socialProviders:
      googleId && googleSecret ? { google: { clientId: googleId, clientSecret: googleSecret } } : undefined,
    session: {
      expiresIn: 60 * 60 * 24 * 30, // 30 days
      updateAge: 60 * 60 * 24, // refresh once a day
      // Signed cookie copy of the session: most requests skip the session lookup in D1.
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },
    databaseHooks: {
      user: {
        create: {
          // handle_new_user: every account starts as a student with a profile.
          after: async (u) => {
            await createPeopleRows(db, u as { id: string; name: string; phoneNumber?: string | null });
          },
        },
      },
    },
    plugins: [
      // Phone OTP is for signing in to an existing account (sign-up collects class and board).
      phoneNumber({
        otpLength: 6,
        expiresIn: 5 * 60,
        allowedAttempts: 5,
        sendOTP: async ({ phoneNumber: phone, code }) => {
          await sendOtpSms(phone, code);
        },
      }),
      // Bot check on everything that creates accounts, checks passwords or sends
      // messages. Enforced here, so calling /api/auth directly can't skip it.
      // Off until TURNSTILE_SECRET_KEY is set (docs/SCALING.md).
      ...(turnstileSecret
        ? [
            captcha({
              provider: "cloudflare-turnstile",
              secretKey: turnstileSecret,
              endpoints: [
                "/sign-up/email",
                "/sign-in/email",
                "/sign-in/phone-number",
                "/request-password-reset",
                "/phone-number/send-otp",
                "/phone-number/request-password-reset",
              ],
            }),
          ]
        : []),
      nextCookies(), // must stay last
    ],
  });
}

export type Auth = ReturnType<typeof build>;

/** Better Auth for this request (the D1 binding only exists inside a request on Workers). */
export function getAuth(): Auth {
  return build(getDb());
}
