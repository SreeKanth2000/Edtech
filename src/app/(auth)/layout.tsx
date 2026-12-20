import Link from "@/components/app-link";
import { Owl } from "@/components/form-controls";
import { Logo } from "@/components/marketing/logo";
import { brand } from "@/config/brand";
import { PageTransition } from "@/components/page-transition";

/**
 * Auth shell: a paper-sky panel with the owl on wide screens, and the same owl
 * perched above the form on phones. The owl watches the form ([data-owl-scope]).
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-owl-scope className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <aside className="relative hidden overflow-hidden bg-[linear-gradient(170deg,#d9e9ff_0%,#eaf2ff_45%,#fff4dc_100%)] p-12 text-[#1b2340] lg:flex lg:flex-col lg:justify-between">
        <Link href="/" className="group relative z-10 w-fit rounded-lg">
          <Logo />
        </Link>

        {/* Paper clouds drifting very slowly. */}
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <span className="auth-cloud absolute top-[18%] left-[-6%] h-14 w-44 rounded-full bg-white/80 shadow-[0_8px_0_-2px_rgb(27_35_64/0.06)]" />
          <span className="auth-cloud absolute top-[34%] right-[-4%] h-10 w-32 rounded-full bg-white/70 shadow-[0_6px_0_-2px_rgb(27_35_64/0.06)] [animation-delay:-9s]" />
          <span className="auth-cloud absolute bottom-[22%] left-[8%] h-8 w-24 rounded-full bg-white/60 [animation-delay:-4s]" />
        </div>

        <div className="relative z-10 flex flex-1 items-center justify-center py-10">
          <Owl talk className="w-[min(18rem,60%)]" />
        </div>

        <div className="relative z-10 max-w-md space-y-3">
          <h2 className="font-display text-4xl leading-tight font-semibold tracking-tight">{brand.tagline}</h2>
          <p className="text-lg text-[#1b2340]/80">Video lessons, notes, quizzes and exam practice, mapped to your syllabus.</p>
        </div>
      </aside>

      <main className="flex items-center justify-center px-5 py-10 sm:py-12">
        {/* One card shared by login, signup and reset: it morphs between them (auth-card in globals.css). */}
        <div className="w-full max-w-md [view-transition-name:auth-card]">
          <div className="mb-6 flex items-end justify-between lg:hidden">
            <Link href="/" className="group rounded-lg">
              <Logo />
            </Link>
            <Owl className="w-20 -mb-2" />
          </div>
          <PageTransition>{children}</PageTransition>
        </div>
      </main>
    </div>
  );
}
