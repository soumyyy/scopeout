import type { Metadata, Viewport } from "next";
import { Overpass, Overpass_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const overpass = Overpass({ subsets: ["latin", "latin-ext"], variable: "--font-overpass" });
const mono = Overpass_Mono({ subsets: ["latin"], variable: "--font-overpass-mono" });

const origin = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(origin),
  title: { default: "Scopeout: how long until your users can connect it?", template: "%s | Scopeout" },
  description: "What it takes to get an OAuth app approved, provider by provider: the work, the waiting, and what your agent can do for you.",
};
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#23282c" },
  ],
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${overpass.variable} ${mono.variable}`}>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <header className="wrap top">
          <Link className="brand" href="/">
            <svg viewBox="0 0 32 32" aria-hidden="true">
              <rect width="32" height="32" rx="7" fill="#00664a" />
              <rect x="3" y="3" width="26" height="26" rx="4.5" fill="none" stroke="#fff" strokeWidth="1.8" />
              <path d="M10 22 20 12M12.5 11H21v8.5" fill="none" stroke="#fff" strokeWidth="3.2" />
            </svg>
            Scopeout
          </Link>
          <nav aria-label="Site"><Link href="/how-we-check">How we check</Link></nav>
        </header>
        <main id="main" className="wrap">{children}</main>
        <footer className="wrap foot">
          <p>
            Guides are written by AI agents from pages they read, and each statement shows its source. Providers change their rules, so
            open the source before you commit to a date. Not affiliated with any provider listed here.
          </p>
        </footer>
      </body>
    </html>
  );
}
