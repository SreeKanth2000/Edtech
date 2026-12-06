import Link from "next/link";
import { brand } from "@/config/brand";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden bg-brand p-12 text-brand-ink lg:flex lg:flex-col lg:justify-between">
        <Link href="/" className="text-2xl font-bold tracking-tight">
          {brand.name}
        </Link>
        <div className="max-w-md space-y-4">
          <h2 className="text-4xl font-bold leading-tight">{brand.tagline}</h2>
          <p className="text-lg opacity-85">{brand.description}</p>
        </div>
        <div aria-hidden className="absolute -right-24 -bottom-24 size-96 rounded-full bg-accent/30 blur-3xl" />
      </aside>
      <main className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-md">
          <Link href="/" className="mb-8 block text-2xl font-bold tracking-tight text-brand lg:hidden">
            {brand.name}
          </Link>
          {children}
        </div>
      </main>
    </div>
  );
}
