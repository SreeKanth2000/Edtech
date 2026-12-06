/**
 * Single source of truth for the brand.
 * The name is a placeholder until the real brand is chosen — change it here
 * (and the colour tokens in src/app/globals.css) and the whole site follows.
 */
export const brand = {
  name: "[BRAND]",
  tagline: "IBDP, IGCSE and A Level Economics",
  description:
    "Online Economics courses for IBDP, Cambridge IGCSE and Cambridge AS & A Level: video lessons, notes, quizzes and exam practice from expert teachers.",
  supportEmail: "support@example.com",
  supportPhone: "+91 00000 00000",
  /** Grievance officer named in the privacy policy (DPDP Act). */
  grievanceOfficer: "To be appointed",
  /** Shown in the footer: the boards' names describe what we teach, not a partnership. */
  notice: "Not affiliated with or endorsed by Cambridge International or the International Baccalaureate.",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
} as const;
