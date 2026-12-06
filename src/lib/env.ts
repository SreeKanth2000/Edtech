/** Reads a required environment variable, failing loudly if it is missing. */
function required(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(`Missing environment variable ${name}. Copy .env.example to .env.local and fill it in.`);
  }
  return value;
}

// NEXT_PUBLIC_* values must be referenced literally so Next.js can inline them.
export const publicEnv = {
  supabaseUrl: () => required("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL),
  supabaseAnonKey: () =>
    required("NEXT_PUBLIC_SUPABASE_ANON_KEY", process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
};

export const serverEnv = {
  serviceRoleKey: () => required("SUPABASE_SERVICE_ROLE_KEY", process.env.SUPABASE_SERVICE_ROLE_KEY),
  /** Parent consent by SMS OTP gates students until verified. Off unless REQUIRE_PARENT_CONSENT=true. */
  requireParentConsent: () => process.env.REQUIRE_PARENT_CONSENT === "true",
  consentOtpSecret: () => required("CONSENT_OTP_SECRET", process.env.CONSENT_OTP_SECRET),
  msg91AuthKey: () => process.env.MSG91_AUTH_KEY || null,
  msg91TemplateId: () => process.env.MSG91_TEMPLATE_ID || null,
};
