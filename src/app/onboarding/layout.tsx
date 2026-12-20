import { PageTransition } from "@/components/page-transition";

/** Onboarding (parent consent): pages arrive with the same transitions as the rest of the site. */
export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return <PageTransition>{children}</PageTransition>;
}
