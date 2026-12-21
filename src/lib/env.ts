/** Reads a required environment variable, failing loudly if it is missing. */
function required(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(`Missing environment variable ${name}. Copy .env.example to .env.local and fill it in.`);
  }
  return value;
}

export const serverEnv = {
  /** Parent consent by SMS OTP gates students until verified. Off unless REQUIRE_PARENT_CONSENT=true. */
  requireParentConsent: () => process.env.REQUIRE_PARENT_CONSENT === "true",
  consentOtpSecret: () => required("CONSENT_OTP_SECRET", process.env.CONSENT_OTP_SECRET),
  msg91AuthKey: () => process.env.MSG91_AUTH_KEY || null,
  msg91TemplateId: () => process.env.MSG91_TEMPLATE_ID || null,

  // Services from the technical plan. Optional: each returns null until it is set up,
  // and the feature that needs it stays off.
  aiApiKey: () => process.env.AI_API_KEY || null,
  /** Monthly AI spend cap in rupees (default 10,000). */
  aiMonthlySpendLimitInr: () => {
    const n = Number(process.env.AI_MONTHLY_SPEND_LIMIT_INR);
    return Number.isFinite(n) && n > 0 ? n : 10000;
  },
  razorpayKeyId: () => process.env.RAZORPAY_KEY_ID || null,
  razorpayKeySecret: () => process.env.RAZORPAY_KEY_SECRET || null,
  razorpayWebhookSecret: () => process.env.RAZORPAY_WEBHOOK_SECRET || null,
  stripeSecretKey: () => process.env.STRIPE_SECRET_KEY || null,
  stripeWebhookSecret: () => process.env.STRIPE_WEBHOOK_SECRET || null,
  cloudflareStreamToken: () => process.env.CLOUDFLARE_STREAM_TOKEN || null,
  resendApiKey: () => process.env.RESEND_API_KEY || null,
  sentryDsn: () => process.env.SENTRY_DSN || null,
};
