import type { Metadata, Viewport } from "next";
import { Fredoka, Instrument_Serif, Nunito } from "next/font/google";
import { brand } from "@/config/brand";
import { Cursor } from "@/components/marketing/cursor";
import { Effects } from "@/components/effects";
import "./globals.css";

// next/font self-hosts these and adds size-matched fallbacks, so text never shifts when they load.
const display = Fredoka({ subsets: ["latin"], variable: "--font-fredoka", display: "swap" });
const body = Nunito({ subsets: ["latin"], variable: "--font-nunito", display: "swap" });
const accent = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: "italic",
  variable: "--font-instrument",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(brand.url),
  title: { default: `${brand.name} — ${brand.tagline}`, template: `%s · ${brand.name}` },
  description: brand.description,
  applicationName: brand.name,
  // opengraph-image.png, twitter-image.png, icon.svg, favicon.ico, apple-icon.png and
  // manifest.ts in this folder are picked up automatically (made by scripts/brand).
  openGraph: { type: "website", siteName: brand.name, title: brand.name, description: brand.description },
  twitter: { card: "summary_large_image", title: brand.name, description: brand.description },
};

export const viewport: Viewport = { themeColor: "#FFF8EE" };

// suppressHydrationWarning on <html>: the marketing pages' boot script sets
// data-motion / data-loader on it before React hydrates.
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${display.variable} ${body.variable} ${accent.variable}`}>
      <body className="min-h-dvh antialiased">
        {children}
        <Cursor />
        <Effects />
      </body>
    </html>
  );
}
