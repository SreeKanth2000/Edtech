import Link from "next/link";
import { brand } from "@/config/brand";
import { ButtonLink } from "@/components/ui";
import { MarketingButton } from "@/components/marketing/button";
import { PlanetWorld } from "@/components/marketing/planet-world";
import { getCurrentUser, HOME_FOR_ROLE } from "@/lib/auth";

/**
 * Temporary home page. The full marketing site (animated hero, catalogue,
 * pricing) is Milestone 2 in the build plan.
 */
export default async function Home() {
  const user = await getCurrentUser();

  return (
    <PlanetWorld className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5">
        <Link href="/" className="text-xl font-bold tracking-tight text-brand-strong">
          {brand.name}
        </Link>
        <nav className="flex items-center gap-2">
          {user ? (
            <ButtonLink href={HOME_FOR_ROLE[user.role]}>Go to dashboard</ButtonLink>
          ) : (
            <>
              <ButtonLink href="/login" variant="ghost">
                Log in
              </ButtonLink>
              <ButtonLink href="/signup">Sign up</ButtonLink>
            </>
          )}
        </nav>
      </header>
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-5 py-16">
        <p className="text-sm font-semibold text-brand-strong">Class 1 to 12 · CBSE, ICSE and State boards</p>
        <h1 className="mt-3 max-w-3xl text-5xl font-bold leading-[1.05] tracking-tight sm:text-6xl">
          {brand.tagline}
        </h1>
        <p className="mt-5 max-w-xl text-lg text-muted">{brand.description}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <MarketingButton href="/signup" size="lg">
            Start learning
          </MarketingButton>
          <MarketingButton href="/courses" variant="secondary" size="lg">
            Browse courses
          </MarketingButton>
        </div>
      </main>
      <footer className="mx-auto w-full max-w-6xl px-5 py-8 text-sm text-muted">
        © {new Date().getFullYear()} {brand.name}
      </footer>
    </PlanetWorld>
  );
}
