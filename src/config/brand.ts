/**
 * Single source of truth for the brand. Change it here (and the colour tokens
 * in src/app/globals.css) and the whole site follows. Logo files and the rules
 * for using them: docs/BRAND.md.
 */
export const brand = {
  name: "High Achievers",
  /** The name in the headline style: *x* marks the italic serif accent letter (see Accent). */
  accentName: "High *A*chievers",
  tagline: "Economics, Business & Accounting for top grades",
  description:
    "Online Economics, Business and Accounting courses for IGCSE, O Level, AS & A Level, IB Diploma and AP: video lessons, notes, quizzes and exam practice mapped to your syllabus.",
  supportEmail: "support@example.com",
  supportPhone: "+91 00000 00000",
  /** Grievance officer named in the privacy policy (DPDP Act). */
  grievanceOfficer: "To be appointed",
  /** Shown in the footer: the boards' names describe what we teach, not a partnership. */
  notice:
    "Not affiliated with or endorsed by Cambridge International, Pearson Edexcel, the International Baccalaureate or College Board.",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
} as const;
