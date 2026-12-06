/**
 * Single source of truth for the brand.
 * The name is a placeholder until the real brand is chosen — change it here
 * (and the colour tokens in src/app/globals.css) and the whole site follows.
 */
export const brand = {
  name: "[BRAND]",
  tagline: "Learn smarter, Class 1 to 12",
  description:
    "Online courses for school students in India — recorded lessons, quizzes and assignments from expert teachers.",
  supportEmail: "support@example.com",
  supportPhone: "+91 00000 00000",
  /** Grievance officer named in the privacy policy (DPDP Act). */
  grievanceOfficer: "To be appointed",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
} as const;
