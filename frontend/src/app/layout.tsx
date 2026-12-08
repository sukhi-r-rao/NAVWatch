import type { Metadata, Viewport } from "next";
import { Figtree, Martian_Mono, Sora } from "next/font/google";
import "./globals.css";
import { MotionProvider } from "@/components/MotionProvider";

/* Type pairing dealt by the design-taste skill for software: Sora (display), Figtree (text),
   Martian Mono (figures and data). Self-hosted by next/font, so no layout shift and no third-party request. */
const sora = Sora({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-display", display: "swap" });
const figtree = Figtree({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-text", display: "swap" });
const mono = Martian_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono", display: "swap" });

const LEAD =
  "NAVWatch records each fund's NAV after AMFI publishes it, and answers your questions with exact changes and dates. It never predicts.";

/** Absolute base for share images and links; set NEXT_PUBLIC_SITE_URL on Vercel. */
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "NAVWatch – Daily NAV tracker for five HDFC funds",
  description: LEAD,
  icons: { icon: "/stamp.svg" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F7F9FA" },
    { media: "(prefers-color-scheme: dark)", color: "#0F171B" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-IN" className={`${sora.variable} ${figtree.variable} ${mono.variable}`} suppressHydrationWarning>
      <body>
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}
